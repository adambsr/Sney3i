import { HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ModelDecision {
  status: 'query' | 'clarify' | 'reject';
  sql: string;
  message: string;
}

const responseSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['query', 'clarify', 'reject'] },
    sql: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['status', 'sql', 'message'],
  additionalProperties: false,
};

const schemaDescription = `Only these PostgreSQL views and columns exist for you:
ai_analytics.providers(provider_name, governorate, average_rating, review_count, service_count)
ai_analytics.rated_providers(provider_name, governorate, average_rating, review_count, service_count)
ai_analytics.services(service_title, status, price, created_at, category_name, subcategory_name)
ai_analytics.requests(status, created_at, category_name, subcategory_name)
ai_analytics.reports(status, created_at, item_type)
ai_analytics.categories(category_name, active, request_count, popularity_rank).
Views already contain all joins. Generate a single SELECT from exactly one fully qualified view, without JOIN, subquery, CTE, wildcard projection, or catalog access. COUNT(*) is allowed. Use only COUNT, SUM, AVG, MIN, MAX and simple comparisons, GROUP BY, ORDER BY, LIMIT. Give aggregate columns an alias and ORDER BY that alias; do not use ordinal positions. Never request private data. A request is accepted only when its current status is 'accepted'. Report status 'unseen' means pending. Popularity means number of submitted requests; use ai_analytics.categories WHERE popularity_rank = 1 to include ties. For best-rated providers, use ai_analytics.rated_providers (which excludes providers with no reviews), ORDER BY average_rating DESC, review_count DESC, provider_name ASC, and LIMIT the requested number. Use ai_analytics.providers for counts by governorate. When the question is ambiguous or cannot be answered from these columns, return status clarify and ask a brief French clarification. In particular, 'Quelle est la meilleure catégorie ?' has no defined metric: ask whether the administrator means popularity or another measure, with no SQL. Never silently interpret 'meilleure' as popularity. If it requests private data or modification, return status reject. For status query, put SQL in sql and a short French label in message. For other statuses, sql must be empty. Do not output markdown.`;

@Injectable()
export class LlmClient {
  private readonly logger = new Logger(LlmClient.name);
  constructor(private readonly config: ConfigService) {}

  async decide(question: string): Promise<ModelDecision> {
    const provider = (this.config.get<string>('AI_LLM_PROVIDER') || 'groq').toLowerCase();
    const key = this.config.get<string>('AI_LLM_API_KEY');
    if (!key || !['groq', 'gemini'].includes(provider)) {
      throw new ServiceUnavailableException('Assistant LLM is not configured');
    }
    const model = this.config.get<string>('AI_LLM_MODEL') || (provider === 'groq' ? 'openai/gpt-oss-20b' : 'gemini-3.8-flash');
    if (!/^[a-zA-Z0-9._/-]{1,100}$/.test(model)) {
      throw new ServiceUnavailableException('Assistant model is invalid');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    let content: string | undefined;
    try {
      if (provider === 'groq') {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_completion_tokens: 1024,
            stream: false,
            response_format: { type: 'json_schema', json_schema: { name: 'sql_decision', strict: true, schema: responseSchema } },
            messages: [
              { role: 'system', content: schemaDescription },
              { role: 'user', content: question },
            ],
          }),
        });
        if (response.status === 429) this.rateLimited(response);
        if (!response.ok) throw new Error(`Groq HTTP ${response.status}`);
        const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
        content = body.choices?.[0]?.message?.content;
      } else {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: schemaDescription }] },
            contents: [{ role: 'user', parts: [{ text: question }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 1024,
              responseMimeType: 'application/json',
              responseJsonSchema: responseSchema,
            },
          }),
        });
        if (response.status === 429) this.rateLimited(response);
        if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
        const body = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        content = body.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('');
      }
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) throw error;
      const detail = error instanceof Error && /^(Groq|Gemini) HTTP \d+$/.test(error.message)
        ? error.message : 'network or timeout error';
      this.logger.warn(`Assistant provider request failed: ${detail}`);
      throw new ServiceUnavailableException('Assistant LLM is unavailable');
    } finally {
      clearTimeout(timer);
    }

    if (!content || content.length > 5000) throw new UnprocessableEntityException('Assistant returned an invalid response');
    let decision: unknown;
    try { decision = JSON.parse(content); } catch { throw new UnprocessableEntityException('Assistant returned invalid JSON'); }
    if (!decision || typeof decision !== 'object' || Array.isArray(decision)) {
      throw new UnprocessableEntityException('Assistant returned an invalid response');
    }
    const value = decision as Record<string, unknown>;
    if (Object.keys(value).sort().join(',') !== 'message,sql,status' ||
        !['query', 'clarify', 'reject'].includes(String(value.status)) ||
        typeof value.sql !== 'string' || typeof value.message !== 'string' ||
        value.sql.length > 4000 || value.message.length > 300 ||
        (value.status === 'query' && !value.sql.trim()) ||
        (value.status !== 'query' && value.sql !== '')) {
      throw new UnprocessableEntityException('Assistant returned an invalid response');
    }
    return value as unknown as ModelDecision;
  }

  private rateLimited(response: Response): never {
    const parsed = Number(response.headers.get('retry-after'));
    const retryAfterSeconds = Number.isFinite(parsed) && parsed > 0 ? Math.min(Math.ceil(parsed), 120) : 60;
    this.logger.warn(`Assistant provider rate limited; retry after ${retryAfterSeconds}s`);
    throw new HttpException({ message: 'Assistant provider rate limit reached', retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

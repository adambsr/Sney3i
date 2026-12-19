import {
  BadRequestException,
  Injectable,
  OnModuleDestroy,
  RequestTimeoutException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { LlmClient } from './llm.client';
import { SqlValidator } from './sql-validator';

type ResultRow = Record<string, string | number | boolean | null>;

@Injectable()
export class AiService implements OnModuleDestroy {
  private readonly pool: Pool | null;

  constructor(
    config: ConfigService,
    private readonly llm: LlmClient,
    private readonly validator: SqlValidator,
  ) {
    const url = config.get<string>('AI_READONLY_DATABASE_URL');
    this.pool = url ? new Pool({
      connectionString: url,
      max: 2,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 10000,
    }) : null;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  async ask(question: string) {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) throw new BadRequestException('Veuillez saisir une question.');
    const decision = await this.llm.decide(trimmedQuestion);
    if (decision.status === 'reject') {
      throw new UnprocessableEntityException('Cette demande dépasse les données analytiques autorisées.');
    }
    if (decision.status === 'clarify') {
      return { kind: 'clarification', answer: decision.message || 'Pouvez-vous préciser votre question ?', columns: [], rows: [], sql: null, truncated: false };
    }
    const validatedSql = this.validator.validate(decision.sql);
    if (!this.pool) throw new ServiceUnavailableException('Assistant database connection is not configured');
    const executedSql = `SELECT * FROM (${validatedSql}) AS ai_result LIMIT 51`;
    let client;
    try {
      client = await this.pool.connect();
    } catch {
      throw new ServiceUnavailableException('Assistant database is unavailable');
    }
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '3s'");
      await client.query("SET LOCAL lock_timeout = '1s'");
      await client.query('SET LOCAL search_path = pg_catalog');
      const result = await client.query(executedSql);
      await client.query('COMMIT');
      const truncated = result.rows.length > 50;
      const rows = result.rows.slice(0, 50).map(row => this.safeRow(row));
      const columns = result.fields.map(field => field.name);
      const label = decision.message.trim() || 'Résultat';
      const answer = rows.length === 0
        ? `${label} : aucun résultat.`
        : rows.length === 1 && columns.length === 1
          ? `${label} : ${rows[0][columns[0]] ?? 'aucune donnée'}.`
          : `${label} : ${rows.length} résultat${rows.length > 1 ? 's' : ''}${truncated ? ' (liste limitée à 50)' : ''}.`;
      return { kind: 'answer', answer, columns, rows, sql: executedSql, truncated };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* connection may already be closed */ }
      const code = (error as { code?: string }).code;
      if (code === '57014') throw new RequestTimeoutException('La requête a dépassé le délai autorisé.');
      if (code?.startsWith('08') || code === '28P01') throw new ServiceUnavailableException('Assistant database is unavailable');
      throw new UnprocessableEntityException('La requête générée ne peut pas être exécutée sur les vues autorisées.');
    } finally {
      client.release();
    }
  }

  private safeRow(row: Record<string, unknown>): ResultRow {
    const safe: ResultRow = {};
    for (const [key, value] of Object.entries(row)) {
      if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        safe[key] = value as string | number | boolean | null;
      } else {
        safe[key] = value instanceof Date ? value.toISOString() : String(value);
      }
    }
    return safe;
  }
}

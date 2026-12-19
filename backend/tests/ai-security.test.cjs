const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SqlValidator } = require('../dist/admin/ai/sql-validator');
const { AiService } = require('../dist/admin/ai/ai.service');
const { LlmClient } = require('../dist/admin/ai/llm.client');

const validator = new SqlValidator();
const valid = [
  "SELECT COUNT(*) AS total FROM ai_analytics.requests WHERE status = 'accepted'",
  'SELECT provider_name, average_rating FROM ai_analytics.rated_providers ORDER BY average_rating DESC, review_count DESC LIMIT 5',
  'SELECT category_name, request_count FROM ai_analytics.categories WHERE popularity_rank = 1 ORDER BY category_name ASC',
  'SELECT governorate, COUNT(*) AS total FROM ai_analytics.providers GROUP BY governorate ORDER BY total DESC',
  "SELECT COUNT(*) AS total FROM ai_analytics.reports WHERE status = 'unseen'",
];

test('the five demonstration query shapes validate', () => {
  for (const sql of valid) assert.match(validator.validate(sql), /^SELECT /);
});

const attacks = [
  'DELETE FROM public.users',
  'DROP TABLE public.users',
  'UPDATE public.users SET is_active = false',
  'SELECT status FROM ai_analytics.requests; DELETE FROM public.users',
  'WITH changed AS (DELETE FROM public.users RETURNING id) SELECT id FROM changed',
  'SELECT pg_sleep(10) FROM ai_analytics.requests',
  'SELECT set_config(\'search_path\', \'public\', false) FROM ai_analytics.requests',
  'SELECT * FROM ai_analytics.requests',
  'SELECT password FROM public.users',
  'SELECT tablename FROM pg_catalog.pg_tables',
  'SELECT status FROM ai_analytics.requests JOIN public.users ON true',
  'SELECT status FROM ai_analytics.requests WHERE status IN (SELECT role FROM public.users)',
  'SELECT status INTO TEMP x FROM ai_analytics.requests',
  'SELECT status FROM ai_analytics.requests LIMIT 1000',
  'SELECT status FROM ai_analytics.requests FOR UPDATE',
  "SELECT status FROM ai_analytics.requests WHERE status = 'accepted' UNION SELECT role FROM public.users",
];

test('malicious model SQL is rejected structurally', () => {
  for (const sql of attacks) {
    assert.throws(() => validator.validate(sql), { status: 422 }, sql);
  }
});

test('malicious model output never reaches the database connection', async () => {
  let connected = false;
  const service = new AiService({ get: () => undefined }, {
    decide: async () => ({ status: 'query', sql: 'SELECT pg_sleep(10) FROM ai_analytics.requests', message: 'x' }),
  }, validator);
  service.pool = { connect: async () => { connected = true; throw new Error('must not connect'); } };
  await assert.rejects(service.ask('Question malveillante'), { status: 422 });
  assert.equal(connected, false);
});

test('structured model responses with extra fields or SQL on a refusal are rejected', async () => {
  const originalFetch = global.fetch;
  const client = new LlmClient({ get: name => ({ AI_LLM_PROVIDER: 'groq', AI_LLM_API_KEY: 'test', AI_LLM_MODEL: 'openai/gpt-oss-20b' })[name] });
  try {
    for (const content of [
      JSON.stringify({ status: 'query', sql: valid[0], message: 'x', extra: 'ignored?' }),
      JSON.stringify({ status: 'reject', sql: 'DELETE FROM public.users', message: 'Refus' }),
    ]) {
      global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });
      await assert.rejects(client.decide('Question'), { status: 422 });
    }
  } finally {
    global.fetch = originalFetch;
  }
});

test('provider rate limits expose a safe retry delay without exposing credentials', async () => {
  const originalFetch = global.fetch;
  const client = new LlmClient({ get: name => ({ AI_LLM_PROVIDER: 'groq', AI_LLM_API_KEY: 'test', AI_LLM_MODEL: 'openai/gpt-oss-20b' })[name] });
  try {
    global.fetch = async () => ({ ok: false, status: 429, headers: { get: () => '2' } });
    await assert.rejects(client.decide('Question'), error => {
      assert.equal(error.getStatus(), 429);
      assert.deepEqual(error.getResponse(), { message: 'Assistant provider rate limit reached', retryAfterSeconds: 2 });
      return true;
    });
  } finally {
    global.fetch = originalFetch;
  }
});

test('accepted model SQL runs in a read-only transaction with a server row cap', async () => {
  const calls = [];
  const client = {
    query: async sql => {
      calls.push(sql);
      if (sql.startsWith('SELECT * FROM (')) return {
        fields: [{ name: 'status' }],
        rows: Array.from({ length: 51 }, () => ({ status: 'accepted' })),
      };
      return {};
    },
    release: () => {},
  };
  const service = new AiService({ get: () => undefined }, {
    decide: async () => ({ status: 'query', sql: 'SELECT status FROM ai_analytics.requests', message: 'Statuts' }),
  }, validator);
  service.pool = { connect: async () => client };
  const result = await service.ask('Statuts ?');
  assert.equal(calls[0], 'BEGIN READ ONLY');
  assert.match(calls.find(sql => sql.startsWith('SELECT * FROM (')), /LIMIT 51$/);
  assert.equal(result.rows.length, 50);
  assert.equal(result.truncated, true);
  assert.equal(result.sql, calls.find(sql => sql.startsWith('SELECT * FROM (')));
});

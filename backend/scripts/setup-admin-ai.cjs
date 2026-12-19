const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');
const envText = fs.readFileSync(envPath, 'utf8');
const match = envText.match(/^DATABASE_URL=(.*)$/m);
const databaseUrl = process.env.DATABASE_URL || match?.[1]?.trim();
if (!databaseUrl) throw new Error('DATABASE_URL is required in backend/.env');

async function main() {
  const admin = new Client({ connectionString: databaseUrl });
  await admin.connect();
  try {
    const sql = fs.readFileSync(path.join(root, 'sql', 'admin-ai.sql'), 'utf8');
    await admin.query(sql);
    const password = randomBytes(32).toString('hex');
    await admin.query(`ALTER ROLE sney3i_ai_reader PASSWORD '${password}'`);
    const readerUrl = new URL(databaseUrl);
    readerUrl.username = 'sney3i_ai_reader';
    readerUrl.password = password;
    const line = `AI_READONLY_DATABASE_URL=${readerUrl.toString()}`;
    const nextEnv = /^AI_READONLY_DATABASE_URL=.*$/m.test(envText)
      ? envText.replace(/^AI_READONLY_DATABASE_URL=.*$/m, line)
      : `${envText.trimEnd()}\n${line}\n`;
    fs.writeFileSync(envPath, nextEnv, { encoding: 'utf8', mode: 0o600 });
    const verified = new Client({ connectionString: readerUrl.toString() });
    try {
      await verified.connect();
      const result = await verified.query('SELECT COUNT(*) AS total FROM ai_analytics.requests');
      console.log(`Admin AI views installed; read-only connection verified; ${result.rows[0].total} requests visible.`);
    } finally {
      await verified.end();
    }
  } finally {
    await admin.end();
  }
}

main().catch(error => {
  console.error(`Admin AI setup failed: ${error.message}`);
  process.exitCode = 1;
});

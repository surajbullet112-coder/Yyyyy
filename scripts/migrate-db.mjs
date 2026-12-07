import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const hasUrl = Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('REPLACE_WITH'));
const hasPgVars = Boolean(
  process.env.PGHOST &&
  process.env.PGDATABASE &&
  process.env.PGUSER &&
  process.env.PGPASSWORD &&
  !process.env.PGPASSWORD.includes('REPLACE_WITH')
);

if (!hasUrl && !hasPgVars) {
  console.error('[MastiBase] PostgreSQL settings are still placeholders in .env.');
  console.error('Please open .env on your computer and set PGHOST, PGUSER, PGPASSWORD, PGDATABASE (or DATABASE_URL), then run this command again.');
  process.exit(1);
}

async function runSelfHostedSqlMigrations() {
  const { Client } = await import('pg');
  const migrationsDir = path.resolve(process.cwd(), 'drizzle', 'migrations');
  const selfHostedFiles = [
    '0003_selfhosted_postgres_schema.sql',
    '0004_selfhosted_otp_reset.sql',
  ];

  const useSsl = (process.env.PGSSL || process.env.SQL_SSL) === 'true';
  const client = process.env.DATABASE_URL
    ? new Client({
        connectionString: process.env.DATABASE_URL,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      })
    : new Client({
        host: process.env.PGHOST,
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER,
        password: process.env.PGPASSWORD,
        database: process.env.PGDATABASE,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      });

  await client.connect();
  try {
    for (const file of selfHostedFiles) {
      const fullPath = path.join(migrationsDir, file);
      if (!fs.existsSync(fullPath)) continue;
      const sqlText = fs.readFileSync(fullPath, 'utf-8');
      await client.query(sqlText);
      console.log(`[MastiBase] Applied migration: ${file}`);
    }
    console.log('[MastiBase] Self-Hosted PostgreSQL schema migrations applied cleanly (PG 10+ compatible).');
  } finally {
    await client.end();
  }
}

await runSelfHostedSqlMigrations();
process.exit(0);

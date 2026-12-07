import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const storageRoot = path.resolve(rootDir, process.env.STORAGE_ROOT?.trim() || './storage');
const dataDir = path.resolve(rootDir, process.env.DATA_DIR?.trim() || path.join(storageRoot, 'data'));
const jsonFile = path.join(dataDir, 'mastibash_db.json');

function summarizeJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const users = Array.isArray(parsed.users) ? parsed.users : [];
  const media = Array.isArray(parsed.media_files) ? parsed.media_files : [];
  const payouts = Array.isArray(parsed.payouts) ? parsed.payouts : [];
  const tx = Array.isArray(parsed.transaction_history) ? parsed.transaction_history : [];

  let walletSum = 0;
  let earningsSum = 0;
  for (const u of users) {
    walletSum += Number(u?.monetizationSettings?.walletBalance) || 0;
    earningsSum += Number(u?.monetizationSettings?.totalEarnings) || 0;
  }
  return {
    users: users.length,
    media: media.length,
    payouts: payouts.length,
    transactions: tx.length,
    walletSum: Number(walletSum.toFixed(2)),
    earningsSum: Number(earningsSum.toFixed(2)),
  };
}

const jsonStats = summarizeJson(jsonFile);

const hasPgUrl = Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('REPLACE_WITH'));
const hasPgVars = Boolean(
  process.env.PGHOST &&
  process.env.PGDATABASE &&
  process.env.PGUSER &&
  process.env.PGPASSWORD &&
  !process.env.PGPASSWORD.includes('REPLACE_WITH')
);

let pgStats = null;
if (hasPgUrl || hasPgVars) {
  const { Client } = await import('pg');
  const useSsl = (process.env.PGSSL || process.env.SQL_SSL) === 'true';
  const client = hasPgUrl
    ? new Client({ connectionString: process.env.DATABASE_URL, ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}) })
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
    const [uRes, mRes, pRes, tRes, monRes] = await Promise.all([
      client.query('SELECT COUNT(*)::int AS c FROM public.users'),
      client.query('SELECT COUNT(*)::int AS c FROM public.media_files'),
      client.query('SELECT COUNT(*)::int AS c FROM public.payout_transactions'),
      client.query('SELECT COUNT(*)::int AS c FROM public.transaction_history'),
      client.query('SELECT COALESCE(SUM(wallet_balance),0)::float AS w, COALESCE(SUM(total_earnings),0)::float AS e FROM public.user_monetization_profiles'),
    ]);
    pgStats = {
      users: uRes.rows[0].c,
      media: mRes.rows[0].c,
      payouts: pRes.rows[0].c,
      transactions: tRes.rows[0].c,
      walletSum: Number(Number(monRes.rows[0].w).toFixed(2)),
      earningsSum: Number(Number(monRes.rows[0].e).toFixed(2)),
    };
  } finally {
    await client.end();
  }
}

console.log('====================================================');
console.log(' MastiBase Data Integrity & Migration Verification');
console.log('====================================================');
console.log('Local JSON Stats :', jsonStats || 'No local JSON DB file yet');
console.log('PostgreSQL Stats :', pgStats || 'PostgreSQL not configured in .env');

if (jsonStats && pgStats) {
  const match =
    pgStats.users >= jsonStats.users &&
    pgStats.media >= jsonStats.media &&
    pgStats.payouts >= jsonStats.payouts &&
    pgStats.transactions >= jsonStats.transactions;
  console.log('Integrity Status :', match ? 'VERIFIED (No data loss detected)' : 'MISMATCH - Check counts before proceeding!');
  if (!match) process.exitCode = 1;
}
console.log('====================================================');

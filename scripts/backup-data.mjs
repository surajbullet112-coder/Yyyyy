import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const rootDir = process.cwd();
const storageRoot = path.resolve(rootDir, process.env.STORAGE_ROOT?.trim() || './storage');
const dataDir = path.resolve(rootDir, process.env.DATA_DIR?.trim() || path.join(storageRoot, 'data'));
const uploadsDir = path.resolve(rootDir, process.env.UPLOADS_DIR?.trim() || path.join(storageRoot, 'uploads'));
const backupsRoot = path.join(storageRoot, 'backups');

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(backupsRoot, `backup_${timestamp}`);
fs.mkdirSync(backupDir, { recursive: true });

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return { sha256: hash.digest('hex'), bytes: data.byteLength };
}

function summarizeSnapshot(snapshot) {
  const users = Array.isArray(snapshot?.users) ? snapshot.users : [];
  const media = Array.isArray(snapshot?.media_files) ? snapshot.media_files : [];
  const payouts = Array.isArray(snapshot?.payouts) ? snapshot.payouts : [];
  const txHistory = Array.isArray(snapshot?.transaction_history) ? snapshot.transaction_history : [];
  const walletTx = Array.isArray(snapshot?.wallet_transactions) ? snapshot.wallet_transactions : [];
  const challenges = Array.isArray(snapshot?.creator_challenges) ? snapshot.creator_challenges : [];

  let totalWalletBalance = 0;
  let totalEarnings = 0;
  let kycProfiles = 0;
  for (const u of users) {
    const mon = u?.monetizationSettings;
    if (mon && typeof mon === 'object') {
      totalWalletBalance += Number(mon.walletBalance) || 0;
      totalEarnings += Number(mon.totalEarnings) || 0;
      if (mon.bankDetails || mon.payoutSetup) kycProfiles++;
    }
  }

  return {
    usersCount: users.length,
    mediaCount: media.length,
    payoutsCount: payouts.length,
    transactionHistoryCount: txHistory.length,
    walletTransactionsCount: walletTx.length,
    challengesCount: challenges.length,
    kycProfilesCount: kycProfiles,
    totalWalletBalance: Number(totalWalletBalance.toFixed(2)),
    totalEarnings: Number(totalEarnings.toFixed(2)),
  };
}

const manifest = {
  createdAt: new Date().toISOString(),
  backupDir,
  localFiles: [],
  postgresExport: null,
  uploadInventoryCount: 0,
};

// 1. Back up local JSON database candidates without modifying originals
const legacyTmpDir = path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'mastibase-data');
const stateCandidates = [
  path.join(dataDir, 'mastibash_db.json'),
  path.join(legacyTmpDir, 'mastibash_db.json'),
  '/tmp/mastibase_state.json',
];

for (const candidate of Array.from(new Set(stateCandidates))) {
  if (fs.existsSync(candidate)) {
    const safeName = candidate.replace(/[:\\/]+/g, '_').replace(/^_+/, '');
    const dest = path.join(backupDir, `json_${safeName}`);
    fs.copyFileSync(candidate, dest);
    let summary = null;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
      summary = summarizeSnapshot(parsed);
    } catch {
      summary = { error: 'Could not parse JSON' };
    }
    manifest.localFiles.push({
      source: candidate,
      backupFile: dest,
      ...sha256File(dest),
      summary,
    });
  }
}

// 2. Inventory local uploads (metadata + checksums, non-destructive)
const uploadManifest = [];
function walkUploads(dir, relBase = '') {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walkUploads(full, rel);
    } else if (entry.isFile()) {
      uploadManifest.push({ key: rel, ...sha256File(full) });
    }
  }
}
walkUploads(uploadsDir);
manifest.uploadInventoryCount = uploadManifest.length;
fs.writeFileSync(path.join(backupDir, 'uploads_inventory.json'), JSON.stringify(uploadManifest, null, 2), 'utf-8');

// 3. Back up PostgreSQL tables if configured and reachable (read-only snapshot)
const hasPgUrl = Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('REPLACE_WITH'));
const hasPgVars = Boolean(
  process.env.PGHOST &&
  process.env.PGDATABASE &&
  process.env.PGUSER &&
  process.env.PGPASSWORD &&
  !process.env.PGPASSWORD.includes('REPLACE_WITH')
);

if (hasPgUrl || hasPgVars) {
  try {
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
      const tables = [
        'users',
        'user_monetization_profiles',
        'user_payout_kyc',
        'media_files',
        'api_keys',
        'revoked_api_keys',
        'likes',
        'saves',
        'comments',
        'shares',
        'follows',
        'chats',
        'notifications',
        'search_history',
        'watch_history',
        'reports',
        'support_tickets',
        'payout_transactions',
        'transaction_history',
        'wallet_transactions',
        'creator_challenges',
        'creator_challenge_progress',
        'challenge_view_events',
        'app_config',
        'auth_otps',
      ];
      const pgDumpData = {};
      for (const tbl of tables) {
        const res = await client.query(`SELECT to_regclass($1) AS exists`, [`public.${tbl}`]);
        if (res.rows[0]?.exists) {
          const rowsRes = await client.query(`SELECT * FROM public.${tbl}`);
          pgDumpData[tbl] = rowsRes.rows;
        }
      }
      const pgBackupFile = path.join(backupDir, 'postgres_snapshot.json');
      fs.writeFileSync(pgBackupFile, JSON.stringify(pgDumpData, null, 2), 'utf-8');
      manifest.postgresExport = {
        status: 'exported',
        file: pgBackupFile,
        tableCounts: Object.fromEntries(Object.entries(pgDumpData).map(([k, v]) => [k, v.length])),
      };
    } finally {
      await client.end();
    }
  } catch (err) {
    manifest.postgresExport = {
      status: 'skipped-or-unreachable',
      error: err?.message || String(err),
    };
  }
} else {
  manifest.postgresExport = {
    status: 'not-configured',
    note: 'Using Local JSON mode; no live PostgreSQL connection attempted.',
  };
}

fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');

console.log('====================================================');
console.log(' MastiBase Pre-Change Full Backup Complete');
console.log('====================================================');
console.log(`Backup Location : ${backupDir}`);
console.log(`Local DB Files  : ${manifest.localFiles.length}`);
console.log(`Uploads Indexed : ${manifest.uploadInventoryCount}`);
console.log(`PostgreSQL Dump : ${manifest.postgresExport?.status}`);
console.log('====================================================');

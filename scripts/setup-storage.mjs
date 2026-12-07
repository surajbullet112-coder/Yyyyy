import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const envExamplePath = path.join(rootDir, '.env.example');
const envPath = path.join(rootDir, '.env');

function parseSimpleEnv(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

let createdEnv = false;
if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  let content = fs.readFileSync(envExamplePath, 'utf-8');
  const randomJwtSecret = crypto.randomBytes(32).toString('hex');
  content = content.replace(
    'JWT_SECRET="REPLACE_WITH_RANDOM_64_CHAR_SECRET"',
    `JWT_SECRET="${randomJwtSecret}"`
  );
  fs.writeFileSync(envPath, content, 'utf-8');
  createdEnv = true;
}

const envVars = { ...parseSimpleEnv(envPath), ...process.env };

const storageRoot = path.resolve(rootDir, envVars.STORAGE_ROOT || './storage');
const uploadsDir = path.resolve(rootDir, envVars.UPLOADS_DIR || path.join(storageRoot, 'uploads'));
const dataDir = path.resolve(rootDir, envVars.DATA_DIR || path.join(storageRoot, 'data'));
const extraDirs = [
  storageRoot,
  uploadsDir,
  path.join(uploadsDir, 'qualities'),
  path.join(uploadsDir, 'hls'),
  dataDir,
  path.join(storageRoot, 'backups'),
];

for (const dir of extraDirs) {
  fs.mkdirSync(dir, { recursive: true });
}

const ffmpegCmd = envVars.FFMPEG_PATH?.trim() || 'ffmpeg';
const hasFfmpeg = spawnSync(ffmpegCmd, ['-version'], { stdio: 'ignore', shell: process.platform === 'win32' && ffmpegCmd === 'ffmpeg', windowsHide: true }).status === 0;
const hasPsql = spawnSync('psql', ['--version'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true }).status === 0;

console.log('====================================================');
console.log(' MastiBase Self-Hosted Storage & Environment Setup');
console.log('====================================================');
console.log(`OS Platform   : ${process.platform} (${process.arch})`);
console.log(`Node.js       : ${process.version}`);
console.log(`.env File     : ${createdEnv ? 'Created from .env.example with fresh JWT_SECRET' : 'Already exists (kept untouched)'}`);
console.log(`Storage Root  : ${storageRoot}`);
console.log(`Uploads Dir   : ${uploadsDir}`);
console.log(`Data Dir      : ${dataDir}`);
console.log(`FFmpeg        : ${hasFfmpeg ? 'Installed (Auto multi-quality & HLS ready)' : 'Not detected (Optional: install FFmpeg for HLS transcoding)'}`);
console.log(`PostgreSQL CLI: ${hasPsql ? 'Detected' : 'Not in PATH (Optional; app also supports local JSON fallback)'}`);
console.log('====================================================');
if (createdEnv) {
  console.log('Next: Open .env and update PGPASSWORD if using PostgreSQL.');
}

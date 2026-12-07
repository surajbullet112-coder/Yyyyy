import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();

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

const envVars = { ...parseSimpleEnv(path.join(rootDir, '.env')), ...process.env };

function parseNodeSemver(versionStr) {
  const clean = String(versionStr || '').replace(/^v/, '');
  const [major, minor, patch] = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return { major, minor, patch };
}

function isNodeCompatibleForMastiBase(ver) {
  if (ver.major > 20) return true;
  if (ver.major === 20 && ver.minor >= 19) return true;
  return false;
}

const nodeVer = parseNodeSemver(process.version);
const arch = process.arch; // 'ia32' | 'x64' | 'arm64'
const platform = process.platform;
const osRelease = os.release();

const webApiChecks = {
  fetch: typeof globalThis.fetch === 'function',
  Request: typeof globalThis.Request === 'function',
  Response: typeof globalThis.Response === 'function',
  Headers: typeof globalThis.Headers === 'function',
  ReadableToWeb: typeof Readable.toWeb === 'function',
  ReadableFromWeb: typeof Readable.fromWeb === 'function',
  WebCryptoRandomUUID: typeof globalThis.crypto?.randomUUID === 'function',
  WebCryptoGetRandomValues: typeof globalThis.crypto?.getRandomValues === 'function',
};

const pureJsRuntimePackages = [
  'express',
  'pg',
  'drizzle-orm',
  'bcryptjs',
  'dotenv',
  'uuid',
  'pathe',
  '@noble/hashes/sha2.js',
  '@noble/hashes/hmac.js',
];

const runtimeModuleResults = {};
for (const pkg of pureJsRuntimePackages) {
  try {
    await import(pkg);
    runtimeModuleResults[pkg] = { ok: true };
  } catch (err) {
    runtimeModuleResults[pkg] = { ok: false, error: err?.message || String(err) };
  }
}

function hasNativePkg(pkgName) {
  return fs.existsSync(path.join(rootDir, 'node_modules', ...pkgName.split('/')));
}

const nativeToolchain = {
  esbuild:
    platform === 'win32'
      ? hasNativePkg(arch === 'ia32' ? '@esbuild/win32-ia32' : `@esbuild/win32-${arch}`)
      : hasNativePkg(`@esbuild/${platform}-${arch}`),
  rolldown:
    platform === 'win32'
      ? hasNativePkg(`@rolldown/binding-win32-${arch}-msvc`)
      : hasNativePkg(`@rolldown/binding-${platform}-${arch}-gnu`),
  tailwindOxide:
    platform === 'win32'
      ? hasNativePkg(`@tailwindcss/oxide-win32-${arch}-msvc`)
      : hasNativePkg(`@tailwindcss/oxide-${platform}-${arch}-gnu`),
  lightningcss:
    platform === 'win32'
      ? hasNativePkg(`lightningcss-win32-${arch}-msvc`)
      : hasNativePkg(`lightningcss-${platform}-${arch}-gnu`),
  typescript7:
    platform === 'win32'
      ? hasNativePkg(`@typescript/typescript-win32-${arch}`)
      : hasNativePkg(`@typescript/typescript-${platform}-${arch}`),
};

const distFrontendReady = fs.existsSync(path.join(rootDir, 'dist', 'index.html'));
const distServerReady = fs.existsSync(path.join(rootDir, 'dist-server', 'server.mjs'));

const schemaPath = path.join(rootDir, 'drizzle', 'migrations', '0003_selfhosted_postgres_schema.sql');
let schemaPg10Compatible = false;
let schemaIssues = [];
if (fs.existsSync(schemaPath)) {
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  const pg11PlusOnlyPatterns = [
    /GENERATED\s+ALWAYS\s+AS/i,
    /NULLS\s+NOT\s+DISTINCT/i,
    /\bMERGE\s+INTO\b/i,
    /CREATE\s+OR\s+REPLACE\s+TRIGGER/i,
  ];
  for (const pat of pg11PlusOnlyPatterns) {
    if (pat.test(sql)) {
      schemaIssues.push(pat.source);
    }
  }
  schemaPg10Compatible = schemaIssues.length === 0;
}

const ffmpegCmd = envVars.FFMPEG_PATH?.trim() || 'ffmpeg';
const ffprobeCmd = envVars.FFPROBE_PATH?.trim() || 'ffprobe';
const hasFfmpeg =
  spawnSync(ffmpegCmd, ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0 &&
  spawnSync(ffprobeCmd, ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;

console.log('===================================================================');
console.log('  MastiBase Backend — Windows 7 (x86 / x64) Compatibility Report');
console.log('===================================================================');
console.log(`OS / Arch              : ${platform} / ${arch} (kernel ${osRelease})`);
console.log(`Node.js                : ${process.version} (MastiBase target >= v20.19.0 or v22.12.0+)`);
if (platform === 'win32' && osRelease.startsWith('6.1.')) {
  console.log(`Windows 7 Detected     : YES (NT 6.1). NODE_SKIP_PLATFORM_CHECK=${process.env.NODE_SKIP_PLATFORM_CHECK || '(not set)'}`);
}
console.log(`Node Version Check     : ${isNodeCompatibleForMastiBase(nodeVer) ? 'OK' : 'INCOMPATIBLE (Node < 20.19 lacks required Web/package APIs)'}`);
console.log(`Web/Stream APIs        : ${Object.values(webApiChecks).every(Boolean) ? 'ALL OK' : 'MISSING: ' + Object.entries(webApiChecks).filter(([,v]) => !v).map(([k]) => k).join(', ')}`);
console.log('');
console.log('--- Pure-JS Backend Runtime Dependencies ---');
for (const [pkg, res] of Object.entries(runtimeModuleResults)) {
  console.log(`  ${res.ok ? '[OK]' : '[FAIL]'} ${pkg}${res.ok ? '' : ' -> ' + res.error}`);
}
console.log('');
console.log(`--- Architecture Native Build Tools (${platform}-${arch}) ---`);
for (const [tool, present] of Object.entries(nativeToolchain)) {
  console.log(`  ${present ? '[PRESENT]' : '[MISSING]'} ${tool}`);
}
if (arch === 'ia32') {
  console.log('  Note (32-bit x86): rolldown, @tailwindcss/oxide, lightningcss, typescript@7 do NOT');
  console.log('  publish win32-ia32 binaries. Use Pre-Built Production Mode (dist/ + dist-server/server.mjs).');
}
console.log('');
console.log('--- Production Bundle & Schema Readiness ---');
console.log(`  Frontend bundle (dist/index.html)       : ${distFrontendReady ? 'READY' : 'NOT BUILT (run npm run build on x64/CI)'}`);
console.log(`  Backend bundle (dist-server/server.mjs) : ${distServerReady ? 'READY' : 'NOT BUILT (run npm run build:server)'}`);
console.log(`  PostgreSQL 10+ Schema Compatibility     : ${schemaPg10Compatible ? 'OK (PG 10 x86 & PG 14+ x64 safe)' : 'ISSUES: ' + schemaIssues.join(', ')}`);
console.log(`  FFmpeg / FFprobe (${ffmpegCmd})         : ${hasFfmpeg ? 'DETECTED' : 'NOT DETECTED (optional for HLS auto-quality)'}`);
console.log('===================================================================');

const runtimeOk =
  isNodeCompatibleForMastiBase(nodeVer) &&
  Object.values(webApiChecks).every(Boolean) &&
  Object.values(runtimeModuleResults).every((r) => r.ok) &&
  schemaPg10Compatible;

if (!runtimeOk) {
  process.exitCode = 1;
}

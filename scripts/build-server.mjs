import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist-server');
const outFile = path.join(outDir, 'server.mjs');

fs.mkdirSync(outDir, { recursive: true });

const esbuildCli = path.join(rootDir, 'node_modules', 'esbuild', 'bin', 'esbuild');
const useLocalEsbuild = fs.existsSync(esbuildCli);

const args = [
  'server.ts',
  '--bundle',
  '--platform=node',
  '--format=esm',
  '--target=node20',
  '--packages=external',
  `--outfile=${outFile}`,
];

const result = useLocalEsbuild
  ? spawnSync(process.execPath, [esbuildCli, ...args], { stdio: 'inherit' })
  : spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['esbuild', ...args], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

if ((result.status ?? 1) !== 0) {
  console.error('[MastiBase] Failed to build pure-JS production server bundle.');
  process.exit(result.status ?? 1);
}

console.log(`[MastiBase] Built pure-JS production backend: ${outFile}`);

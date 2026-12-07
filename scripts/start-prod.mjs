import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const builtServerPath = path.join(rootDir, 'dist-server', 'server.mjs');
const hasBuiltServer = fs.existsSync(builtServerPath);

const result = hasBuiltServer
  ? spawnSync(process.execPath, [builtServerPath], {
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'production',
      },
    })
  : spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsx', 'server.ts'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        NODE_ENV: 'production',
      },
    });

process.exit(result.status ?? 0);

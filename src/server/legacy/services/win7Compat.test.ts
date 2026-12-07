import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { resolveContainedPath } from './uploadSafety';
import { getFfmpegExecutable, getFfprobeExecutable } from './serverAutoQuality';

const rootDir = path.resolve(process.cwd());

describe('Windows 7 (x86 & x64) compatibility safeguards', () => {
  it('keeps PostgreSQL migration schema compatible with PostgreSQL 10+ (x86 last Win7) and 14+ (x64 Win7)', () => {
    const sqlPath = path.join(rootDir, 'drizzle', 'migrations', '0003_selfhosted_postgres_schema.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf-8');

    // Syntax introduced only in PostgreSQL 11/12/15+ must not appear
    expect(sql).not.toMatch(/GENERATED\s+ALWAYS\s+AS/i);
    expect(sql).not.toMatch(/NULLS\s+NOT\s+DISTINCT/i);
    expect(sql).not.toMatch(/\bMERGE\s+INTO\b/i);
    expect(sql).not.toMatch(/CREATE\s+OR\s+REPLACE\s+TRIGGER/i);
  });

  it('provides separate installation & launch scripts for Win7 32-bit (x86) and 64-bit (x64)', () => {
    const requiredScripts = [
      'scripts/install-win7-x86.bat',
      'scripts/install-win7-x64.bat',
      'scripts/start-win7-x86.bat',
      'scripts/start-win7-x64.bat',
      'scripts/build-server.mjs',
      'scripts/check-win7-compat.mjs',
      'scripts/migrate-db.mjs',
      'scripts/start-prod.mjs',
    ];
    for (const rel of requiredScripts) {
      expect(fs.existsSync(path.join(rootDir, rel))).toBe(true);
    }

    const x86Bat = fs.readFileSync(path.join(rootDir, 'scripts', 'install-win7-x86.bat'), 'utf-8');
    const x64Bat = fs.readFileSync(path.join(rootDir, 'scripts', 'install-win7-x64.bat'), 'utf-8');
    expect(x86Bat).toContain('NODE_SKIP_PLATFORM_CHECK=1');
    expect(x86Bat).toContain('ia32');
    expect(x86Bat).toContain('PostgreSQL 10.23');
    expect(x64Bat).toContain('NODE_SKIP_PLATFORM_CHECK=1');
    expect(x64Bat).toContain('x64');
    expect(x64Bat).toContain('PostgreSQL 14');
  });

  it('supports FFMPEG_PATH / FFPROBE_PATH overrides for portable Windows 7 builds', () => {
    const prevFfmpeg = process.env['FFMPEG_PATH'];
    const prevFfprobe = process.env['FFPROBE_PATH'];
    try {
      process.env['FFMPEG_PATH'] = 'C:/ffmpeg-win32/bin/ffmpeg.exe';
      process.env['FFPROBE_PATH'] = 'C:/ffmpeg-win32/bin/ffprobe.exe';
      expect(getFfmpegExecutable()).toBe('C:/ffmpeg-win32/bin/ffmpeg.exe');
      expect(getFfprobeExecutable()).toBe('C:/ffmpeg-win32/bin/ffprobe.exe');
    } finally {
      if (prevFfmpeg === undefined) delete process.env['FFMPEG_PATH'];
      else process.env['FFMPEG_PATH'] = prevFfmpeg;
      if (prevFfprobe === undefined) delete process.env['FFPROBE_PATH'];
      else process.env['FFPROBE_PATH'] = prevFfprobe;
    }
  });

  it('safely resolves upload containment paths on Windows-like and POSIX paths', () => {
    const contained = resolveContainedPath('D:/MastiBase/storage/uploads', 'hls/vid1/index.m3u8');
    expect(contained).toBeTruthy();
    expect(contained).toContain('hls');
    expect(resolveContainedPath('D:/MastiBase/storage/uploads', '..\\windows\\system32')).toBeNull();
  });

  it('check-win7-compat diagnostic passes syntax and executes cleanly in this environment', () => {
    const out = execFileSync(process.execPath, [path.join(rootDir, 'scripts', 'check-win7-compat.mjs')], {
      encoding: 'utf-8',
    });
    expect(out).toContain('Pure-JS Backend Runtime Dependencies');
    expect(out).toContain('PostgreSQL 10+ Schema Compatibility     : OK');
  });
});

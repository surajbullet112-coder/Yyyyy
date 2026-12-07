import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../../db/schema';
import { buildPoolConfig, checkDatabaseHealth, isPostgresConfigured } from '../../../db/index';
import {
  deleteUploadKeys,
  getDataDir,
  getStorageStats,
  getUploadsDir,
  readUploadBuffer,
  saveUploadBuffer,
  streamLocalUploadResponse,
} from '../../storage/storageProvider';
import { db } from '../db';
import { handleLegacy } from '../handler';
import * as firebaseVerify from './firebaseVerify';
import { resolveContainedPath } from './uploadSafety';

function withIsolatedDb<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = JSON.parse(JSON.stringify(db.__snapshot(true)));
  db.__hydrate({
    users: [],
    media_files: [],
    api_keys: [],
    payouts: [],
    transaction_history: [],
    comments: [],
    notifications: [],
  });
  db.__dirty = false;

  const restore = () => {
    db.__dirty = false;
    db.__hydrate(prev);
    db.__dirty = false;
  };

  return Promise.resolve()
    .then(fn)
    .then(
      (res) => {
        restore();
        return res;
      },
      (err) => {
        restore();
        throw err;
      }
    );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 1 Self-Hosted Backend Verification', () => {
  it('exports complete normalized PostgreSQL schema tables and lazy pool config', async () => {
    expect(schema.users).toBeDefined();
    expect(schema.userMonetizationProfiles).toBeDefined();
    expect(schema.userPayoutKyc).toBeDefined();
    expect(schema.mediaFiles).toBeDefined();
    expect(schema.apiKeys).toBeDefined();
    expect(schema.payoutTransactions).toBeDefined();
    expect(schema.transactionHistory).toBeDefined();
    expect(schema.walletTransactions).toBeDefined();
    expect(schema.creatorChallenges).toBeDefined();
    expect(schema.appConfig).toBeDefined();

    // In Vitest test mode without Postgres env, pool remains disabled & falls back cleanly
    expect(isPostgresConfigured()).toBe(false);
    expect(buildPoolConfig()).toBeNull();
    const health = await checkDatabaseHealth();
    expect(health.mode).toBe('local-json-fallback');
    expect(health.connected).toBe(true);
  });

  it('supports local self-hosted video storage with traversal protection and HTTP 206 Byte-Range streaming', async () => {
    const key = `phase1_test_${Date.now()}.mp4`;
    const sampleMp4 = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x18]),
      Buffer.from('ftypmp42'),
      Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    ]);

    try {
      const stats = getStorageStats();
      expect(stats.driver).toBe('local');
      expect(getUploadsDir()).toBeTruthy();
      expect(getDataDir()).toBeTruthy();

      const saved = await saveUploadBuffer(key, sampleMp4, 'video/mp4');
      expect(saved.key).toBe(key);
      expect(saved.bytes).toBe(sampleMp4.byteLength);

      const readBack = await readUploadBuffer(key);
      expect(Buffer.from(readBack).equals(sampleMp4)).toBe(true);

      // Traversal / unsafe extensions rejected, Windows-style drive paths supported
      await expect(saveUploadBuffer('../../etc/passwd.mp4', sampleMp4, 'video/mp4')).rejects.toThrow();
      await expect(saveUploadBuffer('bad_script.sh', Buffer.from('#!/bin/sh'), 'video/mp4')).rejects.toThrow();
      expect(resolveContainedPath('D:/MastiBase/storage/uploads', 'hls/vid1/seg_0000.ts')).toContain('MastiBase/storage/uploads/hls/vid1/seg_0000.ts');
      expect(resolveContainedPath('D:/MastiBase/storage/uploads', '..\\secret.mp4')).toBeNull();

      // Byte-Range 206 streaming works natively
      const rangeReq = new Request(`https://selfhosted.local/uploads/${key}`, {
        headers: { Range: 'bytes=0-15', Origin: 'https://selfhosted.local' },
      });
      const rangeRes = streamLocalUploadResponse(
        rangeReq,
        key,
        { 'Access-Control-Allow-Origin': 'https://selfhosted.local', 'Access-Control-Allow-Credentials': 'true' },
        { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox' }
      );
      expect(rangeRes.status).toBe(206);
      expect(rangeRes.headers.get('Content-Range')).toBe(`bytes 0-15/${sampleMp4.byteLength}`);
      expect(rangeRes.headers.get('Accept-Ranges')).toBe('bytes');
      expect(rangeRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
      const chunk = new Uint8Array(await rangeRes.arrayBuffer());
      expect(chunk.byteLength).toBe(16);

      const deletedCount = deleteUploadKeys([key]);
      expect(deletedCount).toBeGreaterThanOrEqual(1);
    } finally {
      const possible = path.join(getUploadsDir(), key);
      if (fs.existsSync(possible)) fs.unlinkSync(possible);
    }
  });

  it('registers, logs in, reads /me via HttpOnly cookie, changes password, and logs out using native JWT + bcrypt', async () => {
    await withIsolatedDb(async () => {
      const stateFile = '/tmp/mastibase_state.json';
      const prevState = fs.existsSync(stateFile) ? fs.readFileSync(stateFile, 'utf-8') : null;

      try {
        // 1. Register new self-hosted user
        const regRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/register', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: 'https://selfhosted.local',
            },
            body: JSON.stringify({
              name: 'Self Hosted Creator',
              email: 'creator@selfhosted.test',
              password: 'StrongPassword123',
            }),
          })
        );
        expect(regRes.status).toBe(201);
        expect(regRes.headers.get('Access-Control-Allow-Origin')).toBe('https://selfhosted.local');
        expect(regRes.headers.get('Access-Control-Allow-Credentials')).toBe('true');

        const regCookie = regRes.headers.get('set-cookie') || '';
        expect(regCookie).toContain('mb_session=');
        expect(regCookie).toContain('HttpOnly');

        const regJson = await regRes.json();
        expect(regJson.success).toBe(true);
        expect(regJson.token).toBeTruthy();
        expect(regJson.user.email).toBe('creator@selfhosted.test');
        expect(regJson.user.apiKey).toMatch(/^mb_live_/);

        // 2. Duplicate registration returns 409
        const dupRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Duplicate',
              email: 'creator@selfhosted.test',
              password: 'StrongPassword123',
            }),
          })
        );
        expect(dupRes.status).toBe(409);

        // 3. Wrong password returns 401
        const badLoginRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: 'creator@selfhosted.test',
              password: 'WrongPassword',
            }),
          })
        );
        expect(badLoginRes.status).toBe(401);

        // 4. Valid login returns JWT + HttpOnly session cookie
        const loginRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/login', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: 'https://selfhosted.local',
            },
            body: JSON.stringify({
              email: 'creator@selfhosted.test',
              password: 'StrongPassword123',
            }),
          })
        );
        expect(loginRes.status).toBe(200);
        const loginCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
        expect(loginCookie).toContain('mb_session=');

        // 5. Protected /api/auth/me works solely via HttpOnly mb_session cookie
        const meRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/me', {
            headers: { Cookie: loginCookie },
          })
        );
        expect(meRes.status).toBe(200);
        const meJson = await meRes.json();
        expect(meJson.success).toBe(true);
        expect(meJson.user.email).toBe('creator@selfhosted.test');

        // 6. Change password works with cookie + X-Requested-With
        const changePwRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/change-password', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Cookie: loginCookie,
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              currentPassword: 'StrongPassword123',
              newPassword: 'UpdatedPassword999',
            }),
          })
        );
        expect(changePwRes.status).toBe(200);

        const reloginRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: 'creator@selfhosted.test',
              password: 'UpdatedPassword999',
            }),
          })
        );
        expect(reloginRes.status).toBe(200);

        // 7. Logout clears cookie
        const logoutRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/logout', {
            method: 'POST',
            headers: { Origin: 'https://selfhosted.local' },
          })
        );
        expect(logoutRes.status).toBe(200);
        expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
      } finally {
        if (prevState !== null) fs.writeFileSync(stateFile, prevState);
        else if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
      }
    });
  });

  it('keeps Mobile App firebase-login and quick-key endpoints compatible', async () => {
    await withIsolatedDb(async () => {
      const stateFile = '/tmp/mastibase_state.json';
      const prevState = fs.existsSync(stateFile) ? fs.readFileSync(stateFile, 'utf-8') : null;
      try {
        vi.spyOn(firebaseVerify, 'verifyFirebaseIdToken').mockResolvedValueOnce({
          user_id: 'mobile_uid_001',
          sub: 'mobile_uid_001',
          email: 'mobileuser@example.com',
          name: 'Mobile App Creator',
          email_verified: true,
        } as any);

        const mobileLogin = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/firebase-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ firebaseIdToken: 'valid_mobile_token' }),
          })
        );
        expect(mobileLogin.status).toBe(200);
        const mobileJson = await mobileLogin.json();
        expect(mobileJson.success).toBe(true);
        expect(mobileJson.token).toBeTruthy();
        expect(mobileJson.user.apiKey).toMatch(/^mb_live_/);

        const quickKeyRes = await handleLegacy(
          new Request('https://selfhosted.local/api/auth/quick-key', {
            headers: { Authorization: `Bearer ${mobileJson.token}` },
          })
        );
        expect(quickKeyRes.status).toBe(200);
        const quickKeyJson = await quickKeyRes.json();
        expect(quickKeyJson.apiKey).toBe(mobileJson.user.apiKey);

        const dbHealthRes = await handleLegacy(new Request('https://selfhosted.local/api/health/db'));
        expect(dbHealthRes.status).toBe(200);
        const dbHealthJson = await dbHealthRes.json();
        expect(dbHealthJson.mode).toBe('local-json-fallback');
      } finally {
        if (prevState !== null) fs.writeFileSync(stateFile, prevState);
        else if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
      }
    });
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { handleLegacy } from '../handler';
import * as mailer from './mailer';
import { issueOtp } from './otpService';
import { verifyFirebaseIdToken } from './firebaseVerify';

async function withIsolatedTempStorage<T>(fn: (tempRoot: string) => Promise<T>): Promise<T> {
  const prevState = JSON.parse(JSON.stringify(db.__snapshot(true)));
  const prevStorageRoot = process.env['STORAGE_ROOT'];
  const prevDataDir = process.env['DATA_DIR'];
  const prevUploadsDir = process.env['UPLOADS_DIR'];
  const prevFbBridge = process.env['FIREBASE_AUTH_BRIDGE_ENABLED'];
  const prevAppUrl = process.env['APP_URL'];

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-phase2-test-'));
  process.env['STORAGE_ROOT'] = tempRoot;
  process.env['DATA_DIR'] = path.join(tempRoot, 'data');
  process.env['UPLOADS_DIR'] = path.join(tempRoot, 'uploads');

  try {
    return await fn(tempRoot);
  } finally {
    vi.restoreAllMocks();
    db.__dirty = false;
    db.__hydrate(prevState);
    db.__dirty = false;

    if (prevStorageRoot === undefined) delete process.env['STORAGE_ROOT'];
    else process.env['STORAGE_ROOT'] = prevStorageRoot;

    if (prevDataDir === undefined) delete process.env['DATA_DIR'];
    else process.env['DATA_DIR'] = prevDataDir;

    if (prevUploadsDir === undefined) delete process.env['UPLOADS_DIR'];
    else process.env['UPLOADS_DIR'] = prevUploadsDir;

    if (prevFbBridge === undefined) delete process.env['FIREBASE_AUTH_BRIDGE_ENABLED'];
    else process.env['FIREBASE_AUTH_BRIDGE_ENABLED'] = prevFbBridge;

    if (prevAppUrl === undefined) delete process.env['APP_URL'];
    else process.env['APP_URL'] = prevAppUrl;

    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

describe('Phase 2 Self-Hosted Auth, OTP, Password Reset & Storage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('issues & verifies email and phone OTPs without leaking OTP code and enforces attempt lockout', async () => {
    await withIsolatedTempStorage(async () => {
      let capturedEmailOtp = '';
      let capturedPhoneOtp = '';
      vi.spyOn(mailer, 'deliverOtpMessage').mockImplementation(async (params) => {
        if (params.channel === 'email') capturedEmailOtp = params.code;
        if (params.channel === 'phone') capturedPhoneOtp = params.code;
        return { delivered: false, transport: 'local-offline-log' };
      });

      // 1. Issue Email OTP
      const sendRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/send-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'otpcreator@example.com', purpose: 'login' }),
        })
      );
      expect(sendRes.status).toBe(200);
      const sendJson = await sendRes.json();
      expect(sendJson.success).toBe(true);
      expect(sendJson.channel).toBe('email');
      expect(sendJson.otp).toBeUndefined();
      expect(sendJson.code).toBeUndefined();
      expect(capturedEmailOtp).toMatch(/^\d{6}$/);

      // 2. Wrong OTP attempts lock out after 5 tries
      const wrongCode = capturedEmailOtp === '000000' ? '999999' : '000000';
      for (let i = 0; i < 5; i++) {
        const badRes = await handleLegacy(
          new Request('http://127.0.0.1:3000/api/auth/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'otpcreator@example.com', otp: wrongCode, purpose: 'login' }),
          })
        );
        expect(badRes.status).toBe(401);
      }
      // 6th try must be rejected cleanly even with correct code because OTP was invalidated at maxAttempts
      const lockedRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'otpcreator@example.com', otp: capturedEmailOtp, purpose: 'login' }),
        })
      );
      expect(lockedRes.status).toBe(400);

      // 3. Re-issue fresh Email OTP & verify
      await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/send-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'otpcreator@example.com', purpose: 'login' }),
        })
      );
      const verifyEmailRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'otpcreator@example.com',
            otp: capturedEmailOtp,
            purpose: 'login',
            name: 'OTP Creator',
          }),
        })
      );
      expect(verifyEmailRes.status).toBe(200);
      const verifyEmailJson = await verifyEmailRes.json();
      expect(verifyEmailJson.success).toBe(true);
      expect(typeof verifyEmailJson.token).toBe('string');
      expect(verifyEmailJson.user.email).toBe('otpcreator@example.com');
      expect(verifyEmailJson.user.isVerified).toBe(true);
      expect(verifyEmailRes.headers.get('set-cookie')).toContain('mb_session=');

      // 4. Phone OTP flow
      const sendPhoneRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/send-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumber: '+919876543210', purpose: 'login' }),
        })
      );
      expect(sendPhoneRes.status).toBe(200);
      expect(capturedPhoneOtp).toMatch(/^\d{6}$/);

      const verifyPhoneRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumber: '+919876543210', code: capturedPhoneOtp, purpose: 'login' }),
        })
      );
      expect(verifyPhoneRes.status).toBe(200);
      const verifyPhoneJson = await verifyPhoneRes.json();
      expect(verifyPhoneJson.success).toBe(true);
      expect(verifyPhoneJson.user.phoneNumber).toBe('+919876543210');
    });
  });

  it('preserves wallet, earnings, firebaseUid, apiKey & media records across forgot-password and reset-password', async () => {
    await withIsolatedTempStorage(async () => {
      let resetOtp = '';
      vi.spyOn(mailer, 'deliverOtpMessage').mockImplementation(async (params) => {
        resetOtp = params.code;
        return { delivered: false, transport: 'local-offline-log' };
      });

      const migratedUser = db.createUserWithFirebase({
        firebaseUid: 'fb_legacy_creator_88',
        email: 'legacy.creator@example.com',
        emailVerified: true,
        name: 'Legacy Creator',
      });
      const origApiKey = migratedUser.apiKey;
      db.updateUserMonetization(migratedUser.id, {
        monetizationStatus: 'active',
        walletBalance: 4250,
        totalEarnings: 9800,
      });
      const savedMedia = db.addMediaFile({
        userId: migratedUser.id,
        userName: migratedUser.name,
        userEmail: migratedUser.email,
        title: 'Legacy Monetized Video',
        fileUrl: '/uploads/legacy_clip.mp4',
        storedName: 'legacy_clip.mp4',
        mimeType: 'video/mp4',
        fileType: 'video',
        fileSize: 2048,
        visibility: 'public',
      } as any);

      // Unknown email returns uniform 200 without issuing OTP
      const unknownRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody.unknown@example.com' }),
        })
      );
      expect(unknownRes.status).toBe(200);
      expect(resetOtp).toBe('');

      // Known email issues reset OTP
      const forgotRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'legacy.creator@example.com' }),
        })
      );
      expect(forgotRes.status).toBe(200);
      expect(resetOtp).toMatch(/^\d{6}$/);

      // Reject expired OTP cleanly
      const expired = issueOtp({
        identifier: 'legacy.creator@example.com',
        channel: 'email',
        purpose: 'reset_password',
        ttlMs: 1,
      });
      // wait > 2ms and test expired check using synthetic expired record
      const otps = db.getAuthOtps();
      otps[otps.length - 1]!.expiresAt = new Date(Date.now() - 5000).toISOString();
      db.setAuthOtps(otps);
      const expiredResetRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'legacy.creator@example.com',
            otp: expired.code,
            newPassword: 'NewStrongPassword123',
          }),
        })
      );
      expect(expiredResetRes.status).toBe(400);

      // Re-issue valid OTP & complete password reset
      await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'legacy.creator@example.com' }),
        })
      );
      const resetRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'legacy.creator@example.com',
            otp: resetOtp,
            newPassword: 'NewStrongPassword123',
          }),
        })
      );
      expect(resetRes.status).toBe(200);
      const resetJson = await resetRes.json();
      expect(resetJson.success).toBe(true);
      expect(resetJson.user.id).toBe(migratedUser.id);
      expect(resetJson.user.firebaseUid).toBe('fb_legacy_creator_88');
      expect(resetJson.user.apiKey).toBe(origApiKey);

      // Verify user can sign in with new self-hosted password and ALL historical data stayed intact
      const loginRes = await handleLegacy(
        new Request('http://127.0.0.1:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'legacy.creator@example.com',
            password: 'NewStrongPassword123',
          }),
        })
      );
      expect(loginRes.status).toBe(200);
      const wallet = db.getMonetizationData(migratedUser.id);
      expect(wallet.walletBalance).toBe(4250);
      expect(wallet.totalEarnings).toBe(9800);
      expect(wallet.monetizationStatus).toBe('active');
      expect(db.getMediaById(savedMedia.id)?.userId).toBe(migratedUser.id);
    });
  });

  it('disables Firebase JWK bridge when FIREBASE_AUTH_BRIDGE_ENABLED=false while self-hosted discovery & byte-range streaming work', async () => {
    await withIsolatedTempStorage(async (tempRoot) => {
      process.env['FIREBASE_AUTH_BRIDGE_ENABLED'] = 'false';
      process.env['APP_URL'] = 'https://video.example.org';
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      await expect(verifyFirebaseIdToken('fake.jwt.token')).rejects.toThrow(/bridge is disabled/i);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Discovery & Quick Key must never fall back to Lovable domain
      const discRes = await handleLegacy(new Request('http://127.0.0.1:3000/api'));
      expect(discRes.status).toBe(200);
      const discJson = await discRes.json();
      expect(discJson.config.baseUrl).toBe('https://video.example.org');
      expect(JSON.stringify(discJson)).not.toContain('lovable.app');

      // Seed local file + media record & test self-hosted HTTP 206 Byte-Range streaming
      const owner = db.createUser({
        name: 'Stream User',
        email: 'streamer@example.com',
        password: 'password123',
      });
      const sampleMp4 = new Uint8Array([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
        0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00,
        0x6d, 0x70, 0x34, 0x32, 0x69, 0x73, 0x6f, 0x6d,
      ]);
      const uploadsDir = path.join(tempRoot, 'uploads');
      fs.mkdirSync(uploadsDir, { recursive: true });
      fs.writeFileSync(path.join(uploadsDir, 'phase2_stream.mp4'), sampleMp4);

      db.addMediaFile({
        userId: owner.id,
        userName: owner.name,
        userEmail: owner.email,
        title: 'Phase 2 Local Stream',
        fileUrl: '/uploads/phase2_stream.mp4',
        storedName: 'phase2_stream.mp4',
        mimeType: 'video/mp4',
        fileType: 'video',
        fileSize: sampleMp4.byteLength,
        visibility: 'public',
      } as any);

      const streamRes = await handleLegacy(
        new Request('https://video.example.org/uploads/phase2_stream.mp4', {
          headers: { Range: 'bytes=4-11' },
        })
      );
      expect(streamRes.status).toBe(206);
      expect(streamRes.headers.get('content-range')).toBe(`bytes 4-11/${sampleMp4.byteLength}`);
      const slice = new Uint8Array(await streamRes.arrayBuffer());
      expect(Array.from(slice)).toEqual(Array.from(sampleMp4.slice(4, 12)));
    });
  });
});

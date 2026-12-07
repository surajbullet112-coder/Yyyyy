import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { db, type AuthOtpRecord } from '../db';
import { getJwtSecret } from '../middleware/auth';

export type OtpPurpose = 'login' | 'reset_password' | 'verify_email' | 'recovery';
export type OtpChannel = 'email' | 'phone';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeOtpIdentifier(raw: string, channel: OtpChannel): string {
  const trimmed = String(raw || '').trim();
  if (channel === 'email') {
    return trimmed.toLowerCase();
  }
  const digits = trimmed.replace(/[^\d+]/g, '');
  return digits;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function hashOtpCode(identifier: string, purpose: OtpPurpose, otpCode: string): string {
  const secretBytes = new TextEncoder().encode(getJwtSecret());
  const payloadBytes = new TextEncoder().encode(`${purpose}:${identifier}:${otpCode}`);
  const mac = hmac(sha256, secretBytes, payloadBytes);
  return Array.from(mac)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSixDigitOtp(): string {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  const code = 100000 + (buf[0]! % 900000);
  return String(code);
}

export function issueOtp(params: {
  identifier: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  ttlMs?: number;
}): { record: AuthOtpRecord; code: string; expiresInSeconds: number } {
  const normalized = normalizeOtpIdentifier(params.identifier, params.channel);
  if (!normalized) {
    throw new Error('Valid email or phone number is required for OTP.');
  }

  const now = Date.now();
  const ttl = Math.max(60_000, params.ttlMs ?? OTP_TTL_MS);
  const code = generateSixDigitOtp();
  const codeHash = hashOtpCode(normalized, params.purpose, code);

  // Purge stale records (>24h old) and invalidate earlier active OTPs for same identifier+purpose
  const existing = db.getAuthOtps().filter((r) => {
    const createdMs = Date.parse(r.createdAt) || 0;
    if (now - createdMs > ONE_DAY_MS) return false;
    return true;
  });

  const updated = existing.map((r) => {
    if (r.identifier === normalized && r.purpose === params.purpose && !r.usedAt) {
      return { ...r, usedAt: new Date(now).toISOString() };
    }
    return r;
  });

  const record: AuthOtpRecord = {
    id: `otp_${now}_${Math.random().toString(36).slice(2, 10)}`,
    identifier: normalized,
    channel: params.channel,
    purpose: params.purpose,
    codeHash,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    expiresAt: new Date(now + ttl).toISOString(),
    createdAt: new Date(now).toISOString(),
  };

  updated.push(record);
  db.setAuthOtps(updated);

  return {
    record,
    code,
    expiresInSeconds: Math.floor(ttl / 1000),
  };
}

export function verifyAndConsumeOtp(params: {
  identifier: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  code: string;
}): { ok: true; record: AuthOtpRecord } | { ok: false; error: string; status: number } {
  const normalized = normalizeOtpIdentifier(params.identifier, params.channel);
  const cleanCode = String(params.code || '').trim();
  if (!normalized || !/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: 'Invalid or missing 6-digit OTP code.', status: 400 };
  }

  const now = Date.now();
  const list = db.getAuthOtps();
  let targetIndex = -1;
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i]!;
    if (item.identifier === normalized && item.purpose === params.purpose && !item.usedAt) {
      targetIndex = i;
      break;
    }
  }

  if (targetIndex === -1) {
    return { ok: false, error: 'OTP not found or already used. Please request a new code.', status: 400 };
  }

  const target = { ...list[targetIndex]! };
  if (Date.parse(target.expiresAt) <= now) {
    target.usedAt = new Date(now).toISOString();
    list[targetIndex] = target;
    db.setAuthOtps([...list]);
    return { ok: false, error: 'OTP has expired. Please request a new code.', status: 400 };
  }

  if (target.attempts >= target.maxAttempts) {
    return { ok: false, error: 'Too many invalid OTP attempts. Please request a new code.', status: 429 };
  }

  const expectedHash = hashOtpCode(normalized, params.purpose, cleanCode);
  if (!constantTimeHexEqual(expectedHash, target.codeHash)) {
    target.attempts += 1;
    if (target.attempts >= target.maxAttempts) {
      target.usedAt = new Date(now).toISOString();
    }
    list[targetIndex] = target;
    db.setAuthOtps([...list]);
    return { ok: false, error: 'Incorrect OTP code.', status: 401 };
  }

  target.usedAt = new Date(now).toISOString();
  list[targetIndex] = target;
  db.setAuthOtps([...list]);
  return { ok: true, record: target };
}

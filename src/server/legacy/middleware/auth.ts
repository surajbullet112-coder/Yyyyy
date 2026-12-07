// @ts-nocheck
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Request, Response, NextFunction } from '../shims/express';
import jwt from '../shims/jsonwebtoken';
import { db } from '../db';
import { User } from '@/legacy-app/types';
import { verifyFirebaseIdToken } from '../services/firebaseVerify';

let cachedJwtSecret: string | null = null;

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getJwtSecret(): string {
  const envSecret = process.env['JWT_SECRET'];
  if (envSecret && envSecret.trim()) {
    return envSecret.trim();
  }
  if (cachedJwtSecret) {
    return cachedJwtSecret;
  }

  const randomBytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(randomBytes);
  const generated = bytesToHex(randomBytes);
  cachedJwtSecret = generated;
  return generated;
}

export const SESSION_COOKIE_NAME = 'mb_session';

export function extractSessionCookie(cookieHeader?: string): string | undefined {
  if (!cookieHeader || typeof cookieHeader !== 'string') return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return undefined;
}

export function buildSessionCookieHeader(token: string, isSecure = true): string {
  const maxAge = 60 * 60 * 24 * 365;
  if (isSecure) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}

export function buildClearSessionCookieHeader(isSecure = true): string {
  if (isSecure) {
    return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}

export function isSafeCookieMutationRequest(req: any): boolean {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req?.headers?.['x-requested-with']) return true;
  const origin = req?.headers?.origin;
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (origin && host) {
    try {
      const originHost = new URL(String(origin)).host.toLowerCase();
      const targetHost = String(host).split(',')[0].trim().toLowerCase();
      return originHost === targetHost;
    } catch {
      return false;
    }
  }
  return !origin;
}

const SAFE_HOST_RE = /^[a-zA-Z0-9._-]+(:\d{1,5})?$/;

export function isLoopbackHostname(rawHost?: string | null): boolean {
  if (!rawHost) return true;
  const trimmed = String(rawHost).trim().toLowerCase();
  const hostOnly = trimmed.startsWith('[')
    ? (trimmed.match(/^\[([^\]]+)\]/)?.[1] || '')
    : (trimmed.split(':')[0] || '');
  return (
    !hostOnly ||
    hostOnly === 'localhost' ||
    hostOnly === '127.0.0.1' ||
    hostOnly === '0.0.0.0' ||
    hostOnly === '::1' ||
    hostOnly.endsWith('.localhost')
  );
}

export function normalizeMediaBaseUrl(rawUrl: string | undefined, baseUrl = ''): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return baseUrl ? `${baseUrl}${trimmed}` : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (isLoopbackHostname(parsed.hostname)) {
      const rel = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return baseUrl ? `${baseUrl}${rel}` : rel;
    }
  } catch {
    // Keep non-URL strings unchanged
  }
  return trimmed;
}

export function getTrustedBaseUrl(req: any): string {
  const proto = req?.protocol === 'http' ? 'http' : 'https';
  const headerHost = String(req?.headers?.host || '').split(',')[0]?.trim() || '';
  const rawHostname = String(req?.hostname || '').trim();
  const candidates = [headerHost, rawHostname].filter(Boolean);
  const safeHost = candidates.find((candidate) => SAFE_HOST_RE.test(candidate));
  if (!safeHost || isLoopbackHostname(safeHost)) {
    return '';
  }
  return `${proto}://${safeHost}`;
}

export function createSignedUploadToken(
  storageKey: string,
  ttlSeconds = 3600,
  tokenVersion = 1,
  mediaId = ''
): string {
  const cleanKey = String(storageKey || '').replace(/^\/+/, '');
  const boundedTtl = Math.max(60, Math.min(86400, Math.floor(ttlSeconds)));
  const ver = Math.max(1, Math.floor(Number(tokenVersion) || 1));
  const mId = String(mediaId || '');
  const exp = Math.floor(Date.now() / 1000) + boundedTtl;
  const encoder = new TextEncoder();
  const payload = `upload:${cleanKey}:${exp}:${ver}:${mId}`;
  const sig = bytesToHex(hmac(sha256, encoder.encode(getJwtSecret()), encoder.encode(payload)));
  return `${exp}.${ver}.${sig}`;
}

export function verifySignedUploadToken(
  storageKey: string,
  rawToken: unknown,
  expectedVersion = 1,
  mediaId = ''
): boolean {
  if (typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 3) return false;
  const [expStr, verStr, sigHex] = parts;
  if (!expStr || !verStr || !sigHex || !/^\d+$/.test(expStr) || !/^\d+$/.test(verStr)) return false;
  const exp = Number(expStr);
  const ver = Number(verStr);
  const targetVer = Math.max(1, Math.floor(Number(expectedVersion) || 1));
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!Number.isFinite(ver) || ver !== targetVer) return false;

  const cleanKey = String(storageKey || '').replace(/^\/+/, '');
  const mId = String(mediaId || '');
  const encoder = new TextEncoder();
  const payload = `upload:${cleanKey}:${exp}:${ver}:${mId}`;
  const expected = bytesToHex(hmac(sha256, encoder.encode(getJwtSecret()), encoder.encode(payload)));
  return timingSafeHexEqual(sigHex.toLowerCase(), expected.toLowerCase());
}

export function verifyInternalAuthToken(rawToken: string): boolean {
  if (!rawToken || rawToken.startsWith('mb_')) return false;
  try {
    const decoded = jwt.verify(rawToken, getJwtSecret()) as {
      id?: string;
      email?: string;
      firebaseUid?: string;
    };
    return Boolean(decoded?.id || decoded?.email || decoded?.firebaseUid);
  } catch {
    return false;
  }
}

export function signUploadUrlPath(
  rawUrlOrPath: string,
  isPrivate: boolean,
  ttlSeconds = 3600,
  tokenVersion = 1,
  mediaId = ''
): string {
  if (!isPrivate || !rawUrlOrPath || typeof rawUrlOrPath !== 'string') {
    return rawUrlOrPath;
  }
  const idx = rawUrlOrPath.indexOf('/uploads/');
  if (idx === -1) return rawUrlOrPath;

  const prefix = rawUrlOrPath.slice(0, idx + '/uploads/'.length);
  const rest = rawUrlOrPath.slice(idx + '/uploads/'.length);
  const [keyAndQuery, hash = ''] = rest.split('#', 2);
  const [rawKey, rawQuery = ''] = keyAndQuery.split('?', 2);
  let decodedKey = rawKey;
  try {
    decodedKey = decodeURIComponent(rawKey);
  } catch {
    return rawUrlOrPath;
  }
  const token = createSignedUploadToken(decodedKey, ttlSeconds, tokenVersion, mediaId);
  const params = new URLSearchParams(rawQuery);
  params.set('st', token);
  const queryStr = params.toString();
  return `${prefix}${rawKey}${queryStr ? `?${queryStr}` : ''}${hash ? `#${hash}` : ''}`;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  authMethod?: 'apiKey' | 'bearer';
}

// Resolve internal self-hosted credentials, API keys, and optional companion Firebase tokens.
export async function resolveUserFromAuth(tokenOrKey: string): Promise<User | undefined> {
  if (!tokenOrKey || typeof tokenOrKey !== 'string') return undefined;

  // 1. Direct API Key check (must strictly exist in DB and not be revoked)
  if (tokenOrKey.startsWith('mb_live_') || tokenOrKey.startsWith('mb_')) {
    const user = db.findUserByApiKey(tokenOrKey);
    if (user) return user;
    return undefined;
  }

  // 2. Verify as an internal self-hosted MastiBase JWT.
  try {
    const decoded = jwt.verify(tokenOrKey, getJwtSecret()) as { id?: string; email?: string; firebaseUid?: string };
    if (decoded?.id) {
      const user = db.findUserByIdentifier(decoded.id);
      if (user) return user;
    }
    if (decoded?.email) {
      const user = db.findUserByEmail(decoded.email);
      if (user) return user;
    }
    if (decoded?.firebaseUid) {
      const user = db.findUserByFirebaseUid(decoded.firebaseUid);
      if (user) return user;
    }
  } catch {
    // Not signed by our internal JWT secret; continue to Firebase ID token verification
  }

  // 4. Cryptographically verify Firebase ID Token via RS256 + Google JWKs for companion apps.
  try {
    const payload = await verifyFirebaseIdToken(tokenOrKey);
    const firebaseUid = (payload.user_id || payload.sub) as string | undefined;
    if (firebaseUid) {
      const email = payload.email as string | undefined;
      const name = (payload.name || payload.display_name || (email ? email.split('@')[0] : `User ${firebaseUid.slice(0, 5)}`)) as string;
      const avatarUrl = (payload.picture || payload.avatar_url) as string | undefined;
      const phoneNumber = payload.phone_number as string | undefined;

      return db.createUserWithFirebase({
        firebaseUid,
        email,
        emailVerified: payload.email_verified === true,
        name,
        avatarUrl,
        phoneNumber
      });
    }
  } catch {
    // Invalid or forged Firebase token
  }

  return undefined;
}

export const authenticate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const apiKey =
      (req.headers['x-api-key'] as string) ||
      (req.query.apiKey as string) ||
      (req.query.api_key as string);
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const user = await resolveUserFromAuth(token);
      if (user) {
        req.user = user;
        const matchingAdminKey = apiKey && db.findUserByApiKey(String(apiKey).trim());
        const bearerIsApiKey = token.startsWith('mb_live_') || token.startsWith('mb_');
        req.authMethod = bearerIsApiKey || (matchingAdminKey?.id === user.id && user.role === 'admin') ? 'apiKey' : 'bearer';
        return next();
      }
    }

    if (apiKey && typeof apiKey === 'string') {
      const user = db.findUserByApiKey(apiKey.trim());
      if (user) {
        req.user = user;
        req.authMethod = 'apiKey';
        return next();
      }
    }

    const cookieToken = extractSessionCookie(req.headers?.cookie);
    if (cookieToken && isSafeCookieMutationRequest(req)) {
      const user = await resolveUserFromAuth(cookieToken);
      if (user) {
        req.user = user;
        req.authMethod = 'bearer';
        return next();
      }
    }

    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in or provide a valid API Key.'
    });
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Authentication failed.'
    });
  }
};

export const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
  try {
    const apiKey =
      (req.headers['x-api-key'] as string) ||
      (req.query.apiKey as string) ||
      (req.query.api_key as string);

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const user = await resolveUserFromAuth(token);
      if (user) {
        req.user = user;
        const matchingAdminKey = apiKey && db.findUserByApiKey(String(apiKey).trim());
        const bearerIsApiKey = token.startsWith('mb_live_') || token.startsWith('mb_');
        req.authMethod = bearerIsApiKey || (matchingAdminKey?.id === user.id && user.role === 'admin') ? 'apiKey' : 'bearer';
        return next();
      }
    }

    if (apiKey && typeof apiKey === 'string') {
      const user = db.findUserByApiKey(apiKey.trim());
      if (user) {
        req.user = user;
        req.authMethod = 'apiKey';
        return next();
      }
    }

    const cookieToken = extractSessionCookie(req.headers?.cookie);
    if (cookieToken && isSafeCookieMutationRequest(req)) {
      const user = await resolveUserFromAuth(cookieToken);
      if (user) {
        req.user = user;
        req.authMethod = 'bearer';
      }
    }
  } catch {
    // Ignore optional auth failures cleanly
  }
  return next();
};

export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Admin privileges required.'
    });
  }
  return next();
};

export const canAdminDelegate = (req: AuthenticatedRequest): boolean =>
  req.user?.role === 'admin' && req.authMethod === 'apiKey';

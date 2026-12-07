// @ts-nocheck
import jwt from '../shims/jsonwebtoken';

export interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
  use?: string;
}

export interface VerifiedFirebasePayload {
  user_id?: string;
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  display_name?: string;
  picture?: string;
  avatar_url?: string;
  phone_number?: string;
  aud: string;
  iss: string;
  exp: number;
  iat?: number;
}

let cachedJwks: GoogleJwk[] | null = null;
let jwksExpiresAt = 0;

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function getFirebasePublicJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedJwks && Date.now() < jwksExpiresAt) {
    return cachedJwks;
  }
  const resp = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public JWKs');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const json = (await resp.json()) as { keys?: GoogleJwk[] };
  cachedJwks = Array.isArray(json.keys) ? json.keys : [];
  jwksExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedJwks;
}

export function isFirebaseBridgeEnabled(): boolean {
  const raw = process.env['FIREBASE_AUTH_BRIDGE_ENABLED']?.trim().toLowerCase();
  return raw !== 'false' && raw !== '0' && raw !== 'off';
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebasePayload> {
  if (!isFirebaseBridgeEnabled()) {
    throw new Error('Firebase token bridge is disabled; use self-hosted email/password or OTP login.');
  }
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing Firebase ID token');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token');
  }
  const decoded = jwt.decode(idToken, { complete: true }) as any;
  if (!decoded || !decoded.header || !decoded.payload) {
    throw new Error('Invalid Firebase ID token structure');
  }
  const { header, payload } = decoded;
  const allowedProjectIds = Array.from(
    new Set(
      [
        process.env['FIREBASE_PROJECT_ID'],
        'masti-video-ed711',
      ].filter((id): id is string => Boolean(id && id.trim()))
    )
  );
  const nowSec = Math.floor(Date.now() / 1000);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase ID token algorithm or key id');
  }
  const matchedProjectId = allowedProjectIds.find((id) => payload.aud === id);
  if (!matchedProjectId) {
    throw new Error('Firebase token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${matchedProjectId}`) {
    throw new Error('Firebase token issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Firebase token subject missing');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase token expired');
  }
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued in the future');
  }

  let jwks = await getFirebasePublicJwks();
  let jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) {
    // Key may have rotated; force-refresh once
    jwks = await getFirebasePublicJwks(true);
    jwk = jwks.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Unknown Firebase signing key');
  }

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlToUint8Array(parts[2]);
  const isValid = await globalThis.crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );
  if (!isValid) {
    throw new Error('Invalid Firebase ID token signature');
  }
  return payload as VerifiedFirebasePayload;
}

// @ts-nocheck
// HS256 JWT sign/verify/decode compatible with the jsonwebtoken API (synchronous).
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function parseExp(v: any): number {
  if (typeof v === "number") return v;
  const m = /^(\d+)\s*([smhdwy]?)/.exec(String(v));
  if (!m) return 0;
  const mult: Record<string, number> = { "": 1, s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31557600 };
  return Number(m[1]) * mult[m[2]];
}

function sign(payload: any, secret: string, opts: any = {}) {
  const header = { alg: "HS256", typ: "JWT" };
  const body: any = { ...payload, iat: Math.floor(Date.now() / 1000) };
  if (opts.expiresIn) body.exp = body.iat + parseExp(opts.expiresIn);
  const h = b64url(enc.encode(JSON.stringify(header)));
  const p = b64url(enc.encode(JSON.stringify(body)));
  const sig = b64url(hmac(sha256, enc.encode(secret), enc.encode(`${h}.${p}`)));
  return `${h}.${p}.${sig}`;
}

function decode(token: string, opts: any = {}) {
  try {
    const [h, p, s] = token.split(".");
    const header = JSON.parse(dec.decode(fromB64url(h)));
    const payload = JSON.parse(dec.decode(fromB64url(p)));
    return opts.complete ? { header, payload, signature: s } : payload;
  } catch {
    return null;
  }
}

function verify(token: string, secret: string) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("jwt malformed");
  const expected = b64url(hmac(sha256, enc.encode(secret), enc.encode(`${parts[0]}.${parts[1]}`)));
  if (expected !== parts[2]) throw new Error("invalid signature");
  const payload = decode(token);
  if (payload?.exp && payload.exp < Date.now() / 1000) throw new Error("jwt expired");
  return payload;
}

export default { sign, verify, decode };

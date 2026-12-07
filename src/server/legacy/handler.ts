// Bridges an incoming web Request to the original MastiBase Express-style app.
import fs from "node:fs";
import path from "node:path";
import app from "./app";
import { db } from "./db";
import {
  resolveUserFromAuth,
  verifyInternalAuthToken,
  verifySignedUploadToken,
  extractSessionCookie,
  isSafeCookieMutationRequest,
} from "./middleware/auth";
import { createRes } from "./shims/express";
import {
  getSafeServeMimeType,
  isSupportedServeKey,
  MAX_UPLOAD_FILE_BYTES,
  normalizeUploadedMime,
  validateUploadedFileBytes,
} from "./services/uploadSafety";
import { normalizeStorageKey } from "./services/videoQuality";
import {
  schedulePendingVideosSweep,
  scheduleServerAutoQuality,
  type ServerStorageBridge,
} from "./services/serverAutoQuality";
import { verifyFirebaseIdToken } from "./services/firebaseVerify";
import { isPostgresConfigured } from "@/db/index";
import { loadSnapshotFromPostgres, syncSnapshotToPostgres } from "@/db/pgStateRepository";
import {
  getDataDir,
  getLegacyDataDirectories,
  resolveUploadReadPath,
  saveUploadBuffer as saveLocalUploadBuffer,
  readUploadBuffer as readLocalUploadBuffer,
  deleteUploadKeys,
  streamLocalUploadResponse,
} from "../storage/storageProvider";

function buildCorsHeaders(request?: Request): Record<string, string> {
  const origin = request?.headers.get("origin")?.trim();
  const base: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, PATCH",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, x-user-id, x-user-name, X-Requested-With, Range, Accept, Cache-Control",
    "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length, Content-Type",
  };
  if (origin && origin !== "null") {
    return {
      ...base,
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Vary": "Origin",
    };
  }
  return {
    ...base,
    "Access-Control-Allow-Origin": "*",
  };
}

const UPLOAD_SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox",
};

function isTestRuntime(): boolean {
  return process.env["VITEST"] === "true" || process.env["NODE_ENV"] === "test";
}

function getLocalStateFile(): string {
  if (isTestRuntime() && !process.env["DATA_DIR"]?.trim() && !process.env["STORAGE_ROOT"]?.trim()) {
    return "/tmp/mastibase_state.json";
  }
  return path.join(getDataDir(), "mastibash_db.json");
}

let localHydrated = false;
let writeTail: Promise<void> = Promise.resolve();

function runWithWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeTail.then(fn, fn);
  writeTail = next.then(() => undefined, () => undefined);
  return next;
}

function isVitestFixtureSnapshot(parsed: any): boolean {
  if (!parsed || typeof parsed !== "object") return false;
  const users: any[] = Array.isArray(parsed.users) ? parsed.users : [];
  const media: any[] = Array.isArray(parsed.media_files) ? parsed.media_files : [];
  return (
    users.some((u) => typeof u?.id === "string" && u.id.startsWith("usr_sec_")) ||
    media.some((m) => m?.id === "med_priv_a" || String(m?.fileUrl || "").includes("https://test.local/"))
  );
}

function readLegacyLocalFallbackState(): any | null {
  const primary = getLocalStateFile();
  const candidates = [primary];
  if (!isTestRuntime()) {
    const { legacyDataDir } = getLegacyDataDirectories();
    candidates.push(path.join(legacyDataDir, "mastibash_db.json"), "/tmp/mastibase_state.json");
  }
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        if (!isTestRuntime() && isVitestFixtureSnapshot(parsed)) {
          continue;
        }
        return parsed;
      } catch {
        // Ignore corrupt/partial fallback file and try next
      }
    }
  }
  return null;
}

function persistLocalStateFile() {
  try {
    const stateFile = getLocalStateFile();
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmpFile = `${stateFile}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(db.__snapshot(true)));
    try {
      fs.renameSync(tmpFile, stateFile);
    } catch {
      fs.copyFileSync(tmpFile, stateFile);
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // Ignore locked temp cleanup
      }
    }
  } catch (err) {
    console.error("[MastiBase] Failed to persist local state:", err);
  }
}

function resolveMediaForStorageKey(safeKey: string): {
  found: boolean;
  isPrivate: boolean;
  ownerId?: string;
  mediaId: string;
  tokenVersion: number;
} {
  const encodedKey = safeKey.split("/").map(encodeURIComponent).join("/");
  const suffixPlain = `/uploads/${safeKey}`;
  const suffixEncoded = `/uploads/${encodedKey}`;

  const matchesUrl = (raw?: string) => {
    if (!raw || typeof raw !== "string") return false;
    const withoutQuery = (raw.split("?")[0] ?? "").split("#")[0] ?? "";
    return withoutQuery.endsWith(suffixPlain) || withoutQuery.endsWith(suffixEncoded);
  };

  for (const media of db.getAllMedia()) {
    let referencesKey =
      media.storedName === safeKey ||
      matchesUrl(media.fileUrl) ||
      matchesUrl(media.videoUrl) ||
      matchesUrl(media.posterUrl) ||
      matchesUrl(media.thumbnailUrl) ||
      matchesUrl(media.music?.url);

    if (!referencesKey && media.qualityFiles) {
      referencesKey = Object.values(media.qualityFiles).some((v) => v === safeKey);
    }

    if (!referencesKey && media.hlsFiles) {
      for (const entry of Object.values(media.hlsFiles)) {
        if (!entry) continue;
        if (
          entry.playlist === safeKey ||
          entry.initSegment === safeKey ||
          (Array.isArray(entry.segments) && entry.segments.includes(safeKey))
        ) {
          referencesKey = true;
          break;
        }
      }
    }

    if (referencesKey) {
      return {
        found: true,
        isPrivate: media.visibility === "private",
        ownerId: media.userId,
        mediaId: media.id,
        tokenVersion: Math.max(1, Math.floor(Number((media as any).tokenVersion) || 1)),
      };
    }
  }

  for (const user of db.getUsers()) {
    if (matchesUrl((user as any).avatarUrl)) {
      return {
        found: true,
        isPrivate: false,
        ownerId: user.id,
        mediaId: "",
        tokenVersion: 1,
      };
    }
  }

  return { found: false, isPrivate: true, mediaId: "", tokenVersion: 1 };
}

function canonicalApiPath(pathname: string): string {
  return pathname.replace(/^\/api\/v1(?=\/|$)/, "/api");
}

function isPublicLegacyRequest(method: string, pathname: string): boolean {
  const path = canonicalApiPath(pathname);
  if (method === "GET") {
    return [
      /^\/api\/?$/,
      /^\/api\/(?:health(?:\/db)?|status|discovery|admob)$/,
      /^\/api\/videos(?:\/(?:feed|for-you|admob|[^/]+))?$/,
      /^\/api\/videos\/social\/(?:videos\/[^/]+\/comments|live\/[^/]+)$/,
      /^\/api\/media(?:\/(?:search|stream\/[^/]+|[^/]+))?$/,
      /^\/api\/search$/,
      /^\/api\/hls\/[^/]+\/(?:master\.m3u8|[^/]+\/index\.m3u8|[^/]+\/segment\/[^/]+)$/,
      /^\/api\/social\/(?:like|likes|comment|comments|share)\/[^/]+$/,
      /^\/api\/social\/monetization\/(?:config|stats\/config)$/,
    ].some((route) => route.test(path));
  }

  if (method === "POST") {
    return [
      /^\/api\/auth\/(?:login|register|logout|send-otp|verify-otp|forgot-password|reset-password|google|phone|email-sync|check-recovery|firebase-login|firebase-sync)$/,
      /^\/api\/social\/(?:watch|share|shares)$/,
      /^\/api\/videos\/(?:watch|social\/videos\/[^/]+\/(?:watch|share))$/,
    ].some((route) => route.test(path));
  }

  return false;
}

async function hasValidRequestCredential(
  request: Request,
  url: URL
): Promise<boolean> {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  const apiKeyCandidates = new Set<string>();
  const headerKey = request.headers.get("x-api-key")?.trim();
  if (headerKey) apiKeyCandidates.add(headerKey);
  const queryKey = url.searchParams.get("apiKey")?.trim();
  const snakeQueryKey = url.searchParams.get("api_key")?.trim();
  if (queryKey) apiKeyCandidates.add(queryKey);
  if (snakeQueryKey) apiKeyCandidates.add(snakeQueryKey);
  if (bearer.startsWith("mb_")) apiKeyCandidates.add(bearer);

  for (const candidate of apiKeyCandidates) {
    if (db.findUserByApiKey(candidate)) {
      return true;
    }
  }

  if (bearer && !bearer.startsWith("mb_")) {
    if (verifyInternalAuthToken(bearer)) return true;
    try {
      await verifyFirebaseIdToken(bearer);
      return true;
    } catch {
      // Continue to session cookie check
    }
  }

  const cookieToken = extractSessionCookie(request.headers.get("cookie") || undefined);
  if (cookieToken) {
    const reqShape = {
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
    };
    if (isSafeCookieMutationRequest(reqShape) && verifyInternalAuthToken(cookieToken)) {
      return true;
    }
  }

  return false;
}

export async function proxyStorageObject(
  request: Request,
  signedUrl: string,
  expectedStorageOrigin: string,
  contentType: string,
  fetcher: typeof fetch = fetch
): Promise<Response> {
  const cors = buildCorsHeaders(request);
  const notFound = () => Response.json(
    { success: false, error: "Media file not found" },
    { status: 404, headers: { ...cors, ...UPLOAD_SECURITY_HEADERS, "Cache-Control": "private, no-store" } }
  );

  try {
    const target = new URL(signedUrl);
    const expectedOrigin = new URL(expectedStorageOrigin).origin;
    if (target.protocol !== "https:" || target.origin !== expectedOrigin) {
      return Response.json(
        { success: false, error: "Media file not found" },
        { status: 404, headers: { ...cors, ...UPLOAD_SECURITY_HEADERS, "Cache-Control": "private, no-store" } }
      );
    }

    const upstreamHeaders = new Headers();
    const range = request.headers.get("range");
    if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
      upstreamHeaders.set("Range", range);
    }
    const upstream = await fetcher(target.href, {
      method: "GET",
      headers: upstreamHeaders,
      redirect: "follow",
    });
    if (upstream.status === 404) return notFound();
    if (upstream.status === 416) {
      return new Response(null, {
        status: 416,
        headers: {
          ...cors,
          ...UPLOAD_SECURITY_HEADERS,
          "Accept-Ranges": "bytes",
          "Content-Range": upstream.headers.get("content-range") || "bytes */*",
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (!upstream.ok && upstream.status !== 206) return notFound();

    const responseHeaders = new Headers({
      ...cors,
      ...UPLOAD_SECURITY_HEADERS,
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
      "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
    });
    for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return notFound();
  }
}

export async function handleLegacy(request: Request): Promise<Response> {
  const cors = buildCorsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  const url = new URL(request.url);
  const apiPath = canonicalApiPath(url.pathname);
  if (request.method === "HEAD" && (apiPath === "/api" || apiPath.startsWith("/api/") || url.pathname.startsWith("/uploads/"))) {
    return Response.json(
      { success: false, error: "HEAD requests are not supported for this resource." },
      { status: 405, headers: { ...cors, Allow: "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Cache-Control": "no-store" } }
    );
  }
  if (request.method === "POST" && apiPath === "/api/auth/check-recovery") {
    return Response.json(
      {
        success: true,
        message: "If this email has saved app data, signing in with Firebase using it will reconnect that data.",
      },
      { headers: { ...cors, "Cache-Control": "no-store" } }
    );
  }

  const usePostgres = isPostgresConfigured();

  const loadDbState = async (): Promise<boolean> => {
    let allowDbWrite = true;
    if (usePostgres) {
      try {
        const pgSnapshot = await loadSnapshotFromPostgres();
        db.__dirty = false;
        if (pgSnapshot) {
          db.__hydrate(pgSnapshot);
        } else if (!localHydrated) {
          localHydrated = true;
          const legacyState = readLegacyLocalFallbackState();
          if (legacyState) {
            db.__hydrate(legacyState);
          }
          // Seed PostgreSQL with initial state if empty (preserves all users/records on first boot)
          try {
            await syncSnapshotToPostgres(db.__snapshot(true));
          } catch (seedErr: any) {
            console.error("[MastiBase] Initial PostgreSQL seed warning:", seedErr?.message || seedErr);
          }
        }
      } catch (pgErr: any) {
        allowDbWrite = false;
        console.error("[MastiBase] PostgreSQL load fallback to local disk:", pgErr?.message || pgErr);
        if (!localHydrated) {
          localHydrated = true;
          const fallback = readLegacyLocalFallbackState();
          if (fallback) db.__hydrate(fallback);
        }
      }
      db.__dirty = false;
      return allowDbWrite;
    }

    if (!localHydrated) {
      localHydrated = true;
      const parsed = readLegacyLocalFallbackState();
      if (parsed) {
        db.__hydrate(parsed);
      }
    }
    db.__dirty = false;
    return allowDbWrite;
  };

  const isApiRequest = apiPath === "/api" || apiPath.startsWith("/api/");
  if (isApiRequest && !isPublicLegacyRequest(request.method, url.pathname)) {
    const hasValidCredential = await hasValidRequestCredential(request, url);
    if (!hasValidCredential) {
      return Response.json(
        { success: false, error: "Authentication required." },
        { status: 401, headers: { ...cors, "Cache-Control": "no-store" } }
      );
    }
  }

  // Media files: serve strictly from self-hosted local storage with full HTTP 206 Byte-Range streaming.
  if (url.pathname.startsWith("/uploads/")) {
    let rawName = "";
    try {
      rawName = decodeURIComponent(url.pathname.slice("/uploads/".length));
    } catch {
      return Response.json({ success: false, error: "Invalid media key" }, { status: 400, headers: cors });
    }
    const safeKey = normalizeStorageKey(rawName);
    const mimeType = safeKey ? getSafeServeMimeType(safeKey) : null;
    if (!safeKey || !mimeType) {
      return Response.json({ success: false, error: "Unsupported or invalid media key" }, { status: 403, headers: cors });
    }

    await loadDbState();
    const resolved = resolveMediaForStorageKey(safeKey);
    if (!resolved.found) {
      return Response.json(
        { success: false, error: "Media file not found or has been deleted" },
        { status: 404, headers: { ...cors, ...UPLOAD_SECURITY_HEADERS, "Cache-Control": "private, no-store" } }
      );
    }

    const { isPrivate, ownerId, mediaId, tokenVersion } = resolved;
    if (isPrivate) {
      const signedToken = url.searchParams.get("st");
      let authorized = verifySignedUploadToken(safeKey, signedToken, tokenVersion, mediaId);

      if (!authorized) {
        const apiKey = request.headers.get("x-api-key") || url.searchParams.get("apiKey") || url.searchParams.get("api_key");
        const authHeader = request.headers.get("authorization");
        const cookieToken = extractSessionCookie(request.headers.get("cookie") || undefined);
        const tokenOrKey = apiKey?.trim() || (authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "") || cookieToken || "";
        if (tokenOrKey) {
          const user = await resolveUserFromAuth(tokenOrKey);
          if (user && (user.role === "admin" || (ownerId && user.id === ownerId))) {
            authorized = true;
          }
        }
      }

      if (!authorized) {
        return Response.json(
          { success: false, error: "Access denied: Private media file requires authorization" },
          { status: 403, headers: { ...cors, ...UPLOAD_SECURITY_HEADERS, "Cache-Control": "private, no-store" } }
        );
      }
    }

    return streamLocalUploadResponse(request, safeKey, cors, UPLOAD_SECURITY_HEADERS);
  }

  const readUploadBuffer = async (name: string): Promise<Uint8Array> => {
    const key = normalizeStorageKey(name);
    if (!key) throw new Error("Invalid media storage key");
    return readLocalUploadBuffer(key);
  };

  const saveUploadBuffer = async (name: string, value: Uint8Array | Buffer | string, type: string): Promise<void> => {
    const key = normalizeStorageKey(name);
    if (!key || !isSupportedServeKey(key)) throw new Error("Invalid or unsupported media storage key");
    const byteLength =
      typeof value === "string"
        ? Buffer.byteLength(value, "utf-8")
        : value.byteLength;
    if (byteLength > MAX_UPLOAD_FILE_BYTES) {
      throw new Error("Uploaded media payload exceeds size limit");
    }
    await saveLocalUploadBuffer(key, value, type, { skipMagicByteCheck: true });
  };

  const persistCurrentDbSnapshot = async (_allowDbWrite: boolean) => {
    if (usePostgres) {
      try {
        await syncSnapshotToPostgres(db.__snapshot(true));
      } catch (err: any) {
        console.error("[MastiBase] Failed to sync snapshot to PostgreSQL, writing local fallback:", err?.message || err);
        persistLocalStateFile();
      }
      return;
    }
    persistLocalStateFile();
  };

  const storageBridge: ServerStorageBridge = {
    hasUploadAsset: (name: string) => Boolean(resolveUploadReadPath(name)),
    readUploadBuffer,
    saveUploadBuffer,
    patchMediaRecord: async (mediaId: string, patch: Record<string, any>) => {
      return runWithWriteLock(async () => {
        const allowDbWrite = true;
        if (usePostgres) {
          try {
            const pgSnapshot = await loadSnapshotFromPostgres();
            if (pgSnapshot) db.__hydrate(pgSnapshot);
          } catch (err: any) {
            console.error("[MastiBase] Failed to refresh PG state during background quality save:", err?.message || err);
          }
        }

        const current = db.getMediaById(mediaId);
        if (!current) return null;

        const mergedPatch: Record<string, any> = { ...patch };
        if (patch["qualityFiles"]) {
          mergedPatch["qualityFiles"] = { ...(current.qualityFiles || {}), ...patch["qualityFiles"] };
        }
        if (patch["qualitySizes"]) {
          mergedPatch["qualitySizes"] = { ...(current.qualitySizes || {}), ...patch["qualitySizes"] };
        }
        if (patch["hlsFiles"]) {
          mergedPatch["hlsFiles"] = { ...(current.hlsFiles || {}), ...patch["hlsFiles"] };
        }

        const updated = db.updateMediaFile(mediaId, mergedPatch as any);
        if (db.__dirty) {
          await persistCurrentDbSnapshot(allowDbWrite);
          db.__dirty = false;
        }
        return updated;
      });
    },
  };

  const headers: Record<string, string> = {};
  request.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  if (!headers["host"]) {
    headers["host"] = url.host;
  }
  if (!headers["x-forwarded-proto"]) {
    headers["x-forwarded-proto"] = url.protocol.replace(":", "");
  }

  const query: Record<string, any> = {};
  url.searchParams.forEach((v, k) => {
    if (k in query) query[k] = ([] as any[]).concat(query[k], v);
    else query[k] = v;
  });

  let body: any = {};
  let formData: FormData | undefined;
  const ct = headers["content-type"] || "";
  if (!["GET", "HEAD"].includes(request.method)) {
    try {
      if (ct.includes("application/json")) body = await request.json();
      else if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
        formData = await request.formData();
        formData.forEach((v, k) => {
          if (typeof v === "string") body[k] = k in body ? ([] as any[]).concat(body[k], v) : v;
        });
      } else {
        const t = await request.text();
        if (t) { try { body = JSON.parse(t); } catch { body = t; } }
      }
    } catch {
      body = {};
    }
  }

  const isReadOnly = request.method === "GET" || request.method === "HEAD";

  const executeWithDb = async (): Promise<Response> => {
    const allowDbWrite = await loadDbState();
    schedulePendingVideosSweep(storageBridge);

    const req: any = {
      method: request.method,
      url: url.pathname + url.search,
      originalUrl: url.pathname + url.search,
      path: url.pathname,
      baseUrl: "",
      query,
      params: {},
      body,
      headers,
      protocol: headers["x-forwarded-proto"],
      hostname: url.hostname,
      ip: headers["cf-connecting-ip"] || headers["x-forwarded-for"] || "",
      _formData: formData,
      get(n: string) { return headers[n.toLowerCase()]; },
      header(n: string) { return headers[n.toLowerCase()]; },
      _saveUpload: async (name: string, file: File, type: string) => {
        const key = normalizeStorageKey(name);
        const normalizedMime = normalizeUploadedMime(type);
        if (!key || !isSupportedServeKey(key) || !normalizedMime || normalizedMime === "application/octet-stream") {
          throw new Error("Unsupported or unsafe upload file type");
        }
        if (typeof file?.size === "number" && file.size > MAX_UPLOAD_FILE_BYTES) {
          throw new Error("Uploaded file exceeds size limit");
        }
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        if (bytes.byteLength > MAX_UPLOAD_FILE_BYTES) {
          throw new Error("Uploaded file exceeds size limit");
        }
        const sigCheck = validateUploadedFileBytes(key, bytes);
        if (!sigCheck.ok) {
          throw new Error(sigCheck.error);
        }
        await saveLocalUploadBuffer(key, bytes, normalizedMime);
      },
      _saveUploadBuffer: saveUploadBuffer,
      _readUploadBuffer: readUploadBuffer,
      _readUploadText: async (name: string) => {
        const bytes = await readUploadBuffer(name);
        return new TextDecoder().decode(bytes);
      },
      _scheduleAutoQuality: (mediaId: string) => scheduleServerAutoQuality(mediaId, storageBridge),
      _sweepPendingAutoQuality: () => schedulePendingVideosSweep(storageBridge),
    };
    const res = createRes();

    const result: any = await (app as any).handle(req, res);
    if (!res.ended) {
      if (result?.err) {
        console.error("[MastiBase] Unhandled error:", result.err);
        const status = Number(result.err?.statusCode || result.err?.status) || 400;
        res.status(status >= 400 && status < 600 ? status : 500).json({
          success: false,
          error: result.err?.message || "Server error",
        });
      } else {
        res.status(404).json({ success: false, error: "Endpoint not found" });
      }
    }

    if (db.__dirty) {
      const deletedKeys = db.consumeDeletedUploadKeys();
      if (deletedKeys.length > 0) {
        deleteUploadKeys(deletedKeys);
      }
      await persistCurrentDbSnapshot(allowDbWrite);
      db.__dirty = false;
    }

    const out = new Headers(res.headers);
    Object.entries(cors).forEach(([k, v]) => { if (!out.has(k)) out.set(k, v); });
    const isHlsOrStreamRoute =
      url.pathname.startsWith("/api/v1/hls/") ||
      url.pathname.startsWith("/api/hls/") ||
      url.pathname.startsWith("/api/v1/media/stream/") ||
      url.pathname.startsWith("/api/media/stream/");
    if (!url.pathname.startsWith("/uploads/") && !isHlsOrStreamRoute) {
      out.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      out.set("Pragma", "no-cache");
      out.set("Expires", "0");
    }
    return new Response(request.method === "HEAD" ? null : res.body, { status: res.statusCode, headers: out });
  };

  if (isReadOnly) {
    // Ensure GET waits for any in-flight write commit so latest social/profile data is returned.
    await writeTail;
    return executeWithDb();
  }

  return runWithWriteLock(executeWithDb);
}

import fs from 'node:fs';
import { Readable } from 'node:stream';
import path from 'pathe';
import {
  getSafeServeMimeType,
  isSupportedServeKey,
  MAX_UPLOAD_FILE_BYTES,
  resolveContainedPath,
  validateUploadedFileBytes,
} from '../legacy/services/uploadSafety';
import { normalizeStorageKey } from '../legacy/services/videoQuality';

function isTestRuntime(): boolean {
  return process.env['VITEST'] === 'true' || process.env['NODE_ENV'] === 'test';
}

export function getStorageRoot(): string {
  const envRoot = process.env['STORAGE_ROOT']?.trim();
  if (envRoot) {
    return path.resolve(envRoot);
  }
  return path.resolve(process.cwd(), 'storage');
}

export function getUploadsDir(): string {
  const envUploads = process.env['UPLOADS_DIR']?.trim();
  if (envUploads) {
    return path.resolve(envUploads);
  }
  const envRoot = process.env['STORAGE_ROOT']?.trim();
  if (envRoot) {
    return path.join(path.resolve(envRoot), 'uploads');
  }
  if (isTestRuntime()) {
    return path.resolve('/tmp', 'mastibase-uploads');
  }
  return path.join(getStorageRoot(), 'uploads');
}

export function getDataDir(): string {
  const envData = process.env['DATA_DIR']?.trim();
  if (envData) {
    return path.resolve(envData);
  }
  const envRoot = process.env['STORAGE_ROOT']?.trim();
  if (envRoot) {
    return path.join(path.resolve(envRoot), 'data');
  }
  if (isTestRuntime()) {
    return path.resolve('/tmp');
  }
  return path.join(getStorageRoot(), 'data');
}

export function getLegacyDataDirectories(): { legacyDataDir: string; legacyUploadsDir: string } {
  return {
    legacyDataDir: path.resolve(process.cwd(), 'data'),
    legacyUploadsDir: path.resolve(process.cwd(), 'uploads'),
  };
}

export function ensureStorageDirectories(): {
  storageRoot: string;
  dataDir: string;
  uploadsDir: string;
} {
  const storageRoot = getStorageRoot();
  const dataDir = getDataDir();
  const uploadsDir = getUploadsDir();

  for (const dir of [storageRoot, dataDir, uploadsDir, path.join(uploadsDir, 'hls'), path.join(uploadsDir, 'posters')]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return { storageRoot, dataDir, uploadsDir };
}

export function getStorageStats(): {
  driver: 'local';
  storageRoot: string;
  dataDir: string;
  uploadsDir: string;
} {
  return {
    driver: 'local',
    storageRoot: getStorageRoot(),
    dataDir: getDataDir(),
    uploadsDir: getUploadsDir(),
  };
}

function getUploadSearchRoots(): string[] {
  const roots = [getUploadsDir()];
  if (isTestRuntime()) {
    roots.push(path.resolve('/tmp', 'mastibase-uploads'));
  }
  const { legacyUploadsDir } = getLegacyDataDirectories();
  roots.push(legacyUploadsDir);
  return Array.from(new Set(roots));
}

export function resolveUploadReadPath(storageKey: string): string | null {
  const safeKey = normalizeStorageKey(storageKey);
  if (!safeKey || !isSupportedServeKey(safeKey)) {
    return null;
  }

  for (const root of getUploadSearchRoots()) {
    const resolved = resolveContainedPath(root, safeKey);
    if (resolved && fs.existsSync(resolved)) {
      try {
        const stat = fs.statSync(resolved);
        if (stat.isFile()) {
          return resolved;
        }
      } catch {
        // Ignore stat race and try next root
      }
    }
  }

  return null;
}

export async function saveUploadBuffer(
  storageKey: string,
  value: Uint8Array | Buffer | string,
  _mimeType?: string,
  options: { skipMagicByteCheck?: boolean } = {}
): Promise<{ key: string; bytes: number; path: string }> {
  if (!storageKey || typeof storageKey !== 'string' || storageKey.includes('\\')) {
    throw new Error('Invalid or unsafe storage key');
  }
  const safeKey = normalizeStorageKey(storageKey);
  if (!safeKey || !isSupportedServeKey(safeKey)) {
    throw new Error('Unsupported or invalid media storage key');
  }

  const bytes =
    typeof value === 'string'
      ? new Uint8Array(Buffer.from(value, 'utf-8'))
      : value instanceof Uint8Array
      ? value
      : new Uint8Array(value);

  if (bytes.byteLength > MAX_UPLOAD_FILE_BYTES) {
    throw new Error('Uploaded file exceeds maximum size limit');
  }

  if (!options.skipMagicByteCheck) {
    const sig = validateUploadedFileBytes(safeKey, bytes);
    if (!sig.ok) {
      throw new Error(sig.error);
    }
  }

  const uploadsDir = getUploadsDir();
  const targetPath = resolveContainedPath(uploadsDir, safeKey);
  if (!targetPath) {
    throw new Error('Storage key resolves outside uploads directory');
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpPath, bytes);
    try {
      fs.renameSync(tmpPath, targetPath);
    } catch {
      fs.copyFileSync(tmpPath, targetPath);
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
    }
    throw err;
  }

  return {
    key: safeKey,
    bytes: bytes.byteLength,
    path: targetPath,
  };
}

export async function readUploadBuffer(storageKey: string): Promise<Uint8Array> {
  const filePath = resolveUploadReadPath(storageKey);
  if (!filePath) {
    throw new Error('Media file not found');
  }
  const buf = fs.readFileSync(filePath);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function deleteUploadKeys(keys: string[]): number {
  if (!Array.isArray(keys) || keys.length === 0) return 0;
  let deletedCount = 0;
  const roots = getUploadSearchRoots();
  if (!roots.includes(path.resolve('/tmp', 'mastibase-uploads'))) {
    roots.push(path.resolve('/tmp', 'mastibase-uploads'));
  }

  for (const rawKey of keys) {
    const safeKey = normalizeStorageKey(String(rawKey || ''));
    if (!safeKey) continue;
    for (const root of roots) {
      const target = resolveContainedPath(root, safeKey);
      if (target && fs.existsSync(target)) {
        try {
          if (fs.statSync(target).isFile()) {
            fs.unlinkSync(target);
            deletedCount += 1;
          }
        } catch {
          // Ignore locked/missing file
        }
      }
    }
  }

  return deletedCount;
}

function parseSingleByteRange(
  rangeHeader: string,
  fileSize: number
): { ok: true; start: number; end: number } | { ok: false } {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return { ok: false };

  const startRaw = match[1];
  const endRaw = match[2];

  if (!startRaw && !endRaw) return { ok: false };

  let start = 0;
  let end = fileSize - 1;

  if (!startRaw && endRaw) {
    const suffixLen = Number(endRaw);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return { ok: false };
    start = Math.max(0, fileSize - suffixLen);
  } else if (startRaw && !endRaw) {
    start = Number(startRaw);
    if (!Number.isFinite(start) || start < 0 || start >= fileSize) return { ok: false };
  } else {
    start = Number(startRaw);
    end = Number(endRaw);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= fileSize) {
      return { ok: false };
    }
    end = Math.min(end, fileSize - 1);
  }

  return { ok: true, start, end };
}

export function streamLocalUploadResponse(
  request: Request,
  storageKey: string,
  corsHeaders: Record<string, string> = {},
  securityHeaders: Record<string, string> = {}
): Response {
  const safeKey = normalizeStorageKey(storageKey);
  const contentType = safeKey ? getSafeServeMimeType(safeKey) : null;
  const baseHeaders: Record<string, string> = {
    ...corsHeaders,
    ...securityHeaders,
    'X-Content-Type-Options': securityHeaders['X-Content-Type-Options'] || 'nosniff',
    'Cache-Control': 'private, no-store',
  };

  if (!safeKey || !contentType) {
    return Response.json(
      { success: false, error: 'Unsupported or invalid media key' },
      { status: 403, headers: baseHeaders }
    );
  }

  const filePath = resolveUploadReadPath(safeKey);
  if (!filePath) {
    return Response.json(
      { success: false, error: 'Media file not found or has been deleted' },
      { status: 404, headers: baseHeaders }
    );
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const rangeHeader = request.headers.get('range');

  if (rangeHeader) {
    const parsed = parseSingleByteRange(rangeHeader, fileSize);
    if (!parsed.ok) {
      return new Response(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes */${fileSize}`,
        },
      });
    }

    const { start, end } = parsed;
    const chunkLength = end - start + 1;
    const nodeStream = fs.createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new Response(webStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Content-Length': String(chunkLength),
      },
    });
  }

  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;

  return new Response(webStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(fileSize),
    },
  });
}

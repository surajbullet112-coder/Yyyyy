import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { ensureStorageDirectories } from './src/server/storage/storageProvider';
import { closePool, isPostgresConfigured } from './src/db/index';
import { handleLegacy } from './src/server/legacy/handler';

const PORT = Number(process.env['PORT'] || 3000);
const HOST = process.env['HOST']?.trim() || '0.0.0.0';

function toWebHeaders(rawHeaders: Record<string, string | string[] | undefined>): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

function buildRequestUrl(req: express.Request): string {
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0]?.trim().toLowerCase();
  const proto = rawProto === 'https' ? 'https' : 'http';
  const rawHost = String(req.headers.host || `127.0.0.1:${PORT}`).split(',')[0]?.trim() || `127.0.0.1:${PORT}`;
  const safeHost = /^[a-zA-Z0-9._-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `127.0.0.1:${PORT}`;
  return `${proto}://${safeHost}${req.originalUrl || req.url}`;
}

async function forwardToLegacyHandler(req: express.Request, res: express.Response): Promise<void> {
  const method = req.method.toUpperCase();
  const targetUrl = buildRequestUrl(req);
  const headers = toWebHeaders(req.headers);

  const hasBody =
    !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
    (req.headers['content-length'] !== '0' || Boolean(req.headers['transfer-encoding']));

  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers,
  };

  if (hasBody) {
    init.body = Readable.toWeb(req) as unknown as BodyInit;
    init.duplex = 'half';
  }

  const webReq = new Request(targetUrl, init);
  const webRes = await handleLegacy(webReq);

  res.status(webRes.status);

  const setCookies = typeof (webRes.headers as any).getSetCookie === 'function'
    ? ((webRes.headers as any).getSetCookie() as string[])
    : [];

  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });

  if (setCookies.length > 0) {
    res.setHeader('Set-Cookie', setCookies);
  } else {
    const singleCookie = webRes.headers.get('set-cookie');
    if (singleCookie) {
      res.setHeader('Set-Cookie', singleCookie);
    }
  }

  if (method === 'HEAD' || !webRes.body) {
    res.end();
    return;
  }

  const nodeStream = Readable.fromWeb(webRes.body as any);
  nodeStream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).end();
    } else {
      res.destroy();
    }
  });
  res.on('close', () => {
    nodeStream.destroy();
  });
  nodeStream.pipe(res);
}

async function startServer() {
  const storageInfo = ensureStorageDirectories();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Route API, media uploads, and explicit JSON discovery requests on "/" through the MastiBase backend
  app.use(async (req, res, next) => {
    const isLegacyBackendRoute =
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/uploads/') ||
      (req.path === '/' &&
        Boolean(
          req.headers['x-api-key'] ||
          req.headers.accept?.includes('application/json') ||
          req.query['format'] === 'json'
        ));

    if (!isLegacyBackendRoute) {
      return next();
    }

    try {
      await forwardToLegacyHandler(req, res);
    } catch (err: any) {
      console.error('[MastiBase] Request bridge error:', err?.message || err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: 'index.html' }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Frontend build not found. Run npm run build first.');
      }
    });
  }

  const server = app.listen(PORT, HOST, () => {
    const dbMode = isPostgresConfigured() ? 'PostgreSQL' : 'Local JSON Fallback';
    console.log(`[MastiBase] Self-hosted server listening on http://${HOST}:${PORT} (${dbMode}, storage: ${storageInfo.storageRoot})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[MastiBase] Fatal server startup error:', err);
  process.exit(1);
});

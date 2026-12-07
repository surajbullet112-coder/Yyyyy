import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _mastiPostgresPool: Pool | undefined;
}

export type MastiPgDatabase = NodePgDatabase<typeof schema>;

function envValue(...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = process.env[key];
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

export function isPostgresConfigured(): boolean {
  if (process.env['VITEST'] === 'true' || process.env['NODE_ENV'] === 'test') {
    return false;
  }
  if (envValue('DATABASE_URL')) return true;
  const host = envValue('PGHOST', 'SQL_HOST');
  const database = envValue('PGDATABASE', 'SQL_DB_NAME');
  const user = envValue('PGUSER', 'SQL_USER');
  return Boolean(host && database && user);
}

export function buildPoolConfig(): PoolConfig | null {
  const databaseUrl = envValue('DATABASE_URL');
  const useSsl = envValue('PGSSL', 'SQL_SSL') === 'true';

  if (databaseUrl) {
    return {
      connectionString: databaseUrl,
      max: Number(envValue('PGPOOL_MAX') || 15),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }

  const host = envValue('PGHOST', 'SQL_HOST');
  const user = envValue('PGUSER', 'SQL_USER');
  const password = envValue('PGPASSWORD', 'SQL_PASSWORD');
  const database = envValue('PGDATABASE', 'SQL_DB_NAME');
  const port = Number(envValue('PGPORT', 'SQL_PORT') || 5432);

  if (!host || !user || !database) {
    return null;
  }

  return {
    host,
    port,
    user,
    password: password ?? '',
    database,
    max: Number(envValue('PGPOOL_MAX') || 15),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export function getPool(): Pool | null {
  if (!isPostgresConfigured()) {
    return null;
  }
  if (!globalThis._mastiPostgresPool) {
    const config = buildPoolConfig();
    if (!config) return null;

    const pool = new Pool(config);
    pool.on('error', (err) => {
      console.error('[MastiBase PG Pool] Unexpected idle client error:', err.message);
    });
    globalThis._mastiPostgresPool = pool;
  }
  return globalThis._mastiPostgresPool;
}

export function getPgDb(): MastiPgDatabase | null {
  const pool = getPool();
  if (!pool) return null;
  return drizzle(pool, { schema });
}

export async function withPgTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL is not configured.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw new Error('Database transaction failed.', { cause: err });
  } finally {
    client.release();
  }
}

export async function checkDatabaseHealth(): Promise<{
  mode: 'postgresql' | 'local-json-fallback';
  connected: boolean;
  latencyMs?: number;
  error?: string;
}> {
  const pool = getPool();
  if (!pool) {
    return {
      mode: 'local-json-fallback',
      connected: true,
    };
  }
  const started = Date.now();
  try {
    await pool.query('SELECT 1');
    return {
      mode: 'postgresql',
      connected: true,
      latencyMs: Date.now() - started,
    };
  } catch (err: any) {
    return {
      mode: 'postgresql',
      connected: false,
      latencyMs: Date.now() - started,
      error: err?.message || 'PostgreSQL connection failed',
    };
  }
}

export async function closePool(): Promise<void> {
  if (globalThis._mastiPostgresPool) {
    const pool = globalThis._mastiPostgresPool;
    globalThis._mastiPostgresPool = undefined;
    await pool.end().catch(() => {});
  }
}

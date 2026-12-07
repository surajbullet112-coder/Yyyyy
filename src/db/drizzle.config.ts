import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env['DATABASE_URL']?.trim();
const host = process.env['PGHOST']?.trim() || process.env['SQL_HOST']?.trim() || 'localhost';
const port = Number(process.env['PGPORT']?.trim() || process.env['SQL_PORT']?.trim() || 5432);
const user = process.env['PGUSER']?.trim() || process.env['SQL_ADMIN_USER']?.trim() || process.env['SQL_USER']?.trim() || 'postgres';
const password = process.env['PGPASSWORD']?.trim() || process.env['SQL_ADMIN_PASSWORD']?.trim() || process.env['SQL_PASSWORD']?.trim() || '';
const database = process.env['PGDATABASE']?.trim() || process.env['SQL_DB_NAME']?.trim() || 'mastibase';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle/migrations',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? { url: databaseUrl }
    : {
        host,
        port,
        user,
        password,
        database,
        ssl: process.env['PGSSL'] === 'true',
      },
  verbose: true,
});

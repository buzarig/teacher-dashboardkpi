// Global setup of the `integration` Vitest project: builds a fresh schema in the test
// database with the same migrator the build uses.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Anything that can run a plain SQL statement: a pg Pool, Client or PoolClient. */
export type Queryable = { query: (text: string) => Promise<pg.QueryResult> };

export function getTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Integration tests need a disposable Postgres database, e.g. ' +
        'docker run -d -p 54329:5432 -e POSTGRES_PASSWORD=test postgres:17 and ' +
        'TEST_DATABASE_URL=postgres://postgres:test@localhost:54329/postgres',
    );
  }
  return url;
}

/** Runs scripts/migrate.mjs against the test database. */
export function runMigrate(): void {
  execFileSync(process.execPath, ['scripts/migrate.mjs'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL_UNPOOLED: getTestDatabaseUrl() },
    stdio: 'pipe',
  });
}

/** Empties every app table. The migrations journal lives in the `drizzle` schema and is kept. */
export async function truncateAll(client: Queryable): Promise<void> {
  const { rows } = await client.query(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  );
  if (rows.length === 0) return;
  const tables = rows.map((row: { tablename: string }) => `"public"."${row.tablename}"`).join(', ');
  await client.query(`truncate table ${tables} restart identity cascade`);
}

export async function setup(): Promise<void> {
  const client = new pg.Client({ connectionString: getTestDatabaseUrl() });
  await client.connect();
  try {
    await client.query('drop schema if exists drizzle cascade');
    await client.query('drop schema if exists public cascade');
    await client.query('create schema public');
    await client.query('create schema drizzle');
  } finally {
    await client.end();
  }
  runMigrate();
}

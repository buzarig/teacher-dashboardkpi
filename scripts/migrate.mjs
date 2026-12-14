// Applies the SQL migrations in ./drizzle before `next build` (npm run build).
// Plain JavaScript so the build needs no extra tooling.
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

// Session advisory lock key ('td' + 0) so two concurrent builds cannot migrate at once.
// Different from the identity lock used by the app.
const MIGRATION_LOCK = 0x7464_0000;

// Migrations use the direct connection; the pooled one runs PgBouncer in transaction mode.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

if (!url) {
  if (process.env.VERCEL === '1') {
    console.error('Підключіть базу Neon у Vercel → Storage');
    process.exit(1);
  }
  console.warn('migrate: DATABASE_URL_UNPOOLED and DATABASE_URL are not set; skipping migrations.');
  process.exit(0);
}

const client = new pg.Client({ connectionString: url });

try {
  await client.connect();
  await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
  try {
    await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
    await client.query('insert into sync_state (id) values (1) on conflict (id) do nothing');
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]);
  }
  console.log('migrate: database schema is up to date.');
} catch (error) {
  console.error('migrate: failed.', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}

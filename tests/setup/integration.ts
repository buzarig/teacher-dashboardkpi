// Per-file setup of the `integration` Vitest project. It runs before each test file is
// imported, so the app's DB client connects to the test database.
import { afterAll, beforeEach } from 'vitest';
import { getTestDatabaseUrl, truncateAll } from './db';

process.env.DATABASE_URL = getTestDatabaseUrl();

// Imported only after DATABASE_URL is set: the pool reads it when the module loads.
const { pool } = await import('@/lib/db/client');

beforeEach(async () => {
  await truncateAll(pool);
  await pool.query('insert into sync_state (id) values (1) on conflict (id) do nothing');
});

afterAll(async () => {
  await pool.end();
});

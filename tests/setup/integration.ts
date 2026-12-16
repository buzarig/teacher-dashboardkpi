import { afterAll, beforeEach } from 'vitest';
import { getTestDatabaseUrl, truncateAll } from './db';

process.env.DATABASE_URL = getTestDatabaseUrl();

const { pool } = await import('@/lib/db/client');

beforeEach(async () => {
  await truncateAll(pool);
  await pool.query('insert into sync_state (id) values (1) on conflict (id) do nothing');
});

afterAll(async () => {
  await pool.end();
});

import { sql } from 'drizzle-orm';
import { attachDatabasePool } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 5_000,
});
attachDatabasePool(pool);

export { pool };
export const db = drizzle({ client: pool, schema });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const IDENTITY_LOCK = 0x7464_0001;

export async function withIdentityLock<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // Блокування діє до кінця транзакції
    await tx.execute(sql`select pg_advisory_xact_lock(${IDENTITY_LOCK})`);
    return fn(tx);
  });
}

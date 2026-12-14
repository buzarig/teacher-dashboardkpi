import { sql } from 'drizzle-orm';
import { db, type Tx } from './client';

/** Advisory lock key that serializes every identity-changing operation ('td' + 1). */
export const IDENTITY_LOCK = 0x7464_0001;

/**
 * Runs `fn` in a transaction that holds the identity lock until it commits or rolls back.
 * The lock is transaction-scoped on purpose: session-level locks do not work through a
 * transaction-mode connection pooler and must not be used here.
 */
export async function withIdentityLock<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${IDENTITY_LOCK})`);
    return fn(tx);
  });
}

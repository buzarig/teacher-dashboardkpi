import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { sessions } from '@/lib/db/schema';
import { signToken, verifyCookieValue } from './cookie';

export type Session = typeof sessions.$inferSelect;

const tokenHash = (token: Buffer): string =>
  createHash('sha256').update(token).digest('base64url');

/** Stores a new 30-day session and returns the signed cookie value. */
export async function createSession(): Promise<string> {
  const token = randomBytes(32);
  await db.insert(sessions).values({
    tokenHash: tokenHash(token),
    // 30 days of 24 h, independent of the DB session's time zone (matches the cookie Max-Age).
    expiresAt: sql`now() + interval '720 hours'`,
  });
  return signToken(token);
}

/** Checks the signature, then the stored row, then its expiry. */
export async function findValidSession(
  cookieValue: string | null | undefined,
): Promise<Session | null> {
  const token = verifyCookieValue(cookieValue);
  if (!token) return null;
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, tokenHash(token)), gt(sessions.expiresAt, sql`now()`)))
    .limit(1);
  return row ?? null;
}

/** Deletes the stored session, so a copied cookie stops working. */
export async function deleteSession(cookieValue: string | null | undefined): Promise<void> {
  const token = verifyCookieValue(cookieValue);
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash(token)));
}

export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(sessions).where(lte(sessions.expiresAt, sql`now()`));
}

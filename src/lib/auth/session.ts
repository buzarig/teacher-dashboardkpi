import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { sessions } from '@/lib/db/schema';
import { signToken, verifyCookieValue } from './cookie';

export type Session = typeof sessions.$inferSelect;

const tokenHash = (token: Buffer): string =>
  createHash('sha256').update(token).digest('base64url');

export async function createSession(): Promise<string> {
  const token = randomBytes(32);
  // У базі зберігаємо лише хеш токена
  await db.insert(sessions).values({
    tokenHash: tokenHash(token),
    expiresAt: sql`now() + interval '720 hours'`,
  });
  return signToken(token);
}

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

export async function deleteSession(cookieValue: string | null | undefined): Promise<void> {
  const token = verifyCookieValue(cookieValue);
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash(token)));
}

export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(sessions).where(lte(sessions.expiresAt, sql`now()`));
}

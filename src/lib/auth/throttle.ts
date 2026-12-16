import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { loginAttempts } from '@/lib/db/schema';
import { sessionKey } from './cookie';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export type LoginBlock = { blocked: true; minutes: number } | { blocked: false; fails: number };
export type FailedLoginResult = { blocked: true; minutes: number } | { blocked: false };

const windowStart = sql`now() - make_interval(mins => ${LOCKOUT_MINUTES})`;

export function clientIp(headers: Pick<Headers, 'get'>): string {
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return 'unknown';
}

export function ipHash(ip: string): string {
  return createHmac('sha256', sessionKey()).update(`ip:${ip}`, 'utf8').digest('base64url');
}

export async function checkLoginBlock(hash: string): Promise<LoginBlock> {
  const [row] = await db
    .select({
      fails: sql<number>`count(*)::int`,
      minutes: sql<number | null>`ceil(extract(epoch from (max(${loginAttempts.attemptedAt}) + make_interval(mins => ${LOCKOUT_MINUTES}) - now())) / 60)::int`,
    })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ipHash, hash), gt(loginAttempts.attemptedAt, windowStart)));

  const fails = row?.fails ?? 0;
  if (fails >= MAX_FAILED_LOGINS) {
    return { blocked: true, minutes: row.minutes ?? LOCKOUT_MINUTES };
  }
  return { blocked: false, fails };
}

export async function recordFailedLogin(
  hash: string,
  failsBefore: number,
): Promise<FailedLoginResult> {
  await db.insert(loginAttempts).values({ ipHash: hash });
  if (failsBefore + 1 >= MAX_FAILED_LOGINS) {
    return { blocked: true, minutes: LOCKOUT_MINUTES };
  }
  return { blocked: false };
}

export async function clearFailedLogins(hash: string): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.ipHash, hash));
}

export async function purgeOldLoginAttempts(): Promise<void> {
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.attemptedAt, sql`now() - interval '24 hours'`));
}

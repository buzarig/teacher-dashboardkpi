import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { loginAttempts } from '@/lib/db/schema';
import { sessionKey } from './cookie';

// Per-IP lockout of the login: 5 failures within a sliding 15-minute window block the IP
// until 15 minutes after the failure that reached the limit. Only an HMAC of the IP is stored.

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export type LoginBlock = { blocked: true; minutes: number } | { blocked: false; fails: number };
export type FailedLoginResult = { blocked: true; minutes: number } | { blocked: false };

const windowStart = sql`now() - make_interval(mins => ${LOCKOUT_MINUTES})`;

/** `x-real-ip`, else the first entry of `x-forwarded-for`, else `'unknown'`. */
export function clientIp(headers: Pick<Headers, 'get'>): string {
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return 'unknown';
}

/** `base64url(HMAC-SHA256(sessionKey(), 'ip:' + ip))` */
export function ipHash(ip: string): string {
  return createHmac('sha256', sessionKey()).update(`ip:${ip}`, 'utf8').digest('base64url');
}

/** Counts the failures of the last 15 minutes. Called before the password is checked. */
export async function checkLoginBlock(hash: string): Promise<LoginBlock> {
  const [row] = await db
    .select({
      fails: sql<number>`count(*)::int`,
      // Whole minutes until max(attempted_at) + 15 min; null when there are no rows.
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

/** Records one failure. `failsBefore` is the count `checkLoginBlock` returned. */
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

/** Deletes failures older than 24 hours. */
export async function purgeOldLoginAttempts(): Promise<void> {
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.attemptedAt, sql`now() - interval '24 hours'`));
}

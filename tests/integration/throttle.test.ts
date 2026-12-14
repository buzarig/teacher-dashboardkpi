import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  checkLoginBlock,
  clearFailedLogins,
  clientIp,
  ipHash,
  purgeOldLoginAttempts,
  recordFailedLogin,
} from '@/lib/auth/throttle';
import { db } from '@/lib/db/client';
import { loginAttempts } from '@/lib/db/schema';

const MINUTE_MS = 60_000;
const IP = '203.0.113.7';
const OTHER_IP = '198.51.100.23';

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', 's'.repeat(40));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Inserts failures for `hash` at the given ages (in minutes before now). */
async function insertFailures(hash: string, minutesAgo: number[]): Promise<void> {
  await db
    .insert(loginAttempts)
    .values(minutesAgo.map((m) => ({ ipHash: hash, attemptedAt: new Date(Date.now() - m * MINUTE_MS) })));
}

/** Runs the login-side sequence for one wrong password: check first, then record. */
async function failOnce(hash: string) {
  const block = await checkLoginBlock(hash);
  if (block.blocked) return block;
  return recordFailedLogin(hash, block.fails);
}

async function countRows(): Promise<number> {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(loginAttempts);
  return count;
}

describe('clientIp and ipHash', () => {
  it('prefers x-real-ip, then the first x-forwarded-for entry, then unknown', () => {
    expect(clientIp(new Headers({ 'x-real-ip': IP, 'x-forwarded-for': OTHER_IP }))).toBe(IP);
    expect(clientIp(new Headers({ 'x-forwarded-for': `${OTHER_IP}, 10.0.0.1` }))).toBe(OTHER_IP);
    expect(clientIp(new Headers())).toBe('unknown');
  });

  it('is stable for one IP and differs between IPs and session keys', () => {
    const hash = ipHash(IP);
    expect(ipHash(IP)).toBe(hash);
    expect(ipHash(OTHER_IP)).not.toBe(hash);
    vi.stubEnv('ADMIN_PASSWORD', 'changed-password');
    expect(ipHash(IP)).not.toBe(hash);
  });
});

describe('login throttling', () => {
  it('blocks for 15 minutes on the 5th failure', async () => {
    const hash = ipHash(IP);
    expect(MAX_FAILED_LOGINS).toBe(5);
    expect(LOCKOUT_MINUTES).toBe(15);

    for (let i = 1; i < MAX_FAILED_LOGINS; i++) {
      expect(await failOnce(hash)).toEqual({ blocked: false });
    }
    expect(await checkLoginBlock(hash)).toEqual({ blocked: false, fails: 4 });
    expect(await failOnce(hash)).toEqual({ blocked: true, minutes: 15 });
    expect(await countRows()).toBe(5);
  });

  it('reports the remaining minutes while blocked and records nothing more', async () => {
    const hash = ipHash(IP);
    // The newest failure is 4.5 minutes old, so the block ends in 10.5 minutes → 11.
    await insertFailures(hash, [12, 10, 8, 6, 4.5]);

    expect(await checkLoginBlock(hash)).toEqual({ blocked: true, minutes: 11 });
    // The check comes before the password, so the correct password is refused too.
    expect(await failOnce(hash)).toEqual({ blocked: true, minutes: 11 });
    expect(await countRows()).toBe(5);
  });

  it('uses a sliding window: failures older than 15 minutes do not count', async () => {
    const hash = ipHash(IP);
    await insertFailures(hash, [40, 20, 16, 15.5, 14, 3]);

    expect(await checkLoginBlock(hash)).toEqual({ blocked: false, fails: 2 });
  });

  it('ends the block 15 minutes after the newest failure', async () => {
    const hash = ipHash(IP);
    await insertFailures(hash, [14.9, 14.8, 14.7, 14.6, 14.5]);
    expect(await checkLoginBlock(hash)).toEqual({ blocked: true, minutes: 1 });

    await db.delete(loginAttempts);
    await insertFailures(hash, [15.5, 14.8, 14.7, 14.6, 14.5]);
    expect(await checkLoginBlock(hash)).toEqual({ blocked: false, fails: 4 });
  });

  it('counts each IP hash independently', async () => {
    const hash = ipHash(IP);
    const other = ipHash(OTHER_IP);
    await insertFailures(hash, [5, 4, 3, 2, 1]);
    await insertFailures(other, [2]);

    expect((await checkLoginBlock(hash)).blocked).toBe(true);
    expect(await checkLoginBlock(other)).toEqual({ blocked: false, fails: 1 });

    await clearFailedLogins(hash);
    expect(await checkLoginBlock(hash)).toEqual({ blocked: false, fails: 0 });
    expect(await checkLoginBlock(other)).toEqual({ blocked: false, fails: 1 });
  });

  it('purges only rows older than 24 hours', async () => {
    const hash = ipHash(IP);
    await insertFailures(hash, [1, 60, 23 * 60]);
    await insertFailures(ipHash(OTHER_IP), [24 * 60 + 1, 3 * 24 * 60]);

    await purgeOldLoginAttempts();

    const rows = await db.select().from(loginAttempts);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.ipHash === hash)).toBe(true);
  });

  it('never stores the raw IP', async () => {
    const hash = ipHash(IP);
    await failOnce(hash);
    await failOnce(ipHash(OTHER_IP));

    const rows = await db.select().from(loginAttempts);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.ipHash).not.toContain(IP);
      expect(row.ipHash).not.toContain(OTHER_IP);
    }
    expect(rows.map((r) => r.ipHash)).toContain(hash);
  });
});

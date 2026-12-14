import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signToken } from '@/lib/auth/cookie';
import {
  createSession,
  deleteSession,
  findValidSession,
  purgeExpiredSessions,
} from '@/lib/auth/session';
import { db } from '@/lib/db/client';
import { sessions } from '@/lib/db/schema';

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', 's'.repeat(40));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Inserts a session row directly with the given expiry and returns its signed cookie value. */
async function insertSessionRow(expiresAt: Date): Promise<string> {
  const token = randomBytes(32);
  await db.insert(sessions).values({
    tokenHash: createHash('sha256').update(token).digest('base64url'),
    expiresAt,
  });
  return signToken(token);
}

describe('sessions', () => {
  it('finds a created session that expires in 30 days', async () => {
    const value = await createSession();
    const session = await findValidSession(value);
    expect(session).not.toBeNull();

    const lifetime = session!.expiresAt.getTime() - session!.createdAt.getTime();
    expect(lifetime).toBe(30 * DAY_MS);
  });

  it('stores only a hash of the token', async () => {
    const value = await createSession();
    const tokenPart = value.split('.')[0];
    const rows = await db.select().from(sessions);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(tokenPart);
    expect(rows[0].tokenHash).toBe(
      createHash('sha256').update(Buffer.from(tokenPart, 'base64url')).digest('base64url'),
    );
  });

  it('does not find an expired session', async () => {
    const value = await insertSessionRow(new Date(Date.now() - 60_000));
    expect(await findValidSession(value)).toBeNull();
  });

  it('does not find a session whose cookie signature is invalid', async () => {
    const value = await createSession();
    vi.stubEnv('ADMIN_PASSWORD', 'changed-password');
    expect(await findValidSession(value)).toBeNull();
    expect(await findValidSession(undefined)).toBeNull();
  });

  it('does not find a session after deleteSession', async () => {
    const value = await createSession();
    await deleteSession(value);
    expect(await findValidSession(value)).toBeNull();
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(sessions);
    expect(count).toBe(0);
  });

  it('purges only expired sessions', async () => {
    const valid = await createSession();
    const stillValid = await insertSessionRow(new Date(Date.now() + DAY_MS));
    await insertSessionRow(new Date(Date.now() - 60_000));
    await insertSessionRow(new Date(Date.now() - 40 * DAY_MS));

    await purgeExpiredSessions();

    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(sessions);
    expect(count).toBe(2);
    expect(await findValidSession(valid)).not.toBeNull();
    expect(await findValidSession(stillValid)).not.toBeNull();
  });
});

import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE_NAME, signToken } from '@/lib/auth/cookie';
import { getSession, requireSession, requireSessionOr401 } from '@/lib/auth/dal';
import { createSession } from '@/lib/auth/session';
import { db } from '@/lib/db/client';
import { sessions } from '@/lib/db/schema';

const cookieJar = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && cookieJar.value !== undefined
        ? { name, value: cookieJar.value }
        : undefined,
  }),
}));

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', 's'.repeat(40));
  cookieJar.value = undefined;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function insertExpiredSession(): Promise<string> {
  const token = randomBytes(32);
  await db.insert(sessions).values({
    tokenHash: createHash('sha256').update(token).digest('base64url'),
    expiresAt: new Date(Date.now() - 60_000),
  });
  return signToken(token);
}

describe('data-access layer', () => {
  it('returns a valid session', async () => {
    cookieJar.value = await createSession();
    const session = await getSession();
    expect(session).not.toBeNull();
    expect(await requireSession()).toEqual(session);
    expect(await requireSessionOr401()).toEqual(session);
  });

  it('returns null for an expired session', async () => {
    cookieJar.value = await insertExpiredSession();
    expect(await getSession()).toBeNull();
  });

  it('returns null without a cookie', async () => {
    expect(await getSession()).toBeNull();
  });

  it('requireSessionOr401 answers 401 with no data', async () => {
    cookieJar.value = await insertExpiredSession();
    const result = await requireSessionOr401();
    expect(result).toBeInstanceOf(Response);
    const res = result as Response;
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('requireSession redirects to /login', async () => {
    await expect(requireSession()).rejects.toMatchObject({
      digest: expect.stringContaining('/login'),
    });
  });
});

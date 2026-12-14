'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SESSION_COOKIE_NAME, sessionCookieOptions } from '@/lib/auth/cookie';
import { isPasswordConfigured, verifyPassword } from '@/lib/auth/password';
import { createSession, deleteSession, purgeExpiredSessions } from '@/lib/auth/session';
import {
  checkLoginBlock,
  clearFailedLogins,
  clientIp,
  ipHash,
  purgeOldLoginAttempts,
  recordFailedLogin,
} from '@/lib/auth/throttle';
import { log } from '@/lib/log';

export type LoginErrorCode = 'wrongPassword' | 'blocked' | 'notConfigured' | 'generic';
export type LoginState = { ok: false; code: LoginErrorCode; minutes?: number } | null;

const passwordSchema = z.string().catch('');

/**
 * Login flow (design 9.2). The lockout is checked before the password, so the correct
 * password is refused too while the IP is blocked. On success it redirects to the Student list.
 */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  try {
    const hash = ipHash(clientIp(await headers()));

    if (!isPasswordConfigured()) return { ok: false, code: 'notConfigured' };

    const block = await checkLoginBlock(hash);
    if (block.blocked) return { ok: false, code: 'blocked', minutes: block.minutes };

    const password = passwordSchema.parse(formData.get('password'));
    if (!verifyPassword(password)) {
      const failed = await recordFailedLogin(hash, block.fails);
      if (failed.blocked) return { ok: false, code: 'blocked', minutes: failed.minutes };
      return { ok: false, code: 'wrongPassword' };
    }

    await clearFailedLogins(hash);
    await purgeOldLoginAttempts();
    await purgeExpiredSessions();
    const cookieValue = await createSession();
    (await cookies()).set(SESSION_COOKIE_NAME, cookieValue, sessionCookieOptions());
  } catch {
    log('login.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
  // Outside the try block: redirect() works by throwing.
  redirect('/students');
}

/** Deletes the stored session and the cookie, then goes to the login page (Requirement 1.9). */
export async function logout(): Promise<void> {
  const cookieStore = await cookies();
  await deleteSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  // The same attributes as when it was set, so the browser accepts the deletion of a __Host- cookie.
  const { httpOnly, secure, sameSite, path } = sessionCookieOptions();
  cookieStore.delete({ name: SESSION_COOKIE_NAME, httpOnly, secure, sameSite, path });
  redirect('/login');
}

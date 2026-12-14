import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE_NAME } from './cookie';
import { findValidSession, type Session } from './session';

// Authoritative session check (signature, stored row, expiry). Every protected page,
// Server Action and Route Handler calls it; proxy.ts is only an optimistic first layer.

export const getSession = cache(async (): Promise<Session | null> => {
  const cookieStore = await cookies();
  return findValidSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
});

/** For pages and Server Actions: redirects to the login page when there is no valid session. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session;
}

/** For Route Handlers: a 401 response with no data when there is no valid session. */
export async function requireSessionOr401(): Promise<Session | Response> {
  const session = await getSession();
  if (!session) return Response.json({ error: 'unauthorized' }, { status: 401 });
  return session;
}

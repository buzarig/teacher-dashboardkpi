import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE_NAME } from './cookie';
import { findValidSession, type Session } from './session';

export const getSession = cache(async (): Promise<Session | null> => {
  const cookieStore = await cookies();
  return findValidSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
});

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session;
}

export async function requireSessionOr401(): Promise<Session | Response> {
  const session = await getSession();
  if (!session) return Response.json({ error: 'unauthorized' }, { status: 401 });
  return session;
}

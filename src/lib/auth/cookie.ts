import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getAdminPassword, getSyncSecret } from '@/lib/env';

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === 'production' ? '__Host-td_session' : 'td_session';

export const SESSION_MAX_AGE_SECONDS = 2_592_000;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

// Зміна пароля скасовує попередні сеанси
export function sessionKey(): Buffer {
  return createHmac('sha256', getAdminPassword())
    .update(`td-session-v1|${getSyncSecret()}`, 'utf8')
    .digest();
}

function mac(token: Buffer): Buffer {
  return createHmac('sha256', sessionKey()).update(token).digest();
}

export function signToken(token: Buffer): string {
  return `${token.toString('base64url')}.${mac(token).toString('base64url')}`;
}

export function verifyCookieValue(value: string | null | undefined): Buffer | null {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  const [tokenPart, macPart] = parts;
  if (!BASE64URL.test(tokenPart) || !BASE64URL.test(macPart)) return null;

  const token = Buffer.from(tokenPart, 'base64url');
  const given = Buffer.from(macPart, 'base64url');
  const expected = mac(token);
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? token : null;
}

export type SessionCookieOptions = {
  httpOnly: true;
  secure: true;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
};

export function sessionCookieOptions(): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

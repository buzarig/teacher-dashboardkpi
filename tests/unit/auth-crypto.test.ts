import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionCookieOptions, signToken, verifyCookieValue } from '@/lib/auth/cookie';
import { isPasswordConfigured, verifyPassword } from '@/lib/auth/password';

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'correct horse battery staple');
  vi.stubEnv('SYNC_SECRET', 's'.repeat(40));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Flips one character of a base64url string to a different valid character. */
function flip(part: string, index = 0): string {
  const c = part[index] === 'A' ? 'B' : 'A';
  return part.slice(0, index) + c + part.slice(index + 1);
}

describe('password', () => {
  it('accepts the configured password and rejects others', () => {
    expect(verifyPassword('correct horse battery staple')).toBe(true);
    expect(verifyPassword('correct horse battery stapl')).toBe(false);
    expect(verifyPassword('wrong')).toBe(false);
  });

  it('handles inputs of different lengths without throwing', () => {
    expect(verifyPassword('')).toBe(false);
    expect(verifyPassword('x')).toBe(false);
    expect(verifyPassword('x'.repeat(10_000))).toBe(false);
  });

  it('reads the password on every call, so only the current one verifies', () => {
    vi.stubEnv('ADMIN_PASSWORD', 'new-password');
    expect(verifyPassword('new-password')).toBe(true);
    expect(verifyPassword('correct horse battery staple')).toBe(false);
  });

  it('is not configured when the password is empty or unset', () => {
    expect(isPasswordConfigured()).toBe(true);

    vi.stubEnv('ADMIN_PASSWORD', '');
    expect(isPasswordConfigured()).toBe(false);
    expect(verifyPassword('')).toBe(false);

    vi.stubEnv('ADMIN_PASSWORD', undefined);
    expect(isPasswordConfigured()).toBe(false);
    expect(verifyPassword('')).toBe(false);
  });
});

describe('session cookie signature', () => {
  it('round-trips a signed token', () => {
    const token = randomBytes(32);
    const value = signToken(token);
    expect(value).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifyCookieValue(value)?.equals(token)).toBe(true);
  });

  it('rejects a tampered token or MAC', () => {
    const [tokenPart, macPart] = signToken(randomBytes(32)).split('.');
    expect(verifyCookieValue(`${flip(tokenPart)}.${macPart}`)).toBeNull();
    expect(verifyCookieValue(`${tokenPart}.${flip(macPart)}`)).toBeNull();
    expect(verifyCookieValue(`${tokenPart}.${macPart.slice(0, -2)}`)).toBeNull();
    expect(verifyCookieValue(`${tokenPart}.${macPart}.x`)).toBeNull();
    expect(verifyCookieValue(tokenPart)).toBeNull();
    expect(verifyCookieValue(`${tokenPart}.`)).toBeNull();
    expect(verifyCookieValue('')).toBeNull();
    expect(verifyCookieValue(undefined)).toBeNull();
  });

  it('invalidates existing signatures when ADMIN_PASSWORD changes', () => {
    const value = signToken(randomBytes(32));
    vi.stubEnv('ADMIN_PASSWORD', 'a different password');
    expect(verifyCookieValue(value)).toBeNull();
  });

  it('invalidates existing signatures when SYNC_SECRET changes', () => {
    const value = signToken(randomBytes(32));
    vi.stubEnv('SYNC_SECRET', 't'.repeat(40));
    expect(verifyCookieValue(value)).toBeNull();
  });
});

describe('sessionCookieOptions', () => {
  it('is HttpOnly, Secure, SameSite=Lax, Path=/ with a 30-day Max-Age', () => {
    expect(sessionCookieOptions()).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 2592000,
    });
  });
});

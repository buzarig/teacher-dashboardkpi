import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { getRedirectUrl, unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE_NAME, signToken } from '@/lib/auth/cookie';
import { config, proxy } from '@/proxy';

const ORIGIN = 'https://dashboard.test';

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', 's'.repeat(40));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function request(path: string, cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie !== undefined) headers.set('cookie', `${SESSION_COOKIE_NAME}=${cookie}`);
  return new NextRequest(new URL(path, ORIGIN), { headers });
}

/** Flips the first character of the MAC part to a different valid base64url character. */
function tamper(value: string): string {
  const [token, mac] = value.split('.');
  return `${token}.${mac[0] === 'A' ? 'B' : 'A'}${mac.slice(1)}`;
}

describe('proxy', () => {
  it('redirects a page request without a cookie to /login', () => {
    const res = proxy(request('/students'));
    expect(res.status).toBe(307);
    expect(getRedirectUrl(res as never)).toBe(`${ORIGIN}/login`);
  });

  it('answers an API request without a cookie with 401 and no data', async () => {
    const res = proxy(request('/api/export'));
    expect(res.status).toBe(401);
    expect(res.headers.get('location')).toBeNull();
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('lets a request with a validly signed cookie pass', () => {
    const res = proxy(request('/students', signToken(randomBytes(32))));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirects a request with a tampered cookie', () => {
    const res = proxy(request('/students', tamper(signToken(randomBytes(32)))));
    expect(res.status).toBe(307);
    expect(getRedirectUrl(res as never)).toBe(`${ORIGIN}/login`);
  });

  it('redirects when the cookie was signed with a different password', () => {
    const value = signToken(randomBytes(32));
    vi.stubEnv('ADMIN_PASSWORD', 'changed-password');
    const res = proxy(request('/students', value));
    expect(getRedirectUrl(res as never)).toBe(`${ORIGIN}/login`);
  });
});

describe('proxy matcher', () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it('excludes the login page, the Sync API and static assets', () => {
    expect(matches('/login')).toBe(false);
    expect(matches('/api/sync/forms')).toBe(false);
    expect(matches('/_next/static/x')).toBe(false);
  });

  it('covers pages and the export endpoint', () => {
    expect(matches('/')).toBe(true);
    expect(matches('/students')).toBe(true);
    expect(matches('/api/export')).toBe(true);
  });
});

describe('proxy imports', () => {
  it('never imports the DB client or the session store', () => {
    const source = readFileSync(new URL('../../src/proxy.ts', import.meta.url), 'utf8');
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) {
      expect(specifier).not.toMatch(/@\/lib\/db/);
      expect(specifier).not.toMatch(/session/);
    }
  });
});

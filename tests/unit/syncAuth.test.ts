import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isSyncAuthorized, readScriptVersion } from '@/lib/sync/syncAuth';

const SECRET = 'k'.repeat(43);

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function request(headers: Record<string, string> = {}): Request {
  return new Request('https://dashboard.test/api/sync/forms', { headers });
}

describe('isSyncAuthorized', () => {
  it('accepts the correct secret', () => {
    expect(isSyncAuthorized(request({ Authorization: `Bearer ${SECRET}` }))).toBe(true);
  });

  it('rejects a request without the header', () => {
    expect(isSyncAuthorized(request())).toBe(false);
  });

  it('rejects a wrong secret, including one of a different length', () => {
    expect(isSyncAuthorized(request({ Authorization: `Bearer ${'x'.repeat(43)}` }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: `Bearer ${SECRET.slice(1)}` }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: `Bearer ${SECRET}x` }))).toBe(false);
  });

  it('requires the Bearer prefix', () => {
    expect(isSyncAuthorized(request({ Authorization: SECRET }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: `Basic ${SECRET}` }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: `Bearer${SECRET}` }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: 'Bearer ' }))).toBe(false);
  });

  it('rejects every request when SYNC_SECRET is empty or unset', () => {
    vi.stubEnv('SYNC_SECRET', '');
    expect(isSyncAuthorized(request({ Authorization: 'Bearer ' }))).toBe(false);
    expect(isSyncAuthorized(request({ Authorization: `Bearer ${SECRET}` }))).toBe(false);
    vi.stubEnv('SYNC_SECRET', undefined);
    expect(isSyncAuthorized(request({ Authorization: 'Bearer undefined' }))).toBe(false);
    expect(isSyncAuthorized(request())).toBe(false);
  });

  it('reads the secret on every call', () => {
    const req = () => request({ Authorization: 'Bearer rotated-secret-value-0123456789abcdef' });
    expect(isSyncAuthorized(req())).toBe(false);
    vi.stubEnv('SYNC_SECRET', 'rotated-secret-value-0123456789abcdef');
    expect(isSyncAuthorized(req())).toBe(true);
  });
});

describe('readScriptVersion', () => {
  it('parses a non-negative integer', () => {
    expect(readScriptVersion(request({ 'X-Sync-Script-Version': '2' }))).toBe(2);
    expect(readScriptVersion(request({ 'X-Sync-Script-Version': ' 17 ' }))).toBe(17);
    expect(readScriptVersion(request({ 'X-Sync-Script-Version': '0' }))).toBe(0);
  });

  it('returns null when the header is missing or not an integer', () => {
    expect(readScriptVersion(request())).toBeNull();
    for (const value of ['', 'abc', '-1', '2.5', '1e3', '2a', '12345678901']) {
      expect(readScriptVersion(request({ 'X-Sync-Script-Version': value }))).toBeNull();
    }
  });
});

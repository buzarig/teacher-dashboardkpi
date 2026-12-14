import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminPassword, getDatabaseUrl, getSyncSecret, isSyncSecretStrong } from '@/lib/env';

const KEYS = ['DATABASE_URL', 'ADMIN_PASSWORD', 'SYNC_SECRET'] as const;

describe('env', () => {
  beforeEach(() => {
    for (const key of KEYS) {
      vi.stubEnv(key, undefined);
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads values at call time', () => {
    vi.stubEnv('ADMIN_PASSWORD', 'first');
    vi.stubEnv('SYNC_SECRET', 'secret-one');
    vi.stubEnv('DATABASE_URL', 'postgres://one');
    expect(getAdminPassword()).toBe('first');
    expect(getSyncSecret()).toBe('secret-one');
    expect(getDatabaseUrl()).toBe('postgres://one');

    vi.stubEnv('ADMIN_PASSWORD', 'second');
    vi.stubEnv('SYNC_SECRET', 'secret-two');
    vi.stubEnv('DATABASE_URL', 'postgres://two');
    expect(getAdminPassword()).toBe('second');
    expect(getSyncSecret()).toBe('secret-two');
    expect(getDatabaseUrl()).toBe('postgres://two');
  });

  it('returns an empty string for unset secrets', () => {
    expect(getAdminPassword()).toBe('');
    expect(getSyncSecret()).toBe('');
  });

  it('returns an empty string for empty secrets', () => {
    vi.stubEnv('ADMIN_PASSWORD', '');
    vi.stubEnv('SYNC_SECRET', '');
    expect(getAdminPassword()).toBe('');
    expect(getSyncSecret()).toBe('');
  });

  it('does not trim values', () => {
    vi.stubEnv('ADMIN_PASSWORD', '  pass  ');
    vi.stubEnv('SYNC_SECRET', ' secret ');
    expect(getAdminPassword()).toBe('  pass  ');
    expect(getSyncSecret()).toBe(' secret ');
  });

  it('throws when DATABASE_URL is unset', () => {
    expect(() => getDatabaseUrl()).toThrow('DATABASE_URL is not set');
  });

  it('throws when DATABASE_URL is empty', () => {
    vi.stubEnv('DATABASE_URL', '');
    expect(() => getDatabaseUrl()).toThrow('DATABASE_URL is not set');
  });

  it('treats a sync secret of 32 or more characters as strong', () => {
    vi.stubEnv('SYNC_SECRET', 'a'.repeat(31));
    expect(isSyncSecretStrong()).toBe(false);
    vi.stubEnv('SYNC_SECRET', 'a'.repeat(32));
    expect(isSyncSecretStrong()).toBe(true);
    vi.stubEnv('SYNC_SECRET', 'a'.repeat(43));
    expect(isSyncSecretStrong()).toBe(true);
  });

  it('treats an unset sync secret as not strong', () => {
    expect(isSyncSecretStrong()).toBe(false);
  });
});

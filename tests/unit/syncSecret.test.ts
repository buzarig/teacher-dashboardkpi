import { describe, expect, it } from 'vitest';
import { generateSyncSecret } from '@/lib/domain/syncSecret';

const BASE64URL = /^[A-Za-z0-9_-]+$/;

describe('generateSyncSecret', () => {
  it('returns 43 base64url characters from 32 injected random bytes', () => {
    let requested = 0;
    const secret = generateSyncSecret((array) => {
      requested = array.length;
      for (let i = 0; i < array.length; i++) array[i] = (i * 37 + 251) % 256;
      return array;
    });
    expect(requested).toBe(32);
    expect(secret).toHaveLength(43);
    expect(secret).toMatch(BASE64URL);
  });

  it('uses the URL-safe alphabet without padding', () => {
    const secret = generateSyncSecret((array) => array.fill(0xff));
    expect(secret).toBe('_'.repeat(42) + '8');
    expect(secret).not.toContain('=');
  });

  it('gives a different value on each call with the real random source', () => {
    const first = generateSyncSecret();
    const second = generateSyncSecret();
    expect(first).toHaveLength(43);
    expect(first).toMatch(BASE64URL);
    expect(second).not.toBe(first);
  });
});

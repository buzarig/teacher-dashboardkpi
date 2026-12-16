import { describe, expect, it } from 'vitest';
import { syncHealthState } from '@/lib/domain/syncHealth';

const NOW = new Date('2026-12-02T12:00:00Z');
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe('syncHealthState', () => {
  it('keeps a recent sync healthy when the server clock is slightly ahead', () => {
    const serverTime = new Date(NOW.getTime() + MINUTE);
    expect(syncHealthState(serverTime, NOW)).toEqual({ kind: 'ok' });
  });

  it('is never without a recorded Sync', () => {
    expect(syncHealthState(null, NOW)).toEqual({ kind: 'never' });
  });

  it.each([
    ['0 min', 0],
    ['59 min', 59 * MINUTE],
    ['exactly 2 h', 120 * MINUTE],
  ])('is ok after %s', (_label, ms) => {
    expect(syncHealthState(ago(ms), NOW)).toEqual({ kind: 'ok' });
  });

  it('is stale after 2 h + 1 s', () => {
    expect(syncHealthState(ago(120 * MINUTE + 1_000), NOW)).toEqual({ kind: 'stale' });
  });
});

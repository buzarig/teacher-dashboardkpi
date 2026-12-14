import { describe, expect, it } from 'vitest';
import { formatDateTime, formatNumber, formatRelativeSince, kyivDateStamp } from '@/lib/format';
import { plural } from '@/lib/plural';

const MINUTE_FORMS = ['хвилину', 'хвилини', 'хвилин'] as const;

// ICU may use regular, non-breaking or narrow non-breaking spaces.
const normalizeSpaces = (s: string): string => s.replace(/\s/g, ' ');

describe('plural', () => {
  it.each([
    [1, 'хвилину'],
    [2, 'хвилини'],
    [5, 'хвилин'],
    [11, 'хвилин'],
    [21, 'хвилину'],
    [22, 'хвилини'],
    [25, 'хвилин'],
  ])('%i → %s', (n, expected) => {
    expect(plural(n, MINUTE_FORMS)).toBe(expected);
  });
});

describe('formatDateTime', () => {
  it('formats in uk-UA in the Europe/Kyiv time zone', () => {
    expect(normalizeSpaces(formatDateTime(new Date('2026-12-02T12:05:00Z')))).toBe(
      '2 груд. 2026 р., 14:05',
    );
  });

  it('switches to summer time on the last Sunday of March', () => {
    // 2026-03-29 03:00 local (UTC+2) jumps to 04:00 (UTC+3).
    expect(normalizeSpaces(formatDateTime(new Date('2026-03-29T00:59:00Z')))).toBe(
      '29 бер. 2026 р., 02:59',
    );
    expect(normalizeSpaces(formatDateTime(new Date('2026-03-29T01:00:00Z')))).toBe(
      '29 бер. 2026 р., 04:00',
    );
  });

  it('switches back to winter time on the last Sunday of October', () => {
    // 2026-10-25 04:00 local (UTC+3) falls back to 03:00 (UTC+2).
    expect(normalizeSpaces(formatDateTime(new Date('2026-10-25T00:59:00Z')))).toBe(
      '25 жовт. 2026 р., 03:59',
    );
    expect(normalizeSpaces(formatDateTime(new Date('2026-10-25T01:00:00Z')))).toBe(
      '25 жовт. 2026 р., 03:00',
    );
  });
});

describe('formatNumber', () => {
  it('uses uk-UA grouping and decimal separator', () => {
    expect(normalizeSpaces(formatNumber(1234567.5))).toBe('1 234 567,5');
  });
});

describe('formatRelativeSince', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  const ago = (ms: number): Date => new Date(now.getTime() - ms);
  const s = 1_000;
  const min = 60 * s;
  const h = 60 * min;

  it.each([
    ['0 s', 0, 'щойно'],
    ['59 s', 59 * s, 'щойно'],
    ['60 s', 60 * s, '1 хв тому'],
    ['59 min 59 s', 59 * min + 59 * s, '59 хв тому'],
    ['60 min', 60 * min, '1 год тому'],
    ['23 h 59 min', 23 * h + 59 * min, '23 год тому'],
    ['24 h', 24 * h, '1 дн. тому'],
    ['49 h', 49 * h, '2 дн. тому'],
  ])('%s → %s', (_label, ms, expected) => {
    expect(formatRelativeSince(now, ago(ms))).toBe(expected);
  });

  it('clamps a future timestamp to «щойно»', () => {
    expect(formatRelativeSince(now, new Date(now.getTime() + 5 * min))).toBe('щойно');
  });
});

describe('kyivDateStamp', () => {
  it('uses the Kyiv calendar date when UTC is still on the previous day', () => {
    // 22:30 UTC on 1 December is 00:30 on 2 December in Kyiv (UTC+2).
    expect(kyivDateStamp(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-02');
  });

  it('keeps the same date when both calendars agree', () => {
    expect(kyivDateStamp(new Date('2026-12-01T10:00:00Z'))).toBe('2026-12-01');
  });
});

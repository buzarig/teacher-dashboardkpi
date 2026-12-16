import { describe, expect, it } from 'vitest';
import { makeSheetName, sanitizeSheetName } from '@/lib/domain/sheetNames';
import { uk } from '@/messages/uk';

describe('sanitizeSheetName', () => {
  it('cleans alternating quotes and spaces only at the edges', () => {
    expect(sanitizeSheetName("' 'П'ятниця' '")).toBe("П'ятниця");
    expect(sanitizeSheetName("' ' '")).toBe(uk.export.sheetFallback);
  });

  it.each(['[', ']', ':', '*', '?', '/', '\\'])('replaces the forbidden character %s with "-"', (ch) => {
    expect(sanitizeSheetName(`ІТ${ch}21`)).toBe('ІТ-21');
  });

  it('replaces every forbidden character in one name', () => {
    expect(sanitizeSheetName('a[b]c:d*e?f/g\\h')).toBe('a-b-c-d-e-f-g-h');
  });

  it('strips leading and trailing apostrophes', () => {
    expect(sanitizeSheetName("'ІТ-21'")).toBe('ІТ-21');
    expect(sanitizeSheetName("''ІТ-21")).toBe('ІТ-21');
    expect(sanitizeSheetName(" 'ІТ-21' ")).toBe('ІТ-21');
    expect(sanitizeSheetName("О'Ніл")).toBe("О'Ніл");
  });

  it('collapses whitespace', () => {
    expect(sanitizeSheetName('  ІТ  21 \t ')).toBe('ІТ 21');
  });

  it.each(['', '   ', "''", "' '"])('falls back for empty input %j', (raw) => {
    expect(sanitizeSheetName(raw)).toBe(uk.export.sheetFallback);
  });
});

describe('makeSheetName', () => {
  it('uses the Group alone without a Form title', () => {
    expect(makeSheetName({ group: 'ІТ-21' }, new Set())).toBe('ІТ-21');
  });

  it('joins the Group and the Form title', () => {
    expect(makeSheetName({ group: 'ІТ-21', formTitle: 'Лаба 1' }, new Set())).toBe('ІТ-21 · Лаба 1');
  });

  it('sanitizes the name', () => {
    expect(makeSheetName({ group: "'ІТ/21", formTitle: 'Тест: частина 1?' }, new Set())).toBe(
      'ІТ-21 · Тест- частина 1-',
    );
  });

  it('falls back for an empty Group', () => {
    expect(makeSheetName({ group: '  ' }, new Set())).toBe(uk.export.sheetFallback);
  });

  it('keeps a name of exactly 31 characters', () => {
    const name = 'а'.repeat(31);
    expect(makeSheetName({ group: name }, new Set())).toBe(name);
  });

  it('truncates to 31 characters, ending with "…"', () => {
    const name = makeSheetName({ group: 'ІТ-21', formTitle: 'Лабораторна робота з програмування №1' }, new Set());
    expect(name).toBe('ІТ-21 · Лабораторна робота з п…');
    expect(name).toHaveLength(31);
  });

  it('does not split a surrogate pair when truncating', () => {
    const name = makeSheetName({ group: `${'a'.repeat(29)}😀b` }, new Set());
    expect(name).toBe(`${'a'.repeat(29)}…`);
  });

  it('adds the result to used', () => {
    const used = new Set<string>();
    const name = makeSheetName({ group: 'ІТ-21' }, used);
    expect([...used]).toEqual([name]);
  });

  it('suffixes a duplicate name', () => {
    const used = new Set<string>();
    expect(makeSheetName({ group: 'ІТ-21' }, used)).toBe('ІТ-21');
    expect(makeSheetName({ group: 'ІТ-21' }, used)).toBe('ІТ-21 (2)');
    expect(makeSheetName({ group: 'ІТ-21' }, used)).toBe('ІТ-21 (3)');
  });

  it('treats names that differ only in case as a collision', () => {
    const used = new Set<string>();
    expect(makeSheetName({ group: 'ІТ-21' }, used)).toBe('ІТ-21');
    expect(makeSheetName({ group: 'іт-21' }, used)).toBe('іт-21 (2)');
  });

  it('keeps suffixed names unique and within 31 characters when truncated names collide', () => {
    const used = new Set<string>();
    const title1 = 'Лабораторна робота з програмування №1';
    const title2 = 'Лабораторна робота з програмування №2';
    const title3 = 'лабораторна робота з програмування №3';
    const first = makeSheetName({ group: 'ІТ-21', formTitle: title1 }, used);
    const second = makeSheetName({ group: 'ІТ-21', formTitle: title2 }, used);
    const third = makeSheetName({ group: 'ІТ-21', formTitle: title3 }, used);
    expect(first).toBe('ІТ-21 · Лабораторна робота з п…');
    expect(second).toBe('ІТ-21 · Лабораторна робота… (2)');
    expect(third).toBe('ІТ-21 · лабораторна робота… (3)');
    for (const name of [first, second, third]) expect(name.length).toBeLessThanOrEqual(31);
    expect(new Set([first, second, third].map((n) => n.toLocaleLowerCase('uk'))).size).toBe(3);
  });

  it('skips a suffix that is already taken', () => {
    const used = new Set<string>(['ІТ-21', 'ІТ-21 (2)']);
    expect(makeSheetName({ group: 'ІТ-21' }, used)).toBe('ІТ-21 (3)');
  });
});

import { describe, expect, it } from 'vitest';
import type { Answer } from '@/lib/db/schema';
import { identityFieldOptions, titlesInFirstAppearanceOrder } from '@/lib/domain/normalize';

const sub = (iso: string, titles: string[]) => ({
  submittedAt: new Date(iso),
  answers: titles.map((q): Answer => ({ q, a: '' })),
});

describe('titlesInFirstAppearanceOrder', () => {
  it('keeps submission order when timestamps match', () => {
    const time = '2026-11-01T10:00:00Z';
    const submissions = [sub(time, ['Група', 'Бал']), sub(time, ['Бал', 'Автор'])];
    expect(titlesInFirstAppearanceOrder(submissions)).toEqual(['Група', 'Бал', 'Автор']);
  });

  it('orders by submission time, then by array index, given out of order', () => {
    const subs = [
      sub('2026-11-03T10:00:00Z', ['ПІБ', 'Оцінка', 'Коментар']),
      sub('2026-11-01T10:00:00Z', ['ПІБ', 'Група', 'Лаба 1']),
      sub('2026-11-02T10:00:00Z', ['Група', 'Лаба 2', 'ПІБ']),
    ];
    expect(titlesInFirstAppearanceOrder(subs)).toEqual(['ПІБ', 'Група', 'Лаба 1', 'Лаба 2', 'Оцінка', 'Коментар']);
  });

  it('does not reorder the input', () => {
    const subs = [sub('2026-11-02T10:00:00Z', ['Б']), sub('2026-11-01T10:00:00Z', ['А'])];
    titlesInFirstAppearanceOrder(subs);
    expect(subs.map((s) => s.answers[0]?.q)).toEqual(['Б', 'А']);
  });

  it('returns no titles for no Submissions', () => {
    expect(titlesInFirstAppearanceOrder([])).toEqual([]);
  });
});

describe('identityFieldOptions', () => {
  it('lists current questions first, then other stored titles, without duplicates', () => {
    expect(identityFieldOptions(['ПІБ', 'Група', 'Оцінка'], ['Прізвище', 'ПІБ', 'Група', 'Коментар'])).toEqual([
      'ПІБ',
      'Група',
      'Оцінка',
      'Прізвище',
      'Коментар',
    ]);
  });

  it('removes duplicates within either list', () => {
    expect(identityFieldOptions(['ПІБ', 'ПІБ'], ['Коментар', 'Коментар'])).toEqual(['ПІБ', 'Коментар']);
  });

  it('works when the Form has no current questions yet', () => {
    expect(identityFieldOptions([], ['ПІБ', 'Група'])).toEqual(['ПІБ', 'Група']);
  });
});

import { describe, expect, it } from 'vitest';
import {
  answerDisplay,
  answerText,
  collapseWhitespace,
  dedupeTitles,
  displayText,
  normalizeGroup,
  normalizeName,
  normalizeTitle,
  ukCollator,
} from '@/lib/domain/normalize';

describe('collapseWhitespace / displayText', () => {
  it('trims, collapses Unicode spaces and removes zero-width characters', () => {
    expect(collapseWhitespace('  Ковальчук   Ольга​ ')).toBe('Ковальчук Ольга');
    expect(collapseWhitespace('a b c　d\tE\nf')).toBe('a b c d E f');
    expect(collapseWhitespace('a‌b‍c⁠d﻿e')).toBe('abcde');
  });

  it('keeps case and spelling for display', () => {
    expect(displayText('  ІТ-21 ')).toBe('ІТ-21');
    expect(displayText('Сем’ян   Пётр')).toBe('Сем’ян Пётр');
  });

  it('converts to NFC', () => {
    expect(displayText('й')).toBe('й');
  });
});

describe('normalizeName', () => {
  it('matches the design examples', () => {
    expect(normalizeName('  Ковальчук   Ольга ')).toBe('ковальчук ольга');
    expect(normalizeName('Сем’ян Пётр')).toBe("сем'ян петр");
  });

  it('lower-cases, including Ukrainian letters', () => {
    expect(normalizeName('ІВАН ЇЖАК ЄВА ҐАНДЗЯ')).toBe('іван їжак єва ґандзя');
  });

  it('collapses whitespace incl. NBSP and removes zero-width characters', () => {
    expect(normalizeName('Ковальчук Ольга')).toBe('ковальчук ольга');
    expect(normalizeName('Ковальчук 　 Ольга')).toBe('ковальчук ольга');
    expect(normalizeName('Коваль​чук Ольга﻿')).toBe('ковальчук ольга');
  });

  it('replaces ё and Ё with е', () => {
    expect(normalizeName('Пётр')).toBe('петр');
    expect(normalizeName('ЁЛКИН')).toBe('елкин');
  });

  it.each([["'"], ['’'], ['ʼ'], ['‘'], ['`']])('unifies the apostrophe %s', (ap) => {
    expect(normalizeName(`Сем${ap}ян`)).toBe("сем'ян");
  });

  it('treats decomposed й and ї like the precomposed letters', () => {
    expect(normalizeName('Андрій')).toBe(normalizeName('Андрій'));
    expect(normalizeName('Андрій')).toBe('андрій');
    expect(normalizeName('їжак')).toBe(normalizeName('їжак'));
    expect(normalizeName('Їжак')).toBe('їжак');
  });

  it('does not map Latin look-alikes', () => {
    expect(normalizeName('Марiя')).toBe('марiя');
    expect(normalizeName('Марiя')).not.toBe(normalizeName('Марія'));
  });
});

describe('normalizeGroup', () => {
  it('treats the spelling variants of one Group as equal', () => {
    for (const s of ['ІТ-21', 'IT 21', 'it21', 'іт–21']) {
      expect(normalizeGroup(s)).toBe('іт21');
    }
  });

  it('maps K and H to к and н', () => {
    expect(normalizeGroup('КН - 31')).toBe('кн31');
    expect(normalizeGroup('KH31')).toBe('кн31');
  });

  it.each([
    ['A', 'а'],
    ['B', 'в'],
    ['C', 'с'],
    ['E', 'е'],
    ['H', 'н'],
    ['I', 'і'],
    ['K', 'к'],
    ['M', 'м'],
    ['O', 'о'],
    ['P', 'р'],
    ['T', 'т'],
    ['X', 'х'],
    ['Y', 'у'],
  ])('maps Latin %s in both cases to Cyrillic %s', (latin, cyrillic) => {
    expect(normalizeGroup(latin)).toBe(cyrillic);
    expect(normalizeGroup(latin.toLowerCase())).toBe(cyrillic);
    expect(normalizeGroup(latin)).toBe(normalizeGroup(cyrillic.toLocaleUpperCase('uk')));
  });

  it('leaves unmapped Latin letters unchanged', () => {
    expect(normalizeGroup('Z-1')).toBe('z1');
  });

  it.each([['-'], ['‐'], ['‑'], ['‒'], ['–'], ['—'], ['―'], ['−']])(
    'removes the dash %s',
    (dash) => {
      expect(normalizeGroup(`ІТ${dash}21`)).toBe('іт21');
    },
  );

  it('removes all whitespace and zero-width characters', () => {
    expect(normalizeGroup(' І Т \t2​1 ')).toBe('іт21');
  });

  it('converts to NFC', () => {
    expect(normalizeGroup('Ї-1')).toBe('ї1');
  });

  it('returns an empty key for empty input', () => {
    expect(normalizeGroup('')).toBe('');
    expect(normalizeGroup(' - ')).toBe('');
  });
});

describe('normalizeTitle', () => {
  it('removes dots between letters and replaces punctuation with spaces', () => {
    expect(normalizeTitle('П.І.Б.')).toBe('піб');
    expect(normalizeTitle('  Прізвище та ім’я: ')).toBe("прізвище та ім'я");
    expect(normalizeTitle('Ваша група (наприклад, ІТ-21)?')).toBe('ваша група наприклад іт 21');
  });

  it('replaces ё with е', () => {
    expect(normalizeTitle('Ваше ФИО полностью, ёлки')).toBe('ваше фио полностью елки');
  });
});

describe('answerText / answerDisplay', () => {
  it('returns a string Answer unchanged', () => {
    expect(answerText('Ольга')).toBe('Ольга');
    expect(answerDisplay('Ольга')).toBe('Ольга');
  });

  it('joins multi-value Answers', () => {
    expect(answerText(['Ковальчук', 'Ольга'])).toBe('Ковальчук Ольга');
    expect(answerDisplay(['Так', 'Ні', 'Можливо'])).toBe('Так; Ні; Можливо');
  });

  it('handles empty arrays', () => {
    expect(answerText([])).toBe('');
    expect(answerDisplay([])).toBe('');
  });
});

describe('dedupeTitles', () => {
  it('reserves consecutive suffixes even when a numbered title repeats', () => {
    const titles = ['Бал', 'Бал', 'Бал (2)', 'Бал (3)', 'Бал (2)'];
    expect(dedupeTitles(titles)).toEqual(['Бал', 'Бал (4)', 'Бал (2)', 'Бал (3)', 'Бал (2) (2)']);
  });

  it('adds suffixes in order', () => {
    expect(dedupeTitles(['Коментар', 'ПІБ', 'Коментар', 'Коментар'])).toEqual([
      'Коментар',
      'ПІБ',
      'Коментар (2)',
      'Коментар (3)',
    ]);
  });

  it('leaves unique titles unchanged', () => {
    expect(dedupeTitles(['ПІБ', 'Група'])).toEqual(['ПІБ', 'Група']);
    expect(dedupeTitles([])).toEqual([]);
  });

  it('skips a candidate that exists literally', () => {
    expect(dedupeTitles(['Коментар', 'Коментар (2)', 'Коментар'])).toEqual([
      'Коментар',
      'Коментар (2)',
      'Коментар (3)',
    ]);
    expect(dedupeTitles(['Коментар', 'Коментар', 'Коментар (2)', 'Коментар'])).toEqual([
      'Коментар',
      'Коментар (3)',
      'Коментар (2)',
      'Коментар (4)',
    ]);
  });

  it('treats empty titles like any other title', () => {
    expect(dedupeTitles(['', 'ПІБ', '', ''])).toEqual(['', 'ПІБ', ' (2)', ' (3)']);
  });
});

describe('ukCollator', () => {
  it('sorts in Ukrainian alphabetical order', () => {
    const words = ['Ї', 'Ґ', 'І', 'Є', 'И', 'Г', 'Е', 'Ж'];
    expect([...words].sort(ukCollator.compare)).toEqual(['Г', 'Ґ', 'Е', 'Є', 'Ж', 'И', 'І', 'Ї']);
  });

  it('sorts names with Ukrainian letters', () => {
    const names = ['Ївга', 'Ґудзь', 'Іванова', 'Євтух', 'Гнатюк', 'Ничипорук', 'Ейсмонт'];
    expect([...names].sort(ukCollator.compare)).toEqual([
      'Гнатюк',
      'Ґудзь',
      'Ейсмонт',
      'Євтух',
      'Іванова',
      'Ївга',
      'Ничипорук',
    ]);
  });

  it('ignores case and compares numbers numerically', () => {
    expect(ukCollator.compare('іт21', 'ІТ21')).toBe(0);
    expect(['ІТ-10', 'ІТ-9', 'ІТ-2'].sort(ukCollator.compare)).toEqual(['ІТ-2', 'ІТ-9', 'ІТ-10']);
  });
});

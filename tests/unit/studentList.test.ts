import { describe, expect, it } from 'vitest';
import {
  type StudentListRow,
  compareGroupThenName,
  compareTimestampNullsLast,
  compareUkText,
  filterStudents,
} from '@/lib/domain/studentList';

function row(id: string, fullName: string, groupId: string, groupName = groupId): StudentListRow {
  return { id, fullName, groupId, groupName, submissionCount: 0, latestSubmittedAt: null };
}

const ids = (rows: readonly StudentListRow[]) => rows.map((r) => r.id);

describe('filterStudents', () => {
  it('finds the right group for identical names with different spacing', () => {
    const students = [row('1', 'Семʼян\u00a0Іван', 'a'), row('2', 'Сем’ян Іван', 'b')];
    expect(ids(filterStudents(students, { q: "сем'ян ів", groupId: 'a' }))).toEqual(['1']);
  });

  const rows = [
    row('a', 'Сем’ян Олена', 'g1'),
    row('b', "Сем'ян Петро", 'g2'),
    row('c', 'Пётр Іваненко', 'g1'),
    row('d', 'Петрук Ганна', 'g2'),
    row('e', 'Коваль  Ірина', 'g1'),
  ];

  it('returns every row for an empty search and no Group', () => {
    expect(ids(filterStudents(rows, { q: '', groupId: null }))).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids(filterStudents(rows, { q: '   ', groupId: '' }))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('matches every apostrophe variant in the name and in the search text', () => {
    for (const q of ["сем'ян", 'Сем’ян', 'семʼян', 'сем‘ян', 'сем`ян']) {
      expect(ids(filterStudents(rows, { q, groupId: null }))).toEqual(['a', 'b']);
    }
  });

  it('treats ё as е in both directions', () => {
    expect(ids(filterStudents(rows, { q: 'петр', groupId: null }))).toEqual(['b', 'c', 'd']);
    expect(ids(filterStudents(rows, { q: 'ПЁТР', groupId: null }))).toEqual(['b', 'c', 'd']);
  });

  it('searches by substring, ignoring case and extra whitespace', () => {
    expect(ids(filterStudents(rows, { q: '  КОВАЛЬ   ірина ', groupId: null }))).toEqual(['e']);
    expect(ids(filterStudents(rows, { q: 'ван', groupId: null }))).toEqual(['c']);
  });

  it('filters by Group alone', () => {
    expect(ids(filterStudents(rows, { q: '', groupId: 'g2' }))).toEqual(['b', 'd']);
  });

  it('combines the search and the Group with AND', () => {
    expect(ids(filterStudents(rows, { q: 'петр', groupId: 'g1' }))).toEqual(['c']);
    expect(ids(filterStudents(rows, { q: 'сем’ян', groupId: 'g2' }))).toEqual(['b']);
    expect(ids(filterStudents(rows, { q: 'коваль', groupId: 'g2' }))).toEqual([]);
  });
});

describe('compareUkText', () => {
  it('sorts in Ukrainian alphabetical order', () => {
    const names = ['Яковенко', 'Єрмак', 'Іванов', 'Ґудзь', 'Гнатюк', 'Їжак', 'Евтух', 'Абрамович'];
    expect([...names].sort(compareUkText)).toEqual([
      'Абрамович',
      'Гнатюк',
      'Ґудзь',
      'Евтух',
      'Єрмак',
      'Іванов',
      'Їжак',
      'Яковенко',
    ]);
  });

  it('ignores case and orders numbers numerically', () => {
    expect(compareUkText('іт-21', 'ІТ-21')).toBe(0);
    expect(['ІТ-10', 'ІТ-2', 'ІТ-1'].sort(compareUkText)).toEqual(['ІТ-1', 'ІТ-2', 'ІТ-10']);
  });
});

describe('compareGroupThenName', () => {
  it('sorts by Group name, then by full name, both in uk order', () => {
    const rows = [
      row('1', 'Яковенко Ольга', 'g2', 'КН-31'),
      row('2', 'Бондар Іван', 'g2', 'КН-31'),
      row('3', 'Ющенко Тарас', 'g1', 'ІТ-21'),
      row('4', 'Єрмак Ліна', 'g1', 'ІТ-21'),
      row('5', 'Абрамович Ада', 'g3', 'ІТ-3'),
    ];
    expect(ids([...rows].sort(compareGroupThenName))).toEqual(['5', '4', '3', '2', '1']);
  });
});

describe('compareTimestampNullsLast', () => {
  it('sorts ascending by time with null after every timestamp', () => {
    const early = new Date('2026-11-01T08:00:00Z');
    const late = new Date('2026-12-01T08:00:00Z');
    expect([late, null, early, null].sort(compareTimestampNullsLast)).toEqual([
      early,
      late,
      null,
      null,
    ]);
    expect(compareTimestampNullsLast(null, null)).toBe(0);
    expect(compareTimestampNullsLast(early, new Date(early))).toBe(0);
  });
});

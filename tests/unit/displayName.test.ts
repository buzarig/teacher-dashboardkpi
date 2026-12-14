import { describe, expect, it } from 'vitest';
import type { Answer } from '@/lib/db/schema';
import type { StoredIdentityConfig } from '@/lib/domain/detect';
import { pickDisplayName, type DisplayNameCandidate, type DisplayNameStudent } from '@/lib/domain/displayName';

const splitWithPatronymic: StoredIdentityConfig = {
  nameMode: 'split',
  fullNameQuestion: null,
  surnameQuestion: 'Прізвище',
  firstNameQuestion: "Ім'я",
  patronymicQuestion: 'По батькові',
  groupQuestion: 'Група',
};

const splitWithoutPatronymic: StoredIdentityConfig = { ...splitWithPatronymic, patronymicQuestion: null };

const single: StoredIdentityConfig = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  patronymicQuestion: null,
  groupQuestion: 'Група',
};

const GROUP_ID = 'group-it21';
const OTHER_GROUP_ID = 'group-kn31';
const GROUPS: Record<string, string> = { іт21: GROUP_ID, кн31: OTHER_GROUP_ID };
const groupIdOf = (groupKey: string): string | null => GROUPS[groupKey] ?? null;

const student: DisplayNameStudent = { groupId: GROUP_ID, nameKey: 'ковальчук ольга', baseFullName: 'Ковальчук Ольга' };

const splitAnswers = (surname: string, first: string, patronymic: string | null, group = 'ІТ-21'): Answer[] => [
  { q: 'Прізвище', a: surname },
  { q: "Ім'я", a: first },
  ...(patronymic === null ? [] : [{ q: 'По батькові', a: patronymic }]),
  { q: 'Група', a: group },
];

let counter = 0;
function candidate(overrides: Partial<DisplayNameCandidate> & { answers: Answer[] }): DisplayNameCandidate {
  counter += 1;
  return {
    id: `submission-${String(counter).padStart(3, '0')}`,
    submittedAt: new Date('2026-10-01T10:00:00.000Z'),
    receivedAt: new Date('2026-10-01T10:05:00.000Z'),
    cfg: splitWithPatronymic,
    ...overrides,
  };
}

describe('pickDisplayName', () => {
  it('takes the most recent qualifying Submission by submittedAt', () => {
    const older = candidate({
      submittedAt: new Date('2026-10-01T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна'),
    });
    const newer = candidate({
      submittedAt: new Date('2026-10-02T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Павлівна'),
    });

    expect(pickDisplayName(student, [newer, older], groupIdOf)).toBe('Ковальчук Ольга Павлівна');
    expect(pickDisplayName(student, [older, newer], groupIdOf)).toBe('Ковальчук Ольга Павлівна');
  });

  it('breaks a submittedAt tie by receivedAt, then by id', () => {
    const submittedAt = new Date('2026-10-01T10:00:00.000Z');
    const receivedFirst = candidate({
      id: 'b',
      submittedAt,
      receivedAt: new Date('2026-10-01T10:01:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна'),
    });
    const receivedLater = candidate({
      id: 'a',
      submittedAt,
      receivedAt: new Date('2026-10-01T10:02:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Павлівна'),
    });
    expect(pickDisplayName(student, [receivedLater, receivedFirst], groupIdOf)).toBe('Ковальчук Ольга Павлівна');

    const receivedAt = new Date('2026-10-01T10:01:00.000Z');
    const lowerId = candidate({ id: 'a', submittedAt, receivedAt, answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна') });
    const higherId = candidate({ id: 'b', submittedAt, receivedAt, answers: splitAnswers('Ковальчук', 'Ольга', 'Павлівна') });
    expect(pickDisplayName(student, [lowerId, higherId], groupIdOf)).toBe('Ковальчук Ольга Павлівна');
    expect(pickDisplayName(student, [higherId, lowerId], groupIdOf)).toBe('Ковальчук Ольга Павлівна');
  });

  it('skips Submissions without a patronymic', () => {
    const withPatronymic = candidate({
      submittedAt: new Date('2026-10-01T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна'),
    });
    const empty = candidate({
      submittedAt: new Date('2026-10-02T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', '   '),
    });
    const missing = candidate({
      submittedAt: new Date('2026-10-03T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', null),
    });

    expect(pickDisplayName(student, [withPatronymic, empty, missing], groupIdOf)).toBe('Ковальчук Ольга Петрівна');
  });

  it('gives the base full name when no Submission qualifies', () => {
    expect(pickDisplayName(student, [], groupIdOf)).toBe('Ковальчук Ольга');
    expect(
      pickDisplayName(student, [candidate({ answers: splitAnswers('Ковальчук', 'Ольга', null) })], groupIdOf),
    ).toBe('Ковальчук Ольга');
  });

  it('does not take the name from a Submission with another identity key (Alias, Merge)', () => {
    const aliasSpelling = candidate({ answers: splitAnswers('Ковальчук', 'Олга', 'Петрівна') });

    expect(pickDisplayName(student, [aliasSpelling], groupIdOf)).toBe('Ковальчук Ольга');
  });

  it('does not take the name from a Submission with the same key whose Group resolves to another Group', () => {
    const otherGroup = candidate({ answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'КН-31') });
    const unknownGroup = candidate({ answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'ФІ-11') });

    expect(pickDisplayName(student, [otherGroup, unknownGroup], groupIdOf)).toBe('Ковальчук Ольга');
  });

  it('does not take the name from a single-mode Form', () => {
    const singleMode = candidate({
      cfg: single,
      answers: [
        { q: 'ПІБ', a: 'Ковальчук Ольга Петрівна' },
        { q: 'Група', a: 'ІТ-21' },
      ],
    });
    const singleWithStrayPatronymic = candidate({
      cfg: { ...single, patronymicQuestion: 'По батькові' },
      answers: [
        { q: 'ПІБ', a: 'Ковальчук Ольга' },
        { q: 'По батькові', a: 'Петрівна' },
        { q: 'Група', a: 'ІТ-21' },
      ],
    });

    expect(pickDisplayName(student, [singleMode, singleWithStrayPatronymic], groupIdOf)).toBe('Ковальчук Ольга');
  });

  it('does not take the name from a split Form without a patronymic question', () => {
    const noPatronymicQuestion = candidate({
      cfg: splitWithoutPatronymic,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна'),
    });

    expect(pickDisplayName(student, [noPatronymicQuestion], groupIdOf)).toBe('Ковальчук Ольга');
  });

  it('takes the surname and the first name from the same Submission as the patronymic', () => {
    const typed = candidate({ answers: splitAnswers('  КОВАЛЬЧУК ', 'ольга', '  Петрівна  ') });

    expect(pickDisplayName(student, [typed], groupIdOf)).toBe('КОВАЛЬЧУК ольга Петрівна');
  });
});

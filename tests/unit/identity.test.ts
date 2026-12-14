import { describe, expect, it } from 'vitest';
import type { Answer } from '@/lib/db/schema';
import type { IdentityConfig, StoredIdentityConfig } from '@/lib/domain/detect';
import {
  IdentityConfigZ,
  deriveFormWarnings,
  findUnusedPatronymicQuestion,
  readIdentity,
} from '@/lib/domain/identity';
import { uk } from '@/messages/uk';

const single: IdentityConfig = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: 'Група',
};

const split: IdentityConfig = {
  nameMode: 'split',
  fullNameQuestion: null,
  surnameQuestion: 'Прізвище',
  firstNameQuestion: "Ім'я",
  groupQuestion: 'Група',
};

const answers = (pairs: Record<string, Answer['a']>): Answer[] =>
  Object.entries(pairs).map(([q, a]) => ({ q, a }));

describe('readIdentity', () => {
  it('reads the full name from one question', () => {
    expect(readIdentity(answers({ ПІБ: 'Ковальчук Ольга', Група: 'ІТ-21' }), single)).toEqual({
      ok: true,
      fullNameDisplay: 'Ковальчук Ольга',
      baseNameDisplay: 'Ковальчук Ольга',
      patronymicDisplay: null,
      nameKey: 'ковальчук ольга',
      groupDisplay: 'ІТ-21',
      groupKey: 'іт21',
    });
  });

  it('combines surname and first name from two questions', () => {
    const read = readIdentity(answers({ "Ім'я": 'Ольга', Прізвище: 'Ковальчук', Група: 'IT 21' }), split);
    expect(read).toEqual({
      ok: true,
      fullNameDisplay: 'Ковальчук Ольга',
      baseNameDisplay: 'Ковальчук Ольга',
      patronymicDisplay: null,
      nameKey: 'ковальчук ольга',
      groupDisplay: 'IT 21',
      groupKey: 'іт21',
    });
  });

  it('trims and collapses the display texts', () => {
    const read = readIdentity(
      answers({ Прізвище: '  Сем’ян   ', "Ім'я": ' Пётр  Іван ', Група: '  ІТ   21 ' }),
      split,
    );
    expect(read).toEqual({
      ok: true,
      fullNameDisplay: 'Сем’ян Пётр Іван',
      baseNameDisplay: 'Сем’ян Пётр Іван',
      patronymicDisplay: null,
      nameKey: "сем'ян петр іван",
      groupDisplay: 'ІТ 21',
      groupKey: 'іт21',
    });
  });

  it('joins array Answers with a space', () => {
    const read = readIdentity(answers({ ПІБ: ['Ковальчук', 'Ольга'], Група: ['ІТ', '21'] }), single);
    expect(read).toMatchObject({ ok: true, fullNameDisplay: 'Ковальчук Ольга', groupDisplay: 'ІТ 21', groupKey: 'іт21' });
  });

  it.each([
    ['surname', { Прізвище: '  ', "Ім'я": 'Ольга', Група: 'ІТ-21' }],
    ['first name', { Прізвище: 'Ковальчук', "Ім'я": '​', Група: 'ІТ-21' }],
  ])('returns identity_answer_empty when the split %s is empty', (_, pairs) => {
    expect(readIdentity(answers(pairs), split)).toEqual({ ok: false, reason: 'identity_answer_empty' });
  });

  it('returns identity_answer_empty when the single full name is empty', () => {
    expect(readIdentity(answers({ ПІБ: ' ', Група: 'ІТ-21' }), single)).toEqual({
      ok: false,
      reason: 'identity_answer_empty',
    });
  });

  it('returns identity_answer_empty when the Group is empty after normalization', () => {
    expect(readIdentity(answers({ ПІБ: 'Ковальчук Ольга', Група: ' - ' }), single)).toEqual({
      ok: false,
      reason: 'identity_answer_empty',
    });
  });

  it('treats a question missing from the Submission as an empty Answer', () => {
    expect(readIdentity(answers({ ПІБ: 'Ковальчук Ольга' }), single)).toEqual({
      ok: false,
      reason: 'identity_answer_empty',
    });
    expect(readIdentity(answers({ Прізвище: 'Ковальчук', Група: 'ІТ-21' }), split)).toEqual({
      ok: false,
      reason: 'identity_answer_empty',
    });
  });

  it.each<[string, IdentityConfig]>([
    ['single without a full-name question', { ...single, fullNameQuestion: null }],
    ['split without a surname question', { ...split, surnameQuestion: null }],
    ['split without a first-name question', { ...split, firstNameQuestion: null }],
    ['no Group question', { ...single, groupQuestion: null }],
  ])('returns identity_fields_unset for %s', (_, cfg) => {
    const all = answers({ ПІБ: 'Ковальчук Ольга', Прізвище: 'Ковальчук', "Ім'я": 'Ольга', Група: 'ІТ-21' });
    expect(readIdentity(all, cfg)).toEqual({ ok: false, reason: 'identity_fields_unset' });
  });

  describe('with a patronymic question', () => {
    const withPatronymic: IdentityConfig = { ...split, patronymicQuestion: 'По батькові' };

    it('adds the patronymic to the full name but not to the identity key', () => {
      const read = readIdentity(
        answers({ Прізвище: ' Ковальчук ', "Ім'я": 'Ольга', 'По батькові': '  Петрівна  ', Група: 'ІТ-21' }),
        withPatronymic,
      );
      expect(read).toEqual({
        ok: true,
        nameKey: 'ковальчук ольга',
        baseNameDisplay: 'Ковальчук Ольга',
        fullNameDisplay: 'Ковальчук Ольга Петрівна',
        patronymicDisplay: 'Петрівна',
        groupDisplay: 'ІТ-21',
        groupKey: 'іт21',
      });
    });

    it('trims and collapses the patronymic', () => {
      const read = readIdentity(
        answers({ Прізвище: 'Сем’ян', "Ім'я": 'Петро', 'По батькові': ' Іванович \u00A0 молодший ', Група: 'ІТ-21' }),
        withPatronymic,
      );
      expect(read).toMatchObject({
        ok: true,
        nameKey: "сем'ян петро",
        fullNameDisplay: 'Сем’ян Петро Іванович молодший',
        patronymicDisplay: 'Іванович молодший',
      });
    });

    it.each<[string, Record<string, Answer['a']>]>([
      ['empty', { Прізвище: 'Ковальчук', "Ім'я": 'Ольга', 'По батькові': '', Група: 'ІТ-21' }],
      ['whitespace-only', { Прізвище: 'Ковальчук', "Ім'я": 'Ольга', 'По батькові': ' \u00A0 ', Група: 'ІТ-21' }],
      ['zero-width', { Прізвище: 'Ковальчук', "Ім'я": 'Ольга', 'По батькові': '\u200B\uFEFF', Група: 'ІТ-21' }],
      ['missing', { Прізвище: 'Ковальчук', "Ім'я": 'Ольга', Група: 'ІТ-21' }],
    ])('uses the base name and stays matched when the patronymic Answer is %s', (_, pairs) => {
      expect(readIdentity(answers(pairs), withPatronymic)).toEqual({
        ok: true,
        nameKey: 'ковальчук ольга',
        baseNameDisplay: 'Ковальчук Ольга',
        fullNameDisplay: 'Ковальчук Ольга',
        patronymicDisplay: null,
        groupDisplay: 'ІТ-21',
        groupKey: 'іт21',
      });
    });

    it('gives the same identity key with and without a patronymic', () => {
      const a = readIdentity(
        answers({ Прізвище: 'Ковальчук', "Ім'я": 'Ольга', 'По батькові': 'Петрівна', Група: 'ІТ-21' }),
        withPatronymic,
      );
      const b = readIdentity(answers({ Прізвище: 'Ковальчук', "Ім'я": 'Ольга', Група: 'ІТ-21' }), withPatronymic);
      const c = readIdentity(answers({ Прізвище: 'Ковальчук', "Ім'я": 'Ольга', Група: 'ІТ-21' }), split);
      expect(a.ok && b.ok && c.ok).toBe(true);
      if (a.ok && b.ok && c.ok) {
        expect(a.nameKey).toBe(b.nameKey);
        expect(a.nameKey).toBe(c.nameKey);
      }
    });

    it('ignores a patronymic setting in single mode', () => {
      const cfg: IdentityConfig = { ...single, patronymicQuestion: 'По батькові' };
      expect(
        readIdentity(answers({ ПІБ: '  Ковальчук   Ольга ', 'По батькові': 'Петрівна', Група: 'ІТ-21' }), cfg),
      ).toEqual({
        ok: true,
        nameKey: 'ковальчук ольга',
        baseNameDisplay: 'Ковальчук Ольга',
        fullNameDisplay: 'Ковальчук Ольга',
        patronymicDisplay: null,
        groupDisplay: 'ІТ-21',
        groupKey: 'іт21',
      });
    });
  });
});

describe('IdentityConfigZ', () => {
  const issues = (input: unknown) => {
    const result = IdentityConfigZ.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('accepts split mode with both name selects empty as an unset full name', () => {
    const result = IdentityConfigZ.safeParse({ ...split, surnameQuestion: null, firstNameQuestion: null });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ ...split, surnameQuestion: null, firstNameQuestion: null, patronymicQuestion: null });
  });

  it.each([
    ['surname', { ...split, firstNameQuestion: null }],
    ['first name', { ...split, surnameQuestion: null }],
  ])('refuses split mode with only the %s chosen', (_, input) => {
    expect(issues(input)).toEqual(['identity.errors.splitIncomplete']);
  });

  it('accepts split mode with both name questions chosen', () => {
    expect(IdentityConfigZ.parse(split)).toEqual({ ...split, patronymicQuestion: null });
  });

  it('accepts single mode with an empty select as unset', () => {
    const input = { ...single, fullNameQuestion: null, groupQuestion: null };
    expect(IdentityConfigZ.parse(input)).toEqual({ ...input, patronymicQuestion: null });
  });

  it.each([
    ['single: full name and Group', { ...single, groupQuestion: 'ПІБ' }],
    ['split: surname and first name', { ...split, firstNameQuestion: 'Прізвище' }],
    ['split: first name and Group', { ...split, groupQuestion: "Ім'я" }],
  ])('refuses the same title in two roles (%s)', (_, input) => {
    expect(issues(input)).toEqual(['identity.errors.duplicateRole']);
  });

  it('nulls the fields that do not belong to the chosen mode', () => {
    expect(IdentityConfigZ.parse({ ...single, surnameQuestion: 'Прізвище', firstNameQuestion: "Ім'я" })).toEqual({
      ...single,
      patronymicQuestion: null,
    });
    expect(IdentityConfigZ.parse({ ...split, fullNameQuestion: 'ПІБ' })).toEqual({
      ...split,
      patronymicQuestion: null,
    });
  });

  it('ignores fields of the other mode when checking roles', () => {
    expect(issues({ ...single, surnameQuestion: 'ПІБ', firstNameQuestion: 'ПІБ' })).toEqual([]);
    expect(issues({ ...split, fullNameQuestion: 'Група' })).toEqual([]);
  });

  it('refuses an unknown name mode', () => {
    expect(IdentityConfigZ.safeParse({ ...single, nameMode: 'triple' }).success).toBe(false);
  });

  it('defaults a missing patronymic question to null', () => {
    expect(IdentityConfigZ.parse(split).patronymicQuestion).toBeNull();
    expect(IdentityConfigZ.parse({ ...split, patronymicQuestion: null }).patronymicQuestion).toBeNull();
  });

  it('keeps a patronymic question in split mode', () => {
    const input = { ...split, patronymicQuestion: 'По батькові' };
    expect(IdentityConfigZ.parse(input)).toEqual(input);
  });

  it('nulls the patronymic question in single mode', () => {
    expect(IdentityConfigZ.parse({ ...single, patronymicQuestion: 'По батькові' })).toEqual({
      ...single,
      patronymicQuestion: null,
    });
  });

  it('ignores a single-mode patronymic when checking roles', () => {
    expect(issues({ ...single, patronymicQuestion: 'ПІБ' })).toEqual([]);
  });

  it('refuses a patronymic without the surname and the first name', () => {
    expect(
      issues({ ...split, surnameQuestion: null, firstNameQuestion: null, patronymicQuestion: 'По батькові' }),
    ).toEqual(['identity.errors.patronymicWithoutName']);
  });

  it.each([
    ['surname', { ...split, firstNameQuestion: null, patronymicQuestion: 'По батькові' }],
    ['first name', { ...split, surnameQuestion: null, patronymicQuestion: 'По батькові' }],
  ])('refuses a patronymic with only the %s chosen', (_, input) => {
    expect(issues(input)).toContain('identity.errors.patronymicWithoutName');
  });

  it.each([
    ['patronymic and Group', { ...split, patronymicQuestion: 'Група' }],
    ['patronymic and surname', { ...split, patronymicQuestion: 'Прізвище' }],
    ['patronymic and first name', { ...split, patronymicQuestion: "Ім'я" }],
  ])('refuses the same title in two roles (%s)', (_, input) => {
    expect(issues(input)).toEqual(['identity.errors.duplicateRole']);
  });

  it('uses message keys that exist in the dictionary', () => {
    expect(uk.identity.errors.splitIncomplete).toBe("Оберіть обидва питання — прізвище та ім'я — або жодного");
    expect(uk.identity.errors.duplicateRole).not.toBe('');
    expect(uk.identity.errors.patronymicWithoutName).toBe(
      "Питання «По батькові» можна вибрати лише разом із питаннями «Прізвище» та «Ім'я»",
    );
  });
});

describe('deriveFormWarnings', () => {
  const current = ['ПІБ', 'Прізвище', "Ім'я", 'Група', 'Коментар'];

  it('returns no warnings for a complete configuration', () => {
    expect(deriveFormWarnings({ config: single, currentQuestions: current, nameDetectedPartial: false })).toEqual([]);
    expect(deriveFormWarnings({ config: split, currentQuestions: current, nameDetectedPartial: false })).toEqual([]);
  });

  it.each<[string, IdentityConfig]>([
    ['single', { ...single, fullNameQuestion: null }],
    ['split', { ...split, surnameQuestion: null, firstNameQuestion: null }],
    ['split with one question', { ...split, firstNameQuestion: null }],
  ])('warns nameMissing when the full-name field is unset (%s)', (_, config) => {
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: false })).toEqual([
      'nameMissing',
    ]);
  });

  it('warns groupMissing when the Group field is unset', () => {
    expect(
      deriveFormWarnings({ config: { ...single, groupQuestion: null }, currentQuestions: current, nameDetectedPartial: false }),
    ).toEqual(['groupMissing']);
  });

  it('warns namePartial when the name was detected from only a surname or a first name', () => {
    const config = { ...single, fullNameQuestion: 'Прізвище' };
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: true })).toEqual([
      'namePartial',
    ]);
  });

  it.each<[string, IdentityConfig]>([
    ['full name', { ...single, fullNameQuestion: 'Старе ПІБ' }],
    ['surname', { ...split, surnameQuestion: 'Старе прізвище' }],
    ['first name', { ...split, firstNameQuestion: "Старе ім'я" }],
    ['Group', { ...single, groupQuestion: 'Стара група' }],
  ])('warns questionGone when the configured %s question is no longer current', (_, config) => {
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: false })).toEqual([
      'questionGone',
    ]);
  });

  it('warns questionGone when the configured patronymic question is no longer current', () => {
    const config: IdentityConfig = { ...split, patronymicQuestion: 'По батькові' };
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: false })).toEqual([
      'questionGone',
    ]);
    expect(
      deriveFormWarnings({ config, currentQuestions: [...current, 'По батькові'], nameDetectedPartial: false }),
    ).toEqual([]);
  });

  it('ignores a single-mode patronymic for questionGone', () => {
    const config: IdentityConfig = { ...single, patronymicQuestion: 'По батькові' };
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: false })).toEqual([]);
  });

  it('does not warn nameMissing for an unset patronymic', () => {
    const config: IdentityConfig = { ...split, patronymicQuestion: null };
    expect(deriveFormWarnings({ config, currentQuestions: current, nameDetectedPartial: false })).toEqual([]);
  });

  it('combines warnings in a stable order', () => {
    const config: IdentityConfig = { ...single, fullNameQuestion: null, groupQuestion: null };
    expect(deriveFormWarnings({ config, currentQuestions: [], nameDetectedPartial: true })).toEqual([
      'nameMissing',
      'groupMissing',
      'namePartial',
    ]);
  });
});

describe('findUnusedPatronymicQuestion', () => {
  const stored: StoredIdentityConfig = { ...split, patronymicQuestion: null };
  const questions = ['Прізвище', "Ім'я", 'Група', 'Коментар'];

  it('returns the first unused patronymic match in Form order', () => {
    expect(findUnusedPatronymicQuestion(stored, [...questions, 'По батькові', 'Отчество'])).toBe('По батькові');
    expect(findUnusedPatronymicQuestion(stored, ['Отчество', ...questions, 'По-батькові'])).toBe('Отчество');
  });

  it('returns null when the patronymic question is set', () => {
    const cfg: StoredIdentityConfig = { ...stored, patronymicQuestion: 'По батькові' };
    expect(findUnusedPatronymicQuestion(cfg, [...questions, 'По батькові', 'Отчество'])).toBeNull();
  });

  it('returns null in single mode', () => {
    const cfg: StoredIdentityConfig = { ...single, patronymicQuestion: null };
    expect(findUnusedPatronymicQuestion(cfg, ['ПІБ', 'По батькові', 'Група'])).toBeNull();
  });

  it.each<[string, StoredIdentityConfig]>([
    ['the surname', { ...stored, surnameQuestion: null }],
    ['the first name', { ...stored, firstNameQuestion: null }],
  ])('returns null when %s is unset', (_, cfg) => {
    expect(findUnusedPatronymicQuestion(cfg, [...questions, 'По батькові'])).toBeNull();
  });

  it('returns null when the only patronymic match holds a role', () => {
    const cfg: StoredIdentityConfig = { ...stored, groupQuestion: 'По батькові' };
    expect(findUnusedPatronymicQuestion(cfg, ['Прізвище', "Ім'я", 'По батькові'])).toBeNull();
  });

  it('skips a patronymic match that holds a role and returns the next one', () => {
    const cfg: StoredIdentityConfig = { ...stored, groupQuestion: 'По батькові' };
    expect(findUnusedPatronymicQuestion(cfg, ['Прізвище', "Ім'я", 'По батькові', 'Отчество'])).toBe('Отчество');
  });

  it('returns null when no current question is a patronymic match', () => {
    expect(findUnusedPatronymicQuestion(stored, questions)).toBeNull();
    expect(findUnusedPatronymicQuestion(stored, [...questions, "Прізвище, ім'я, по батькові"])).toBeNull();
  });
});

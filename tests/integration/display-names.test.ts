import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { forms, groupAliases, groups, students, type Answer } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { recomputeDisplayNames } from '@/lib/services/displayNames';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

/** Split name with «По батькові» and Group «Група». */
const SPLIT_WITH_PATRONYMIC = {
  nameMode: 'split',
  fullNameQuestion: null,
  surnameQuestion: 'Прізвище',
  firstNameQuestion: "Ім'я",
  patronymicQuestion: 'По батькові',
  groupQuestion: 'Група',
} as const;

/** Single-question name «ПІБ» and Group «Група». */
const SINGLE = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  patronymicQuestion: null,
  groupQuestion: 'Група',
} as const;

function splitAnswers(surname: string, first: string, patronymic: string | null, group: string): Answer[] {
  return [
    { q: 'Прізвище', a: surname },
    { q: "Ім'я", a: first },
    ...(patronymic === null ? [] : [{ q: 'По батькові', a: patronymic }]),
    { q: 'Група', a: group },
  ];
}

async function insertSplitForm(overrides: Partial<typeof forms.$inferInsert> = {}) {
  return insertForm({
    currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
    ...SPLIT_WITH_PATRONYMIC,
    ...overrides,
  });
}

/** Group «ІТ-21» with the Student «Ковальчук Ольга» (base full name set). */
async function insertKovalchuk(overrides: Partial<typeof students.$inferInsert> = {}) {
  const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
  const student = await insertStudent({
    fullName: 'Ковальчук Ольга',
    baseFullName: 'Ковальчук Ольга',
    normalizedName: 'ковальчук ольга',
    groupId: group.id,
    ...overrides,
  });
  return { group, student };
}

async function studentRow(id: string) {
  const [row] = await db.select().from(students).where(eq(students.id, id));
  return row;
}

function recompute(ids: Iterable<string>): Promise<number> {
  return withIdentityLock((tx) => recomputeDisplayNames(tx, ids));
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('recomputeDisplayNames', () => {
  it('sets the displayed name from the most recent Submission with a patronymic', async () => {
    const form = await insertSplitForm();
    const { student } = await insertKovalchuk();
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: new Date('2026-10-01T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'ІТ-21'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: new Date('2026-10-02T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', ' Петрівна  ', 'IT 21'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: new Date('2026-10-03T10:00:00.000Z'),
      answers: splitAnswers('Ковальчук', 'Ольга', null, 'ІТ-21'),
    });

    expect(await recompute([student.id])).toBe(1);

    const row = await studentRow(student.id);
    expect(row.fullName).toBe('Ковальчук Ольга Петрівна');
    expect(row.baseFullName).toBe('Ковальчук Ольга');
    expect(row.normalizedName).toBe('ковальчук ольга');
  });

  it('restores the base full name when only non-qualifying Submissions remain', async () => {
    const splitForm = await insertSplitForm();
    const singleForm = await insertForm({ currentQuestions: ['ПІБ', 'Група'], ...SINGLE });
    const { student } = await insertKovalchuk({ fullName: 'Ковальчук Ольга Петрівна' });
    // Without a patronymic, under another spelling of the name, and from a single-mode Form.
    await insertSubmission({
      formId: splitForm.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Ольга', '', 'ІТ-21'),
    });
    await insertSubmission({
      formId: splitForm.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Олга', 'Павлівна', 'ІТ-21'),
    });
    await insertSubmission({
      formId: singleForm.id,
      studentId: student.id,
      answers: [
        { q: 'ПІБ', a: 'Ковальчук Ольга Петрівна' },
        { q: 'Група', a: 'ІТ-21' },
      ],
    });

    expect(await recompute([student.id])).toBe(1);

    const row = await studentRow(student.id);
    expect(row.fullName).toBe('Ковальчук Ольга');
    expect(row.baseFullName).toBe('Ковальчук Ольга');
  });

  it('heals a Student whose base full name is null from its full name', async () => {
    const { student } = await insertKovalchuk({ baseFullName: null });

    expect(await recompute([student.id])).toBe(1);

    const row = await studentRow(student.id);
    expect(row.fullName).toBe('Ковальчук Ольга');
    expect(row.baseFullName).toBe('Ковальчук Ольга');
  });

  it('accepts a Submission whose Group key reaches the Student\'s Group only through a Group Alias', async () => {
    const form = await insertSplitForm();
    const { group, student } = await insertKovalchuk();
    await db.insert(groupAliases).values({ normalizedName: 'іт21а', groupId: group.id, displayName: 'ІТ-21а' });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'IT-21a'),
    });

    expect(await recompute([student.id])).toBe(1);

    expect((await studentRow(student.id)).fullName).toBe('Ковальчук Ольга Петрівна');
  });

  it('ignores a Submission with the same key whose Group key resolves to another Group or to none', async () => {
    const form = await insertSplitForm();
    const { student } = await insertKovalchuk();
    await insertGroup({ name: 'КН-31', normalizedName: 'кн31' });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'КН-31'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Павлівна', 'ФІ-11'),
    });

    expect(await recompute([student.id])).toBe(0);

    expect((await studentRow(student.id)).fullName).toBe('Ковальчук Ольга');
  });

  it('skips unknown ids and counts only the rows it changed', async () => {
    const form = await insertSplitForm();
    const { group, student: changed } = await insertKovalchuk();
    await insertSubmission({
      formId: form.id,
      studentId: changed.id,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'ІТ-21'),
    });
    const unchanged = await insertStudent({
      fullName: 'Бойко Марія',
      baseFullName: 'Бойко Марія',
      normalizedName: 'бойко марія',
      groupId: group.id,
    });
    const before = await studentRow(unchanged.id);

    const count = await recompute([
      changed.id,
      unchanged.id,
      changed.id,
      '00000000-0000-4000-8000-000000000000',
    ]);

    expect(count).toBe(1);
    expect((await studentRow(changed.id)).fullName).toBe('Ковальчук Ольга Петрівна');
    expect(await studentRow(unchanged.id)).toEqual(before);
    expect(await recompute([changed.id, unchanged.id])).toBe(0);
    expect(await recompute([])).toBe(0);
  });

  it('creates no Group and no Student', async () => {
    const form = await insertSplitForm();
    const { student } = await insertKovalchuk();
    // Group keys that resolve to nothing must not create a Group.
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      answers: splitAnswers('Ковальчук', 'Ольга', 'Петрівна', 'ФІ-11'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: student.id,
      answers: splitAnswers('Бойко', 'Марія', 'Іванівна', 'КН-31'),
    });
    const groupsBefore = await db.select().from(groups).orderBy(asc(groups.id));
    const studentsBefore = await db.select({ id: students.id }).from(students).orderBy(asc(students.id));

    await recompute([student.id]);

    expect(await db.select().from(groups).orderBy(asc(groups.id))).toEqual(groupsBefore);
    expect(await db.select({ id: students.id }).from(students).orderBy(asc(students.id))).toEqual(studentsBefore);
  });
});

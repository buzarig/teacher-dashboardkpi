import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db/client';
import {
  forms,
  groupAliases,
  groups,
  studentAliases,
  students,
  submissions,
  teacherNotes,
  type Answer,
} from '@/lib/db/schema';
import {
  countFormSubmissions,
  countUnmatchedFieldsUnset,
  rematchFormNow,
  resetIdentityFields,
  updateIdentityFields,
} from '@/lib/services/forms';
import { IdentityResolver } from '@/lib/services/matching';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const QUESTIONS = ['ПІБ', 'Група', 'Студент', 'Клас', 'Прізвище', "Ім'я"];

/** Single-question name «ПІБ» and Group «Група». */
const CONFIG = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: 'Група',
} as const;

/** Answers to every question of QUESTIONS, with the identity under both the standard and the alternative titles. */
function answers(fullName: string, group: string, alt: { fullName?: string; group?: string } = {}): Answer[] {
  return [
    { q: 'ПІБ', a: fullName },
    { q: 'Група', a: group },
    { q: 'Студент', a: alt.fullName ?? '' },
    { q: 'Клас', a: alt.group ?? '' },
    { q: 'Питання', a: 'Відповідь' },
  ];
}

async function insertConfiguredForm(overrides: Partial<typeof forms.$inferInsert> = {}) {
  return insertForm({ currentQuestions: QUESTIONS, ...CONFIG, ...overrides });
}

async function formRow(formId: string) {
  const [row] = await db.select().from(forms).where(eq(forms.id, formId));
  return row;
}

async function submissionRow(id: string) {
  const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
  return row;
}

async function studentRows() {
  return db.select().from(students).orderBy(asc(students.normalizedName));
}

/** Everything a re-match may change, for "nothing changed" comparisons. */
async function snapshot() {
  return {
    forms: await db.select().from(forms).orderBy(asc(forms.id)),
    submissions: await db.select().from(submissions).orderBy(asc(submissions.id)),
    students: await db.select().from(students).orderBy(asc(students.id)),
    groups: await db.select().from(groups).orderBy(asc(groups.id)),
    studentAliases: await db.select().from(studentAliases).orderBy(asc(studentAliases.normalizedName)),
    groupAliases: await db.select().from(groupAliases).orderBy(asc(groupAliases.normalizedName)),
    teacherNotes: await db.select().from(teacherNotes).orderBy(asc(teacherNotes.studentId)),
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await assertAliasInvariant(db);
});

describe('rematchForm through updateIdentityFields', () => {
  it('keeps a manual assignment when the Submission cannot be read with the new fields', async () => {
    const form = await insertConfiguredForm();
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const manual = await insertSubmission({
      formId: form.id,
      answers: answers('Іваненко Олена', 'ІТ-21'),
      studentId: student.id,
      assignment: 'manual',
    });

    // «Студент» and «Клас» are empty in this Submission.
    const result = await updateIdentityFields(form.id, { ...CONFIG, fullNameQuestion: 'Студент', groupQuestion: 'Клас' });

    expect(result).toEqual({ total: 1, matched: 0, unmatched: 0, keptManual: 1, removedStudents: 0 });
    expect(await submissionRow(manual.id)).toMatchObject({
      studentId: student.id,
      assignment: 'manual',
      unmatchedReason: null,
    });
  });

  it('replaces a manual assignment when the Submission can be read with the new fields', async () => {
    const form = await insertConfiguredForm();
    const other = await insertStudent({ fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    await db.insert(teacherNotes).values({ studentId: other.id, body: 'Нотатка' });
    const manual = await insertSubmission({
      formId: form.id,
      answers: answers('Іваненко Олена', 'ІТ-21'),
      studentId: other.id,
      assignment: 'manual',
    });

    const result = await updateIdentityFields(form.id, CONFIG);

    expect(result).toMatchObject({ total: 1, matched: 1, keptManual: 0 });
    const row = await submissionRow(manual.id);
    expect(row).toMatchObject({ assignment: 'auto', unmatchedReason: null });
    const [student] = await db.select().from(students).where(eq(students.id, row.studentId!));
    expect(student).toMatchObject({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
  });

  it('removes a Student left with no Submissions, with its Aliases, and keeps one with a Teacher Note', async () => {
    const form = await insertConfiguredForm();
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const orphan = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена', groupId: group.id });
    const noted = await insertStudent({ fullName: 'Петренко Іван', normalizedName: 'петренко іван', groupId: group.id });
    await db
      .insert(studentAliases)
      .values({ groupId: group.id, normalizedName: 'іваненко олена петрівна', studentId: orphan.id });
    await db.insert(teacherNotes).values({ studentId: noted.id, body: 'Нотатка' });
    // Under the new fields both Submissions belong to «Коваль Марія» in «КН-31».
    const alt = { fullName: 'Коваль Марія', group: 'КН-31' };
    await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21', alt), studentId: orphan.id });
    await insertSubmission({ formId: form.id, answers: answers('Петренко Іван', 'ІТ-21', alt), studentId: noted.id });

    const result = await updateIdentityFields(form.id, { ...CONFIG, fullNameQuestion: 'Студент', groupQuestion: 'Клас' });

    expect(result).toEqual({ total: 2, matched: 2, unmatched: 0, keptManual: 0, removedStudents: 1 });
    expect((await studentRows()).map((s) => s.fullName)).toEqual(['Коваль Марія', 'Петренко Іван']);
    expect(await db.select().from(studentAliases)).toEqual([]);
    const groupKeys = (await db.select().from(groups)).map((g) => g.normalizedName);
    expect(groupKeys).toHaveLength(2);
    expect(groupKeys).toEqual(expect.arrayContaining(['іт21', 'кн31']));
  });

  it('keeps a Group that is left with no Students', async () => {
    const form = await insertConfiguredForm();
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена', groupId: group.id });
    await insertSubmission({
      formId: form.id,
      answers: answers('Іваненко Олена', 'ІТ-21', { fullName: 'Іваненко Олена', group: 'КН-31' }),
      studentId: student.id,
    });

    const result = await updateIdentityFields(form.id, { ...CONFIG, groupQuestion: 'Клас' });

    expect(result.removedStudents).toBe(1);
    expect(await db.select().from(groups).where(eq(groups.id, group.id))).toHaveLength(1);
    expect(await db.select().from(students).where(eq(students.groupId, group.id))).toEqual([]);
  });

  it('matches Unmatched Submissions once the fields are set', async () => {
    const form = await insertConfiguredForm({ fullNameQuestion: null, groupQuestion: null });
    const first = await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21') });
    const second = await insertSubmission({ formId: form.id, answers: answers('  іваненко   олена ', 'IT 21') });
    const empty = await insertSubmission({ formId: form.id, answers: answers('', 'ІТ-21') });

    const result = await updateIdentityFields(form.id, CONFIG);

    expect(result).toEqual({ total: 3, matched: 2, unmatched: 1, keptManual: 0, removedStudents: 0 });
    const [student] = await studentRows();
    expect(await submissionRow(first.id)).toMatchObject({ studentId: student.id, assignment: 'auto', unmatchedReason: null });
    expect(await submissionRow(second.id)).toMatchObject({ studentId: student.id, assignment: 'auto' });
    expect(await submissionRow(empty.id)).toMatchObject({
      studentId: null,
      assignment: null,
      unmatchedReason: 'identity_answer_empty',
    });
    expect(await studentRows()).toHaveLength(1);
  });

  it('makes an automatically matched Submission Unmatched when the fields become unset', async () => {
    const form = await insertConfiguredForm();
    const student = await insertStudent();
    const sub = await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21'), studentId: student.id });

    const result = await updateIdentityFields(form.id, { ...CONFIG, groupQuestion: null });

    expect(result).toEqual({ total: 1, matched: 0, unmatched: 1, keptManual: 0, removedStudents: 1 });
    expect(await submissionRow(sub.id)).toMatchObject({
      studentId: null,
      assignment: null,
      unmatchedReason: 'identity_fields_unset',
    });
  });

  it('applies Student and Group Aliases', async () => {
    const form = await insertConfiguredForm({ fullNameQuestion: null, groupQuestion: null });
    const group = await insertGroup({ name: 'ІТ-22', normalizedName: 'іт22' });
    await db.insert(groupAliases).values({ normalizedName: 'іт21', groupId: group.id, displayName: 'ІТ-21' });
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена', groupId: group.id });
    await db
      .insert(studentAliases)
      .values({ groupId: group.id, normalizedName: 'іваненко олена петрівна', studentId: student.id });
    const byBoth = await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена Петрівна', 'IT 21') });
    const byGroup = await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21') });

    await updateIdentityFields(form.id, CONFIG);

    expect((await submissionRow(byBoth.id)).studentId).toBe(student.id);
    expect((await submissionRow(byGroup.id)).studentId).toBe(student.id);
    expect(await studentRows()).toHaveLength(1);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it('leaves Teacher Notes unchanged', async () => {
    const form = await insertConfiguredForm();
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const noteAt = new Date('2026-11-01T12:00:00.000Z');
    await db.insert(teacherNotes).values({ studentId: student.id, body: 'Сильна робота', updatedAt: noteAt });
    await insertSubmission({
      formId: form.id,
      answers: answers('Іваненко Олена', 'ІТ-21', { fullName: 'Коваль Марія', group: 'КН-31' }),
      studentId: student.id,
    });

    await updateIdentityFields(form.id, { ...CONFIG, fullNameQuestion: 'Студент', groupQuestion: 'Клас' });

    expect(await db.select().from(teacherNotes)).toEqual([
      { studentId: student.id, body: 'Сильна робота', updatedAt: noteAt },
    ]);
  });

  it('re-matches more Submissions than one bulk chunk', async () => {
    const form = await insertConfiguredForm({ fullNameQuestion: null, groupQuestion: null });
    await db.insert(submissions).values(
      Array.from({ length: 1201 }, (_, i) => ({
        formId: form.id,
        responseId: `bulk-${i}`,
        submittedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)),
        answers: answers(`Студент ${i % 7}`, 'ІТ-21'),
        assignment: null,
        unmatchedReason: 'identity_fields_unset' as const,
      })),
    );

    const result = await updateIdentityFields(form.id, CONFIG);

    expect(result).toEqual({ total: 1201, matched: 1201, unmatched: 0, keptManual: 0, removedStudents: 0 });
    const rows = await db.select().from(submissions).where(eq(submissions.formId, form.id));
    expect(rows.every((row) => row.studentId !== null && row.assignment === 'auto')).toBe(true);
    expect(await studentRows()).toHaveLength(7);
  });
});

describe('updateIdentityFields: Teacher-set flags', () => {
  it('marks only the Group field as Teacher-set when only the Group changed', async () => {
    const form = await insertConfiguredForm({ nameDetectedPartial: true });

    await updateIdentityFields(form.id, { ...CONFIG, groupQuestion: 'Клас' });

    expect(await formRow(form.id)).toMatchObject({
      ...CONFIG,
      groupQuestion: 'Клас',
      nameFieldManual: false,
      groupFieldManual: true,
      nameDetectedPartial: true,
    });
  });

  it('marks only the name field as Teacher-set and clears the partial warning when the name changed', async () => {
    const form = await insertConfiguredForm({ fullNameQuestion: 'Прізвище', nameDetectedPartial: true });

    await updateIdentityFields(form.id, {
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
    });

    expect(await formRow(form.id)).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
      nameFieldManual: true,
      groupFieldManual: false,
      nameDetectedPartial: false,
    });
  });

  it('keeps existing Teacher-set flags when nothing changed', async () => {
    const form = await insertConfiguredForm({ nameFieldManual: true });

    await updateIdentityFields(form.id, CONFIG);

    expect(await formRow(form.id)).toMatchObject({ nameFieldManual: true, groupFieldManual: false });
  });

  it('refuses an invalid config and changes nothing', async () => {
    const form = await insertConfiguredForm();
    await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21') });
    const before = await snapshot();

    await expect(updateIdentityFields(form.id, { ...CONFIG, groupQuestion: 'ПІБ' })).rejects.toThrow();

    expect(await snapshot()).toEqual(before);
  });
});

describe('resetIdentityFields', () => {
  it('detects every field again, also Teacher-set ones, clears the flags and re-matches', async () => {
    const form = await insertConfiguredForm({
      currentQuestions: ['Прізвище', "Ім'я", 'Група', 'Студент', 'Клас'],
      fullNameQuestion: 'Студент',
      groupQuestion: 'Клас',
      nameFieldManual: true,
      groupFieldManual: true,
    });
    const teacherSet = await insertStudent({ fullName: 'Коваль Марія', normalizedName: 'коваль марія' });
    const sub = await insertSubmission({
      formId: form.id,
      answers: [
        { q: 'Прізвище', a: 'Іваненко' },
        { q: "Ім'я", a: 'Олена' },
        { q: 'Група', a: 'ІТ-21' },
        { q: 'Студент', a: 'Коваль Марія' },
        { q: 'Клас', a: 'КН-31' },
      ],
      studentId: teacherSet.id,
      assignment: 'manual',
    });

    const result = await resetIdentityFields(form.id);

    expect(await formRow(form.id)).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
      nameFieldManual: false,
      groupFieldManual: false,
      nameDetectedPartial: false,
    });
    expect(result).toEqual({ total: 1, matched: 1, unmatched: 0, keptManual: 0, removedStudents: 1 });
    const row = await submissionRow(sub.id);
    expect(row.assignment).toBe('auto');
    const [student] = await studentRows();
    expect(student).toMatchObject({ id: row.studentId, fullName: 'Іваненко Олена' });
  });

  it('stores a partial name and leaves undetected fields unset', async () => {
    const form = await insertConfiguredForm({
      currentQuestions: ['Прізвище', 'Питання'],
      nameFieldManual: true,
      groupFieldManual: true,
    });
    const sub = await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21') });

    const result = await resetIdentityFields(form.id);

    expect(await formRow(form.id)).toMatchObject({
      nameMode: 'single',
      fullNameQuestion: 'Прізвище',
      surnameQuestion: null,
      firstNameQuestion: null,
      groupQuestion: null,
      nameFieldManual: false,
      groupFieldManual: false,
      nameDetectedPartial: true,
    });
    expect(result).toMatchObject({ total: 1, unmatched: 1 });
    expect(await submissionRow(sub.id)).toMatchObject({ unmatchedReason: 'identity_fields_unset' });
  });
});

describe('rematchFormNow and countUnmatchedFieldsUnset', () => {
  it('counts Unmatched Submissions with unset fields only once all fields are set, and re-matches them', async () => {
    const form = await insertConfiguredForm({ groupQuestion: null });
    await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21') });
    await insertSubmission({ formId: form.id, answers: answers('Петренко Іван', 'ІТ-21') });
    await insertSubmission({
      formId: form.id,
      answers: answers('', 'ІТ-21'),
      unmatchedReason: 'identity_answer_empty',
    });
    await insertSubmission({ answers: answers('Коваль Марія', 'ІТ-21') }); // another Form

    expect(await countUnmatchedFieldsUnset(form.id)).toBe(0);

    // Auto-detection later fills the Group field, as a Sync would.
    await db.update(forms).set({ groupQuestion: 'Група' }).where(eq(forms.id, form.id));
    expect(await countUnmatchedFieldsUnset(form.id)).toBe(2);

    const result = await rematchFormNow(form.id);

    expect(result).toEqual({ total: 3, matched: 2, unmatched: 1, keptManual: 0, removedStudents: 0 });
    expect(await countUnmatchedFieldsUnset(form.id)).toBe(0);
  });
});

describe('countFormSubmissions', () => {
  it('counts all Submissions of the Form, matched and Unmatched', async () => {
    const form = await insertConfiguredForm();
    const student = await insertStudent();
    await insertSubmission({ formId: form.id, studentId: student.id });
    await insertSubmission({ formId: form.id, studentId: student.id, assignment: 'manual' });
    await insertSubmission({ formId: form.id });
    await insertSubmission(); // another Form

    expect(await countFormSubmissions(form.id)).toBe(3);
    expect(await countFormSubmissions((await insertForm()).id)).toBe(0);
  });
});

describe('transaction boundary', () => {
  it('leaves the database unchanged when the re-match throws', async () => {
    const form = await insertConfiguredForm({ fullNameQuestion: null });
    const student = await insertStudent();
    await insertSubmission({ formId: form.id, answers: answers('Іваненко Олена', 'ІТ-21'), studentId: student.id });
    await insertSubmission({ formId: form.id, answers: answers('Петренко Іван', 'ІТ-21') });
    const before = await snapshot();

    let calls = 0;
    const original = IdentityResolver.prototype.resolveStudent;
    vi.spyOn(IdentityResolver.prototype, 'resolveStudent').mockImplementation(async function (
      this: IdentityResolver,
      ...args
    ) {
      calls += 1;
      if (calls === 2) throw new Error('resolver failure');
      return original.apply(this, args);
    });

    await expect(updateIdentityFields(form.id, CONFIG)).rejects.toThrow('resolver failure');

    expect(calls).toBe(2);
    expect(await snapshot()).toEqual(before);
  });
});

// ---------- Patronymic ----------

const SPLIT_QUESTIONS = ['Прізвище', "Ім'я", 'По батькові', 'Отчество', 'Інше прізвище', 'Група'];

/** Split name «Прізвище» + «Ім'я», no patronymic, Group «Група». */
const SPLIT_CONFIG = {
  nameMode: 'split',
  fullNameQuestion: null,
  surnameQuestion: 'Прізвище',
  firstNameQuestion: "Ім'я",
  patronymicQuestion: null,
  groupQuestion: 'Група',
} as const;

/** Answers to every question of SPLIT_QUESTIONS; the other surname defaults to the surname. */
function splitAnswers(
  surname: string,
  first: string,
  patronymic: string,
  group: string,
  alt: { patronymic?: string; surname?: string } = {},
): Answer[] {
  return [
    { q: 'Прізвище', a: surname },
    { q: "Ім'я", a: first },
    { q: 'По батькові', a: patronymic },
    { q: 'Отчество', a: alt.patronymic ?? '' },
    { q: 'Інше прізвище', a: alt.surname ?? surname },
    { q: 'Група', a: group },
  ];
}

async function insertSplitForm(overrides: Partial<typeof forms.$inferInsert> = {}) {
  return insertForm({ currentQuestions: SPLIT_QUESTIONS, ...SPLIT_CONFIG, ...overrides });
}

const minute = (m: number) => new Date(Date.UTC(2026, 10, 30, 10, m));

/** Displayed full names by identity key. */
async function displayedNames() {
  return Object.fromEntries((await studentRows()).map((s) => [s.normalizedName, s.fullName]));
}

/** Everything a patronymic-only change must keep: all but the Forms and the displayed full names. */
async function identitySnapshot() {
  const all = await snapshot();
  return {
    ...all,
    forms: undefined,
    students: all.students.map((student) => ({ ...student, fullName: undefined })),
  };
}

describe('updateIdentityFields: patronymic-only changes', () => {
  it('sets, changes and clears the patronymic without moving any Submission; only displayed names change', async () => {
    const form = await insertSplitForm();
    await insertSubmission({
      formId: form.id,
      submittedAt: minute(0),
      answers: splitAnswers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21', { patronymic: 'Петровна' }),
    });
    await insertSubmission({
      formId: form.id,
      submittedAt: minute(1),
      answers: splitAnswers('Коваль', 'Ірина', '', 'ІТ-21', { patronymic: 'Павловна' }),
    });
    await insertSubmission({
      formId: form.id,
      submittedAt: minute(0),
      answers: splitAnswers('Петренко', 'Іван', 'Олегович', 'ІТ-21'),
    });
    await insertSubmission({ formId: form.id, answers: splitAnswers('', 'Олена', 'Іванівна', 'ІТ-21') });
    await rematchFormNow(form.id);

    const [group] = await db.select().from(groups);
    const [koval, petrenko] = await studentRows();
    await db.insert(groupAliases).values({ normalizedName: 'іт21стара', groupId: group.id, displayName: 'ІТ-21 стара' });
    await db
      .insert(studentAliases)
      .values({ groupId: group.id, normalizedName: 'коваль ірина петрівна', studentId: koval.id });
    await db.insert(teacherNotes).values({ studentId: petrenko.id, body: 'Нотатка' });
    const before = await identitySnapshot();
    expect(await displayedNames()).toEqual({ 'коваль ірина': 'Коваль Ірина', 'петренко іван': 'Петренко Іван' });

    // Set: the most recent Submission with a «По батькові» Answer.
    const set = await updateIdentityFields(form.id, { ...SPLIT_CONFIG, patronymicQuestion: 'По батькові' });
    expect(set).toEqual({ total: 4, matched: 3, unmatched: 1, keptManual: 0, removedStudents: 0 });
    expect(await identitySnapshot()).toEqual(before);
    expect(await displayedNames()).toEqual({
      'коваль ірина': 'Коваль Ірина Петрівна',
      'петренко іван': 'Петренко Іван Олегович',
    });

    // Change: now the «Отчество» Answers count.
    await updateIdentityFields(form.id, { ...SPLIT_CONFIG, patronymicQuestion: 'Отчество' });
    expect(await identitySnapshot()).toEqual(before);
    expect(await displayedNames()).toEqual({
      'коваль ірина': 'Коваль Ірина Павловна',
      'петренко іван': 'Петренко Іван',
    });

    // Clear: back to the base full names.
    await updateIdentityFields(form.id, SPLIT_CONFIG);
    expect(await identitySnapshot()).toEqual(before);
    expect(await displayedNames()).toEqual({ 'коваль ірина': 'Коваль Ірина', 'петренко іван': 'Петренко Іван' });
    expect((await studentRows()).map((s) => s.baseFullName)).toEqual(['Коваль Ірина', 'Петренко Іван']);
  });

  it('keeps a readable hand-assigned Submission manual and an Unmatched one with unset fields Unmatched', async () => {
    const form = await insertSplitForm();
    const other = await insertStudent({
      fullName: 'Петренко Іван',
      baseFullName: 'Петренко Іван',
      normalizedName: 'петренко іван',
    });
    const manual = await insertSubmission({
      formId: form.id,
      answers: splitAnswers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21'),
      studentId: other.id,
      assignment: 'manual',
    });
    const unmatched = await insertSubmission({
      formId: form.id,
      answers: splitAnswers('Бондар', 'Олена', 'Іванівна', 'ІТ-21'),
    });
    const before = await identitySnapshot();

    const result = await updateIdentityFields(form.id, { ...SPLIT_CONFIG, patronymicQuestion: 'По батькові' });

    expect(result).toEqual({ total: 2, matched: 1, unmatched: 1, keptManual: 0, removedStudents: 0 });
    expect(await identitySnapshot()).toEqual(before);
    expect(await submissionRow(manual.id)).toMatchObject({ studentId: other.id, assignment: 'manual' });
    expect(await submissionRow(unmatched.id)).toMatchObject({
      studentId: null,
      assignment: null,
      unmatchedReason: 'identity_fields_unset',
    });
    // The hand-assigned Submission reaches the Student under another key, so it gives no name.
    expect((await studentRows()).map((s) => s.fullName)).toEqual(['Петренко Іван']);
  });

  it('marks the name field as Teacher-set when only the patronymic changed', async () => {
    const form = await insertSplitForm({ nameDetectedPartial: true });

    await updateIdentityFields(form.id, { ...SPLIT_CONFIG, patronymicQuestion: 'По батькові' });

    expect(await formRow(form.id)).toMatchObject({
      ...SPLIT_CONFIG,
      patronymicQuestion: 'По батькові',
      nameFieldManual: true,
      groupFieldManual: false,
      nameDetectedPartial: false,
    });
  });
});

describe('updateIdentityFields: full re-match and displayed names', () => {
  it('recomputes the names of Students assigned before and after, also one kept only by a Teacher Note', async () => {
    const form = await insertSplitForm({ patronymicQuestion: 'По батькові' });
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const koval = await insertStudent({
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
      groupId: group.id,
    });
    await db.insert(teacherNotes).values({ studentId: koval.id, body: 'Нотатка' });
    // A stale name: its Submission has a patronymic that the name does not show yet.
    const petrenko = await insertStudent({
      fullName: 'Петренко Іван',
      baseFullName: 'Петренко Іван',
      normalizedName: 'петренко іван',
      groupId: group.id,
    });
    const moved = await insertSubmission({
      formId: form.id,
      answers: splitAnswers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21', { surname: 'Бондар' }),
      studentId: koval.id,
    });
    await insertSubmission({
      formId: form.id,
      answers: splitAnswers('Петренко', 'Іван', 'Олегович', 'ІТ-21'),
      studentId: petrenko.id,
    });

    const result = await updateIdentityFields(form.id, {
      ...SPLIT_CONFIG,
      surnameQuestion: 'Інше прізвище',
      patronymicQuestion: 'По батькові',
    });

    expect(result).toEqual({ total: 2, matched: 2, unmatched: 0, keptManual: 0, removedStudents: 0 });
    const rows = await studentRows();
    expect(rows.map((s) => [s.normalizedName, s.fullName, s.baseFullName])).toEqual([
      ['бондар ірина', 'Бондар Ірина Петрівна', 'Бондар Ірина'],
      ['коваль ірина', 'Коваль Ірина', 'Коваль Ірина'],
      ['петренко іван', 'Петренко Іван Олегович', 'Петренко Іван'],
    ]);
    const bondar = rows.find((s) => s.normalizedName === 'бондар ірина')!;
    expect(await submissionRow(moved.id)).toMatchObject({ studentId: bondar.id, assignment: 'auto' });
  });
});

describe('resetIdentityFields: patronymic', () => {
  it('clears a Teacher-set field, detects the patronymic and recomputes the displayed names', async () => {
    const form = await insertSplitForm({
      currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
      groupQuestion: null,
      nameFieldManual: true,
    });
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({
      fullName: 'Коваль Ірина',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
      groupId: group.id,
    });
    const sub = await insertSubmission({
      formId: form.id,
      answers: [
        { q: 'Прізвище', a: 'Коваль' },
        { q: "Ім'я", a: 'Ірина' },
        { q: 'По батькові', a: 'Петрівна' },
        { q: 'Група', a: 'ІТ-21' },
      ],
      studentId: student.id,
    });

    const result = await resetIdentityFields(form.id);

    expect(await formRow(form.id)).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      patronymicQuestion: 'По батькові',
      groupQuestion: 'Група',
      nameFieldManual: false,
      groupFieldManual: false,
      nameDetectedPartial: false,
    });
    expect(result).toEqual({ total: 1, matched: 1, unmatched: 0, keptManual: 0, removedStudents: 0 });
    expect(await submissionRow(sub.id)).toMatchObject({ studentId: student.id, assignment: 'auto' });
    expect(await studentRows()).toEqual([
      expect.objectContaining({ id: student.id, fullName: 'Коваль Ірина Петрівна', baseFullName: 'Коваль Ірина' }),
    ]);
  });
});

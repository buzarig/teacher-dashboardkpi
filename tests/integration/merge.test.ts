import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { studentAliases, students, submissions, teacherNotes } from '@/lib/db/schema';
import { MergeError, mergeStudentsLocked, previewMerge } from '@/lib/services/merge';
import { ingestBatch } from '@/lib/services/sync';
import type { PostBody } from '@/lib/sync/syncContract';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const GOOGLE_FORM_ID = 'MMMMMMMMMMMMMMMMMMMMMMMMm';

function batch(items: { responseId: string; submittedAt: string; name: string }[]): PostBody {
  return {
    formId: GOOGLE_FORM_ID,
    title: 'Лабораторна робота 4',
    questions: ['ПІБ', 'Група', 'Робота'],
    submissions: items.map((item) => ({
      responseId: item.responseId,
      submittedAt: item.submittedAt,
      answers: [
        { q: 'ПІБ', a: item.name },
        { q: 'Група', a: 'ІТ-21' },
        { q: 'Робота', a: 'Звіт' },
      ],
    })),
  };
}

async function studentRow(id: string) {
  const [row] = await db.select().from(students).where(eq(students.id, id));
  return row;
}

async function submissionsOf(studentId: string) {
  return db
    .select({ id: submissions.id, assignment: submissions.assignment })
    .from(submissions)
    .where(eq(submissions.studentId, studentId));
}

async function aliasesOf(studentId: string) {
  return db
    .select({
      groupId: studentAliases.groupId,
      normalizedName: studentAliases.normalizedName,
      displayName: studentAliases.displayName,
    })
    .from(studentAliases)
    .where(eq(studentAliases.studentId, studentId));
}

async function noteRows() {
  return db.select({ studentId: teacherNotes.studentId, body: teacherNotes.body }).from(teacherNotes);
}

/** The code of the MergeError that `promise` rejects with. */
async function refusalCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(MergeError);
  return (error as MergeError).code;
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('mergeStudents', () => {
  it('moves all Submissions, removes the source and keeps the target name and Group', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const source = await insertStudent({ groupId: group.id, fullName: 'Олена Іваненко', normalizedName: 'олена іваненко' });
    const target = await insertStudent({ groupId: group.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const form = await insertForm();
    const auto = await insertSubmission({ formId: form.id, studentId: source.id });
    const manual = await insertSubmission({ formId: form.id, studentId: source.id, assignment: 'manual' });
    const own = await insertSubmission({ formId: form.id, studentId: target.id });

    await mergeStudentsLocked(source.id, target.id);

    expect(await studentRow(source.id)).toBeUndefined();
    expect(await studentRow(target.id)).toMatchObject({
      fullName: 'Іваненко Олена',
      normalizedName: 'іваненко олена',
      groupId: group.id,
    });
    const moved = await submissionsOf(target.id);
    expect(moved).toHaveLength(3);
    expect(moved).toEqual(
      expect.arrayContaining([
        { id: auto.id, assignment: 'auto' },
        { id: manual.id, assignment: 'manual' },
        { id: own.id, assignment: 'auto' },
      ]),
    );
  });

  it('records the source identity as an Alias and moves the source Aliases unchanged', async () => {
    const group = await insertGroup();
    const otherGroup = await insertGroup();
    const source = await insertStudent({ groupId: group.id, fullName: 'Олена Іваненко', normalizedName: 'олена іваненко' });
    const target = await insertStudent({ groupId: group.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    await db.insert(studentAliases).values([
      { groupId: group.id, normalizedName: 'иваненко олена', studentId: source.id, displayName: 'Иваненко Олена' },
      { groupId: otherGroup.id, normalizedName: 'іваненко олена', studentId: source.id, displayName: null },
    ]);

    await mergeStudentsLocked(source.id, target.id);

    expect(await aliasesOf(source.id)).toEqual([]);
    const aliases = await aliasesOf(target.id);
    expect(aliases).toHaveLength(3);
    expect(aliases).toEqual(
      expect.arrayContaining([
        { groupId: group.id, normalizedName: 'олена іваненко', displayName: 'Олена Іваненко' },
        { groupId: group.id, normalizedName: 'иваненко олена', displayName: 'Иваненко Олена' },
        { groupId: otherGroup.id, normalizedName: 'іваненко олена', displayName: null },
      ]),
    );
  });

  it('lets a later Sync with the source spelling reach the target', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });
    const first = await ingestBatch(
      batch([
        { responseId: 'r-1', submittedAt: '2026-11-20T10:00:00.000Z', name: 'Іваненко Олена' },
        { responseId: 'r-2', submittedAt: '2026-11-20T11:00:00.000Z', name: 'Олена Іваненко' },
      ]),
      null,
    );
    expect(first.status).toBe('ok');
    const [target] = await db.select().from(students).where(eq(students.normalizedName, 'іваненко олена'));
    const [source] = await db.select().from(students).where(eq(students.normalizedName, 'олена іваненко'));
    expect(target).toBeDefined();
    expect(source).toBeDefined();

    await mergeStudentsLocked(source.id, target.id);
    await assertAliasInvariant(db);

    const later = await ingestBatch(
      batch([{ responseId: 'r-3', submittedAt: '2026-11-21T10:00:00.000Z', name: 'олена   іваненко' }]),
      null,
    );
    expect(later).toMatchObject({ status: 'ok', response: { inserted: 1 } });

    const [{ studentId }] = await db
      .select({ studentId: submissions.studentId })
      .from(submissions)
      .where(eq(submissions.responseId, 'r-3'));
    expect(studentId).toBe(target.id);
    expect(await db.select({ id: students.id }).from(students)).toEqual([{ id: target.id }]);
    expect(await submissionsOf(target.id)).toHaveLength(3);
  });

  it('joins both Teacher Notes on the target with a blank line', async () => {
    const source = await insertStudent();
    const target = await insertStudent();
    await db.insert(teacherNotes).values([
      { studentId: target.id, body: 'Нотатка цілі' },
      { studentId: source.id, body: 'Нотатка джерела' },
    ]);

    await mergeStudentsLocked(source.id, target.id);

    expect(await noteRows()).toEqual([{ studentId: target.id, body: 'Нотатка цілі\n\nНотатка джерела' }]);
  });

  it('moves the source Teacher Note when the target has none', async () => {
    const source = await insertStudent();
    const target = await insertStudent();
    await db.insert(teacherNotes).values({ studentId: source.id, body: 'Лише джерело' });

    await mergeStudentsLocked(source.id, target.id);

    expect(await noteRows()).toEqual([{ studentId: target.id, body: 'Лише джерело' }]);
  });

  it('keeps the target Teacher Note when the source has none', async () => {
    const source = await insertStudent();
    const target = await insertStudent();
    await db.insert(teacherNotes).values({ studentId: target.id, body: 'Лише ціль' });

    await mergeStudentsLocked(source.id, target.id);

    expect(await noteRows()).toEqual([{ studentId: target.id, body: 'Лише ціль' }]);
  });

  it('refuses the same Student and changes nothing', async () => {
    const student = await insertStudent();
    await insertSubmission({ studentId: student.id });

    expect(await refusalCode(mergeStudentsLocked(student.id, student.id))).toBe('merge.errors.sameStudent');

    expect(await studentRow(student.id)).toBeDefined();
    expect(await submissionsOf(student.id)).toHaveLength(1);
    expect(await aliasesOf(student.id)).toEqual([]);
  });

  it('refuses a Student that is gone as stale', async () => {
    const source = await insertStudent();
    const target = await insertStudent();
    await insertSubmission({ studentId: source.id });
    await db.delete(students).where(eq(students.id, target.id));

    expect(await refusalCode(mergeStudentsLocked(source.id, target.id))).toBe('merge.errors.stale');

    expect(await studentRow(source.id)).toBeDefined();
    expect(await submissionsOf(source.id)).toHaveLength(1);
  });

  it('merges across different Groups, scoping the Alias by the source Group', async () => {
    const oldGroup = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const newGroup = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const source = await insertStudent({ groupId: oldGroup.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const target = await insertStudent({ groupId: newGroup.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const sub = await insertSubmission({ studentId: source.id });

    await mergeStudentsLocked(source.id, target.id);

    expect(await studentRow(source.id)).toBeUndefined();
    expect(await studentRow(target.id)).toMatchObject({ groupId: newGroup.id, fullName: 'Іваненко Олена' });
    expect(await submissionsOf(target.id)).toEqual([{ id: sub.id, assignment: 'auto' }]);
    expect(await aliasesOf(target.id)).toEqual([
      { groupId: oldGroup.id, normalizedName: 'іваненко олена', displayName: 'Іваненко Олена' },
    ]);
  });
});

describe('previewMerge', () => {
  it('returns both Students and the number of Submissions that move', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const source = await insertStudent({ groupId: group.id, fullName: 'Олена Іваненко', normalizedName: 'олена іваненко' });
    const target = await insertStudent({ groupId: group.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    await insertSubmission({ studentId: source.id });
    await insertSubmission({ studentId: source.id });
    await insertSubmission({ studentId: target.id });

    expect(await previewMerge(source.id, target.id)).toEqual({
      source: { id: source.id, fullName: 'Олена Іваненко', groupName: 'ІТ-21' },
      target: { id: target.id, fullName: 'Іваненко Олена', groupName: 'ІТ-21' },
      submissionsMoved: 2,
    });
    // Read-only.
    expect(await studentRow(source.id)).toBeDefined();
  });

  it('counts zero for a source without Submissions', async () => {
    const source = await insertStudent();
    const target = await insertStudent();

    expect((await previewMerge(source.id, target.id)).submissionsMoved).toBe(0);
  });

  it('refuses the same Student', async () => {
    const student = await insertStudent();

    expect(await refusalCode(previewMerge(student.id, student.id))).toBe('merge.errors.sameStudent');
  });

  it('reports a missing Student as stale', async () => {
    const source = await insertStudent();

    expect(await refusalCode(previewMerge(source.id, '9b2d1c4e-0000-4000-8000-000000000000'))).toBe(
      'merge.errors.stale',
    );
  });
});

describe('mergeStudents with displayed full names', () => {
  const split = {
    currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
    nameMode: 'split' as const,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: 'По батькові',
    groupQuestion: 'Група',
  };

  function answers(surname: string, first: string, patronymic: string | null, group: string) {
    return [
      { q: 'Прізвище', a: surname },
      { q: "Ім'я", a: first },
      ...(patronymic === null ? [] : [{ q: 'По батькові', a: patronymic }]),
      { q: 'Група', a: group },
    ];
  }

  it('keeps the target name when the source has no Submissions with a patronymic', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const source = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const target = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Ковальова Ірина',
      normalizedName: 'ковальова ірина',
    });
    await insertSubmission({
      formId: form.id,
      studentId: source.id,
      submittedAt: new Date('2026-11-02T10:00:00.000Z'),
      answers: answers('Коваль', 'Ірина', null, 'ІТ-21'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: target.id,
      submittedAt: new Date('2026-11-01T10:00:00.000Z'),
      answers: answers('Ковальова', 'Ірина', 'Петрівна', 'ІТ-21'),
    });

    await mergeStudentsLocked(source.id, target.id);

    expect(await studentRow(target.id)).toMatchObject({
      fullName: 'Ковальова Ірина Петрівна',
      normalizedName: 'ковальова ірина',
    });
    expect(await aliasesOf(target.id)).toEqual([
      { groupId: group.id, normalizedName: 'коваль ірина', displayName: 'Коваль Ірина' },
    ]);
  });

  it('keeps the target name when the source has the same key in another Group (F2)', async () => {
    const targetGroup = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const sourceGroup = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const form = await insertForm(split);
    const source = await insertStudent({
      groupId: sourceGroup.id,
      fullName: 'Коваль Ірина Олегівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const target = await insertStudent({
      groupId: targetGroup.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    await insertSubmission({
      formId: form.id,
      studentId: source.id,
      submittedAt: new Date('2026-11-02T10:00:00.000Z'),
      answers: answers('Коваль', 'Ірина', 'Олегівна', 'ІТ-31'),
    });
    await insertSubmission({
      formId: form.id,
      studentId: target.id,
      submittedAt: new Date('2026-11-01T10:00:00.000Z'),
      answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21'),
    });

    await mergeStudentsLocked(source.id, target.id);

    expect(await studentRow(target.id)).toMatchObject({ fullName: 'Коваль Ірина Петрівна', groupId: targetGroup.id });
    expect(await submissionsOf(target.id)).toHaveLength(2);
  });

  it('stores the source identity key and its displayed name in the Alias', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const source = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const target = await insertStudent({
      groupId: group.id,
      fullName: 'Ковальова Ірина',
      baseFullName: 'Ковальова Ірина',
      normalizedName: 'ковальова ірина',
    });
    await insertSubmission({
      formId: form.id,
      studentId: source.id,
      answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21'),
    });

    await mergeStudentsLocked(source.id, target.id);

    expect(await aliasesOf(target.id)).toEqual([
      { groupId: group.id, normalizedName: 'коваль ірина', displayName: 'Коваль Ірина Петрівна' },
    ]);
    expect(await studentRow(target.id)).toMatchObject({ fullName: 'Ковальова Ірина' });
  });
});

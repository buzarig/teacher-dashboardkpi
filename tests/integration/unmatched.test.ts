import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { groupAliases, groups, studentAliases, students, submissions } from '@/lib/db/schema';
import { assignByIdentity, assignToStudent, listUnmatched } from '@/lib/services/unmatched';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

async function submissionRow(id: string) {
  const [row] = await db
    .select({
      studentId: submissions.studentId,
      assignment: submissions.assignment,
      unmatchedReason: submissions.unmatchedReason,
    })
    .from(submissions)
    .where(eq(submissions.id, id));
  return row;
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('listUnmatched', () => {
  it('lists only Unmatched Submissions, newest first, with the Form title, reason and Answers', async () => {
    const form = await insertForm({ title: 'Анкета' });
    const student = await insertStudent();
    const older = await insertSubmission({
      formId: form.id,
      submittedAt: new Date('2026-10-01T08:00:00.000Z'),
      answers: [{ q: 'Питання', a: 'Відповідь' }],
    });
    const newer = await insertSubmission({
      formId: form.id,
      submittedAt: new Date('2026-10-02T08:00:00.000Z'),
      unmatchedReason: 'identity_answer_empty',
    });
    await insertSubmission({ formId: form.id, studentId: student.id, submittedAt: new Date('2026-10-03T08:00:00.000Z') });

    const list = await listUnmatched();

    expect(list.map((s) => s.id)).toEqual([newer.id, older.id]);
    expect(list[1]).toEqual({
      id: older.id,
      formTitle: 'Анкета',
      submittedAt: new Date('2026-10-01T08:00:00.000Z'),
      unmatchedReason: 'identity_fields_unset',
      answers: [{ q: 'Питання', a: 'Відповідь' }],
    });
    expect(list[0].unmatchedReason).toBe('identity_answer_empty');
  });
});

describe('assignToStudent', () => {
  it('assigns the Submission to the Student by hand and removes it from the list', async () => {
    const student = await insertStudent();
    const sub = await insertSubmission();

    expect(await assignToStudent(sub.id, student.id)).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toEqual({ studentId: student.id, assignment: 'manual', unmatchedReason: null });
    expect(await listUnmatched()).toEqual([]);
  });

  it('refuses an already assigned Submission as stale', async () => {
    const owner = await insertStudent();
    const other = await insertStudent();
    const sub = await insertSubmission({ studentId: owner.id });

    expect(await assignToStudent(sub.id, other.id)).toEqual({ ok: false, code: 'stale' });
    expect(await submissionRow(sub.id)).toEqual({ studentId: owner.id, assignment: 'auto', unmatchedReason: null });
  });

  it('refuses a Student that is gone as stale', async () => {
    const student = await insertStudent();
    const sub = await insertSubmission();
    await db.delete(students).where(eq(students.id, student.id));

    expect(await assignToStudent(sub.id, student.id)).toEqual({ ok: false, code: 'stale' });
    expect(await submissionRow(sub.id)).toMatchObject({ studentId: null, assignment: null });
  });
});

describe('assignByIdentity', () => {
  it('matches an existing Student by own normalized name and Group', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({ fullName: 'Сем’ян Олена', normalizedName: "сем'ян олена", groupId: group.id });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, "  сем'ян   ОЛЕНА ", 'IT 21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toEqual({ studentId: student.id, assignment: 'manual', unmatchedReason: null });
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await listUnmatched()).toEqual([]);
  });

  it('matches an existing Student via a Student Alias', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const owner = await insertStudent({ fullName: 'Коваленко Олена', normalizedName: 'коваленко олена', groupId: group.id });
    await db.insert(studentAliases).values({
      groupId: group.id,
      normalizedName: 'коваленко олена петрівна',
      studentId: owner.id,
      displayName: 'Коваленко Олена Петрівна',
    });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, 'Коваленко Олена Петрівна', 'ІТ-21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toEqual({ studentId: owner.id, assignment: 'manual', unmatchedReason: null });
    expect(await db.select().from(students)).toHaveLength(1);
  });

  it('matches an existing Student via a Group Alias', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await db.insert(groupAliases).values({ normalizedName: 'іт21а', groupId: group.id, displayName: 'ІТ-21а' });
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена', groupId: group.id });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, 'Іваненко Олена', 'IT-21a')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toEqual({ studentId: student.id, assignment: 'manual', unmatchedReason: null });
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it('creates the Student and the Group when nothing matches', async () => {
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, '  Петренко   Іван ', ' КН  31 ')).toEqual({ ok: true });

    const [student] = await db.select().from(students);
    expect(student).toMatchObject({ fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    const [group] = await db.select().from(groups).where(eq(groups.id, student.groupId));
    expect(group).toMatchObject({ name: 'КН 31', normalizedName: 'кн31' });
    expect(await submissionRow(sub.id)).toEqual({ studentId: student.id, assignment: 'manual', unmatchedReason: null });
  });

  it('refuses typed values that are empty after normalization', async () => {
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, '   ', 'ІТ-21')).toEqual({ ok: false, code: 'unmatched.emptyIdentity' });
    expect(await assignByIdentity(sub.id, 'Петренко Іван', ' - ')).toEqual({
      ok: false,
      code: 'unmatched.emptyIdentity',
    });

    expect(await submissionRow(sub.id)).toMatchObject({ studentId: null, assignment: null });
    expect(await db.select().from(students)).toEqual([]);
    expect(await db.select().from(groups)).toEqual([]);
  });

  it('refuses an already assigned Submission as stale and creates nothing', async () => {
    const owner = await insertStudent();
    const sub = await insertSubmission({ studentId: owner.id });

    expect(await assignByIdentity(sub.id, 'Петренко Іван', 'КН-31')).toEqual({ ok: false, code: 'stale' });

    expect(await submissionRow(sub.id)).toEqual({ studentId: owner.id, assignment: 'auto', unmatchedReason: null });
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await db.select().from(groups)).toHaveLength(1);
  });
});

describe('assignByIdentity and assignToStudent with displayed full names', () => {
  const split = {
    currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
    nameMode: 'split' as const,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: 'По батькові',
    groupQuestion: 'Група',
  };

  function answers(surname: string, first: string, patronymic: string, group: string) {
    return [
      { q: 'Прізвище', a: surname },
      { q: "Ім'я", a: first },
      { q: 'По батькові', a: patronymic },
      { q: 'Група', a: group },
    ];
  }

  async function studentRow(id: string) {
    const [row] = await db.select().from(students).where(eq(students.id, id));
    return row;
  }

  it('finds the split-mode Student whose displayed name equals the typed name', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const form = await insertForm(split);
    await insertSubmission({ formId: form.id, studentId: student.id, answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21') });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, ' коваль  Ірина ПЕТРІВНА', 'ІТ-21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toEqual({ studentId: student.id, assignment: 'manual', unmatchedReason: null });
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await studentRow(student.id)).toMatchObject({
      fullName: 'Коваль Ірина Петрівна',
      normalizedName: 'коваль ірина',
    });
  });

  it('prefers a Student with the typed identity key over a displayed-name match', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
      createdAt: new Date('2026-09-01T10:00:00.000Z'),
    });
    const byKey = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина Петрівна',
      normalizedName: 'коваль ірина петрівна',
      createdAt: new Date('2026-10-01T10:00:00.000Z'),
    });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, 'Коваль Ірина Петрівна', 'ІТ-21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toMatchObject({ studentId: byKey.id });
    expect(await db.select().from(students)).toHaveLength(2);
  });

  it('takes the oldest Student when two displayed names match', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
      createdAt: new Date('2026-10-01T10:00:00.000Z'),
    });
    const older = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль  Ірина Петрівна',
      baseFullName: 'Ірина Коваль',
      normalizedName: 'ірина коваль',
      createdAt: new Date('2026-09-01T10:00:00.000Z'),
    });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, 'Коваль Ірина Петрівна', 'ІТ-21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toMatchObject({ studentId: older.id });
    expect(await db.select().from(students)).toHaveLength(2);
  });

  it('creates the Student with the typed name as full and base name when nothing matches', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const sub = await insertSubmission();

    expect(await assignByIdentity(sub.id, 'Коваль Ірина Олегівна', 'ІТ-21')).toEqual({ ok: true });

    const [created] = await db.select().from(students).where(eq(students.normalizedName, 'коваль ірина олегівна'));
    expect(created).toMatchObject({
      groupId: group.id,
      fullName: 'Коваль Ірина Олегівна',
      baseFullName: 'Коваль Ірина Олегівна',
    });
    expect(await submissionRow(sub.id)).toMatchObject({ studentId: created.id });
  });

  it("recomputes the assigned Student's displayed name", async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const student = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const sub = await insertSubmission({ formId: form.id, answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21') });

    expect(await assignByIdentity(sub.id, 'Коваль Ірина', 'ІТ-21')).toEqual({ ok: true });

    expect(await submissionRow(sub.id)).toMatchObject({ studentId: student.id, assignment: 'manual' });
    expect(await studentRow(student.id)).toMatchObject({ fullName: 'Коваль Ірина Петрівна' });
  });

  it("assignToStudent recomputes the Student's displayed name", async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const student = await insertStudent({
      groupId: group.id,
      fullName: 'Коваль Ірина',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const sub = await insertSubmission({ formId: form.id, answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21') });

    expect(await assignToStudent(sub.id, student.id)).toEqual({ ok: true });

    expect(await studentRow(student.id)).toMatchObject({ fullName: 'Коваль Ірина Петрівна' });
  });
});

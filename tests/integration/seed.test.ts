import { and, count, eq, isNull } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { forms, groups, students, submissions, teacherNotes } from '@/lib/db/schema';
import { Q, SEED_DATA } from '../../scripts/seed/data';
import { generateSeedSubmissions } from '../../scripts/seed/generate';
import { reseed } from '../../scripts/seed/index';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

afterEach(async () => {
  await assertAliasInvariant(db);
});

/** Row counts of every table the seed writes. */
async function rowCounts() {
  const n = async (table: typeof groups | typeof students | typeof submissions | typeof forms | typeof teacherNotes) =>
    (await db.select({ n: count() }).from(table))[0].n;
  return {
    groups: await n(groups),
    students: await n(students),
    submissions: await n(submissions),
    forms: await n(forms),
    teacherNotes: await n(teacherNotes),
  };
}

async function studentByName(fullName: string) {
  const [row] = await db.select().from(students).where(eq(students.fullName, fullName));
  return row;
}

describe('reseed', () => {
  it('fills the database with the demo dataset', async () => {
    const summary = await reseed();

    const groupRows = await db.select().from(groups);
    expect(groupRows.map((g) => g.name).sort()).toEqual(['ІТ-21', 'ІТ-22', 'КН-31']);
    expect(groupRows.every((g) => g.isSeed)).toBe(true);

    const studentRows = await db.select().from(students);
    expect(studentRows.length).toBeGreaterThanOrEqual(55);
    expect(studentRows.length).toBeLessThanOrEqual(65);
    expect(studentRows.every((s) => s.isSeed)).toBe(true);

    const perStudent = await db
      .select({ studentId: submissions.studentId, n: count() })
      .from(submissions)
      .groupBy(submissions.studentId);
    expect(perStudent.filter((r) => r.studentId !== null && r.n > 1).length).toBeGreaterThanOrEqual(5);

    const unmatched = await db.select().from(submissions).where(isNull(submissions.studentId));
    expect(unmatched.length).toBeGreaterThanOrEqual(2);
    expect(unmatched.every((s) => s.unmatchedReason === 'identity_answer_empty')).toBe(true);

    // The question set changed over time: older Submissions lack the newer questions.
    const submissionRows = await db.select().from(submissions).orderBy(submissions.submittedAt);
    const hasRepository = (s: (typeof submissionRows)[number]) => s.answers.some((a) => a.q === Q.repository);
    expect(hasRepository(submissionRows[0])).toBe(false);
    expect(hasRepository(submissionRows[submissionRows.length - 1])).toBe(true);
    expect(submissionRows.every((s) => s.isSeed && s.responseId.startsWith('seed:'))).toBe(true);

    const [form] = await db.select().from(forms);
    expect(form).toMatchObject({
      googleFormId: 'seed-demo-form',
      title: 'Лабораторні роботи (демо)',
      connected: false,
      isSeed: true,
      fullNameQuestion: Q.fullName,
      groupQuestion: Q.group,
      nameFieldManual: true,
      groupFieldManual: true,
    });

    // Typo duplicates are separate Students in the same Group, ready for a Merge.
    for (const pair of SEED_DATA.typoPairs) {
      const base = await studentByName(pair.base.fullName);
      const variant = await studentByName(pair.variant);
      expect(variant.id).not.toBe(base.id);
      expect(variant.groupId).toBe(base.groupId);
    }

    expect(await db.select().from(teacherNotes)).toHaveLength(3);
    expect(summary).toEqual({
      groups: 3,
      students: studentRows.length,
      submissions: submissionRows.length,
      unmatched: unmatched.length,
      teacherNotes: 3,
    });
  });

  it('writes every base identity with a patronymic that matches the gender', () => {
    const suffixes = { m: ['ович', 'евич'], f: ['івна', 'ївна'] };
    const identities = [...SEED_DATA.students, ...SEED_DATA.typoPairs.map((pair) => pair.base)];
    for (const identity of identities) {
      const words = identity.fullName.split(' ');
      expect(words.length, identity.fullName).toBeGreaterThanOrEqual(3);
      const patronymic = words[words.length - 1];
      expect(
        suffixes[identity.gender].some((suffix) => patronymic.endsWith(suffix)),
        identity.fullName,
      ).toBe(true);
    }
  });

  it('seeds a long full name and a pair that differs only by the patronymic', async () => {
    await reseed();
    const longName = 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна';
    expect(longName).toHaveLength(56);
    expect(SEED_DATA.students.some((s) => s.fullName.length >= 45)).toBe(true);
    expect(await studentByName(longName)).toBeDefined();

    expect(SEED_DATA.typoPairs.length).toBeGreaterThanOrEqual(3);
    const withPatronymic = await studentByName('Ткаченко Ірина Петрівна');
    const withoutPatronymic = await studentByName('Ткаченко Ірина');
    expect(withPatronymic).toBeDefined();
    expect(withoutPatronymic).toBeDefined();
    expect(withoutPatronymic.id).not.toBe(withPatronymic.id);
    expect(withoutPatronymic.groupId).toBe(withPatronymic.groupId);
  });

  it('stores the full name of every seed Student as its base full name', async () => {
    await reseed();
    const studentRows = await db.select().from(students);
    expect(studentRows.length).toBeGreaterThan(0);
    for (const student of studentRows) expect(student.baseFullName).toBe(student.fullName);
  });

  it('replaces the seed data on a re-run instead of adding a second copy', async () => {
    await reseed();
    const first = await rowCounts();
    await reseed();
    expect(await rowCounts()).toEqual(first);
  });

  it('generates identical Submissions on every call', () => {
    expect(generateSeedSubmissions(SEED_DATA)).toEqual(generateSeedSubmissions(SEED_DATA));
  });

  it('leaves non-seed Students, Groups and Submissions untouched', async () => {
    await reseed();
    const group = await insertGroup({ name: 'ПЗ-41', normalizedName: 'пз41' });
    const student = await insertStudent({ fullName: 'Гнатюк Ольга', normalizedName: 'гнатюк ольга', groupId: group.id });
    const submission = await insertSubmission({ studentId: student.id });

    await reseed();

    expect(await db.select().from(groups).where(eq(groups.id, group.id))).toEqual([group]);
    expect(await db.select().from(students).where(eq(students.id, student.id))).toEqual([student]);
    expect(await db.select().from(submissions).where(eq(submissions.id, submission.id))).toEqual([submission]);
  });

  it('keeps a seed Student that received a real Submission', async () => {
    await reseed();
    const seedStudent = await studentByName('Коваленко Марія Олександрівна');
    const realForm = await insertForm();
    const real = await insertSubmission({ formId: realForm.id, studentId: seedStudent.id });

    await reseed();

    const kept = await studentByName('Коваленко Марія Олександрівна');
    expect(kept.id).toBe(seedStudent.id);
    expect(await db.select().from(submissions).where(eq(submissions.id, real.id))).toEqual([real]);
    const seedSubmissions = await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.studentId, kept.id), eq(submissions.isSeed, true)));
    expect(seedSubmissions.length).toBeGreaterThan(0);
    expect(await db.select().from(teacherNotes)).toHaveLength(3);
  });
});

import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { groups, studentAliases, teacherNotes } from '@/lib/db/schema';
import { getDossier } from '@/lib/services/queries';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';

const at = (iso: string) => new Date(iso);

describe('getDossier', () => {
  it('returns null for a Student that does not exist', async () => {
    await insertStudent();
    expect(await getDossier('9b2d1c4e-0000-4000-8000-000000000000')).toBeNull();
    expect(await getDossier('not-a-uuid')).toBeNull();
  });

  it('returns the Student, Group name, no Teacher Note and no sections for a Student without Submissions', async () => {
    const group = await insertGroup({ name: 'ІТ-22', normalizedName: 'іт22' });
    const student = await insertStudent({
      fullName: 'Іваненко Олена',
      normalizedName: 'іваненко олена',
      groupId: group.id,
    });

    expect(await getDossier(student.id)).toEqual({
      student: { id: student.id, fullName: 'Іваненко Олена', groupId: group.id },
      groupName: 'ІТ-22',
      aliases: [],
      teacherNote: null,
      sections: [],
    });
  });

  it('returns the Teacher Note body', async () => {
    const student = await insertStudent();
    await db.insert(teacherNotes).values({ studentId: student.id, body: 'Сильна в Git,\nслабша в тестах.' });

    expect((await getDossier(student.id))?.teacherNote).toBe('Сильна в Git,\nслабша в тестах.');
  });

  it('chooses the latest Submission by submitted_at, not received_at, and orders the history newest first', async () => {
    const student = await insertStudent();
    const form = await insertForm({ title: 'Лабораторна робота 3' });
    // Received in the opposite order of submission.
    const newest = await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: at('2026-11-26T16:12:00.000Z'),
      receivedAt: at('2026-11-26T16:20:00.000Z'),
      answers: [{ q: 'Посилання', a: 'https://example.com/3' }],
    });
    const oldest = await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: at('2026-11-10T08:00:00.000Z'),
      receivedAt: at('2026-11-30T10:00:00.000Z'),
      answers: [{ q: 'Посилання', a: 'https://example.com/1' }],
    });
    const middle = await insertSubmission({
      formId: form.id,
      studentId: student.id,
      submittedAt: at('2026-11-12T08:03:00.000Z'),
      receivedAt: at('2026-11-29T10:00:00.000Z'),
      answers: [{ q: 'Посилання', a: 'https://example.com/2' }, { q: 'Нове питання', a: ['A', 'B'] }],
    });

    const dossier = await getDossier(student.id);
    expect(dossier?.sections).toHaveLength(1);
    const [section] = dossier!.sections;
    expect(section).toMatchObject({ formId: form.id, formTitle: 'Лабораторна робота 3', connected: true });
    expect(section.submissions.map((s) => s.id)).toEqual([newest.id, middle.id, oldest.id]);
    expect(section.submissions[0]).toEqual({
      id: newest.id,
      submittedAt: at('2026-11-26T16:12:00.000Z'),
      answers: [{ q: 'Посилання', a: 'https://example.com/3' }],
    });
    // Each Submission keeps exactly its own questions, in the order received.
    expect(section.submissions[1].answers).toEqual([
      { q: 'Посилання', a: 'https://example.com/2' },
      { q: 'Нове питання', a: ['A', 'B'] },
    ]);
  });

  it('includes disconnected Forms and orders sections by their latest Submission, newest first', async () => {
    const student = await insertStudent();
    const connected = await insertForm({ title: 'Лабораторна робота 3' });
    const disconnected = await insertForm({
      title: 'Анкета на початку курсу',
      connected: false,
      disconnectedAt: at('2026-10-01T00:00:00.000Z'),
    });
    const third = await insertForm({ title: 'Лабораторна робота 1' });
    await insertSubmission({ formId: connected.id, studentId: student.id, submittedAt: at('2026-11-26T16:12:00Z') });
    await insertSubmission({ formId: third.id, studentId: student.id, submittedAt: at('2026-09-15T10:00:00Z') });
    await insertSubmission({ formId: disconnected.id, studentId: student.id, submittedAt: at('2026-09-01T05:15:00Z') });
    await insertSubmission({ formId: third.id, studentId: student.id, submittedAt: at('2026-12-01T09:00:00Z') });

    const sections = (await getDossier(student.id))!.sections;
    expect(sections.map((s) => [s.formId, s.connected, s.submissions.length])).toEqual([
      [third.id, true, 2],
      [connected.id, true, 1],
      [disconnected.id, false, 1],
    ]);
    expect(sections[2].formTitle).toBe('Анкета на початку курсу');
  });

  it("excludes Unmatched Submissions and other Students' Submissions", async () => {
    const student = await insertStudent();
    const other = await insertStudent();
    const form = await insertForm();
    const onlyForm = await insertForm();
    const own = await insertSubmission({ formId: form.id, studentId: student.id, submittedAt: at('2026-11-01T00:00:00Z') });
    await insertSubmission({ formId: form.id, studentId: other.id, submittedAt: at('2026-11-20T00:00:00Z') });
    // Unmatched, newer than the Student's own Submission, in a shared Form and in a Form of its own.
    await insertSubmission({ formId: form.id, submittedAt: at('2026-11-25T00:00:00Z') });
    await insertSubmission({ formId: onlyForm.id, submittedAt: at('2026-11-26T00:00:00Z') });

    const sections = (await getDossier(student.id))!.sections;
    expect(sections).toHaveLength(1);
    expect(sections[0].formId).toBe(form.id);
    expect(sections[0].submissions.map((s) => s.id)).toEqual([own.id]);
  });

  it("returns Aliases with display_name, falling back to the normalized key, and the Alias Group's current name", async () => {
    const current = await insertGroup({ name: 'ІТ-22', normalizedName: 'іт22' });
    const former = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({
      fullName: 'Іваненко Олена',
      normalizedName: 'іваненко олена',
      groupId: current.id,
    });
    await db.insert(studentAliases).values({
      groupId: former.id,
      normalizedName: 'іваненко олена',
      studentId: student.id,
      displayName: 'Іваненко Олена',
      createdAt: at('2026-11-01T00:00:00Z'),
    });
    await db.insert(studentAliases).values({
      groupId: current.id,
      normalizedName: 'иваненко олена',
      studentId: student.id,
      displayName: null,
      createdAt: at('2026-11-02T00:00:00Z'),
    });
    // The Alias Group was renamed after the Alias was created: the current name is shown.
    await db.update(groups).set({ name: 'ІТ-21 (стара)' }).where(eq(groups.id, former.id));

    expect((await getDossier(student.id))?.aliases).toEqual([
      { name: 'Іваненко Олена', groupName: 'ІТ-21 (стара)' },
      { name: 'иваненко олена', groupName: 'ІТ-22' },
    ]);
  });
});

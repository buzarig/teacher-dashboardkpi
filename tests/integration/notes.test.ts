import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { submissions, teacherNotes } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { rematchForm } from '@/lib/services/matching';
import { saveTeacherNote } from '@/lib/services/notes';
import { getDossier } from '@/lib/services/queries';
import { ingestBatch } from '@/lib/services/sync';
import type { PostBody } from '@/lib/sync/syncContract';
import { insertForm, insertStudent } from './helpers/db';

const GOOGLE_FORM_ID = 'NNNNNNNNNNNNNNNNNNNNNNNNn';

async function noteRows() {
  return db.select().from(teacherNotes);
}

function batch(items: { responseId: string; submittedAt: string; name: string; work: string }[]): PostBody {
  return {
    formId: GOOGLE_FORM_ID,
    title: 'Лабораторна робота 3',
    questions: ['ПІБ', 'Група', 'Робота'],
    submissions: items.map((item) => ({
      responseId: item.responseId,
      submittedAt: item.submittedAt,
      answers: [
        { q: 'ПІБ', a: item.name },
        { q: 'Група', a: 'ІТ-21' },
        { q: 'Робота', a: item.work },
      ],
    })),
  };
}

describe('saveTeacherNote', () => {
  it('stores the body as typed and shows it on the Dossier', async () => {
    const student = await insertStudent();
    const body = '  Сильна в Git,\nслабша в тестах.\n';

    expect(await saveTeacherNote(student.id, body)).toEqual({ ok: true });

    const [row] = await noteRows();
    expect(row).toMatchObject({ studentId: student.id, body });
    expect((await getDossier(student.id))?.teacherNote).toBe(body);
  });

  it('replaces an existing note and updates updated_at', async () => {
    const student = await insertStudent();
    const earlier = new Date('2026-11-01T12:00:00.000Z');
    await db.insert(teacherNotes).values({ studentId: student.id, body: 'Перша версія', updatedAt: earlier });

    expect(await saveTeacherNote(student.id, 'Друга версія')).toEqual({ ok: true });

    const rows = await noteRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toBe('Друга версія');
    expect(rows[0].updatedAt.getTime()).toBeGreaterThan(earlier.getTime());
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', ' \n\t  \n'],
  ])('removes the note when the body is %s', async (_, body) => {
    const student = await insertStudent();
    await db.insert(teacherNotes).values({ studentId: student.id, body: 'Нотатка' });

    expect(await saveTeacherNote(student.id, body)).toEqual({ ok: true });

    expect(await noteRows()).toEqual([]);
    expect((await getDossier(student.id))?.teacherNote).toBeNull();
  });

  it('stores no row when an empty note is saved for a Student without one', async () => {
    const student = await insertStudent();

    expect(await saveTeacherNote(student.id, '   ')).toEqual({ ok: true });

    expect(await noteRows()).toEqual([]);
  });

  it('reports a Student that no longer exists as stale', async () => {
    await insertStudent();

    expect(await saveTeacherNote('9b2d1c4e-0000-4000-8000-000000000000', 'Нотатка')).toEqual({
      ok: false,
      code: 'stale',
    });
    expect(await noteRows()).toEqual([]);
  });

  it('is left unchanged by a Sync ingest and a re-match', async () => {
    const form = await insertForm({ googleFormId: GOOGLE_FORM_ID });
    const first = await ingestBatch(
      batch([{ responseId: 'r-1', submittedAt: '2026-11-20T10:00:00.000Z', name: 'Іваненко Олена', work: 'v1' }]),
      null,
    );
    expect(first.status).toBe('ok');
    const [{ studentId }] = await db
      .select({ studentId: submissions.studentId })
      .from(submissions)
      .where(eq(submissions.responseId, 'r-1'));
    expect(studentId).not.toBeNull();

    expect(await saveTeacherNote(studentId!, 'Сильна робота')).toEqual({ ok: true });
    const before = await noteRows();

    // An edited Submission and a new one for the same Student.
    const second = await ingestBatch(
      batch([
        { responseId: 'r-1', submittedAt: '2026-11-21T10:00:00.000Z', name: 'Іваненко Олена', work: 'v2' },
        { responseId: 'r-2', submittedAt: '2026-11-22T10:00:00.000Z', name: 'Іваненко Олена', work: 'v1' },
      ]),
      null,
    );
    expect(second).toMatchObject({ status: 'ok', response: { inserted: 1, updated: 1 } });
    expect(await noteRows()).toEqual(before);

    await withIdentityLock((tx) => rematchForm(tx, form.id));
    expect(await noteRows()).toEqual(before);
    expect(before).toEqual([expect.objectContaining({ studentId, body: 'Сильна робота' })]);
  });
});

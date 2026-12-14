import { asc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { forms, students, submissions } from '@/lib/db/schema';
import { getDossier, listStudentsForList } from '@/lib/services/queries';
import { ingestBatch, type IngestResponse } from '@/lib/services/sync';
import type { PostBody } from '@/lib/sync/syncContract';
import { insertForm } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const GOOGLE_FORM_ID = 'PPPPPPPPPPPPPPPPPPPPPPPPp';
const QUESTIONS = ['Прізвище', "Ім'я", 'По батькові', 'Група'];

const BASE = Date.parse('2026-11-30T10:00:00.000Z');
/** ISO timestamp `minutes` after the base time, with milliseconds. */
const at = (minutes: number) => new Date(BASE + minutes * 60_000).toISOString();

type Item = { responseId: string; submittedAt: string; answers: { q: string; a: string }[] };

/** A split-name Submission; a `null` patronymic leaves out the «По батькові» Answer. */
function item(
  responseId: string,
  submittedAt: string,
  surname: string,
  first: string,
  patronymic: string | null,
  group = 'ІТ-21',
): Item {
  return {
    responseId,
    submittedAt,
    answers: [
      { q: 'Прізвище', a: surname },
      { q: "Ім'я", a: first },
      ...(patronymic === null ? [] : [{ q: 'По батькові', a: patronymic }]),
      { q: 'Група', a: group },
    ],
  };
}

function batch(items: Item[]): PostBody {
  return { formId: GOOGLE_FORM_ID, title: 'Лабораторна робота 5', questions: QUESTIONS, submissions: items };
}

async function ingestOk(items: Item[]): Promise<IngestResponse> {
  const result = await ingestBatch(batch(items), null);
  if (result.status !== 'ok') throw new Error(`unexpected status ${result.status}`);
  return result.response;
}

async function studentRows() {
  return db.select().from(students).orderBy(asc(students.createdAt));
}

async function submissionRows() {
  return db.select().from(submissions).orderBy(asc(submissions.submittedAt));
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('ingestBatch: patronymic in split mode', () => {
  it('detects the patronymic question on the first POST', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });

    await ingestOk([item('r-1', at(0), 'Коваль', 'Ірина', 'Петрівна')]);

    const [form] = await db.select().from(forms).where(eq(forms.googleFormId, GOOGLE_FORM_ID));
    expect(form).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      patronymicQuestion: 'По батькові',
      groupQuestion: 'Група',
      nameFieldManual: false,
    });
  });

  it('matches equal, different, empty and missing patronymics to one Student and leaves none Unmatched', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });

    const result = await ingestOk([
      item('r-1', at(0), 'Коваль', 'Ірина', 'Петрівна'),
      item('r-2', at(1), 'Коваль', 'Ірина', 'Петрівна'),
      item('r-3', at(2), ' Коваль ', 'Ірина', '  Павлівна '),
      item('r-4', at(3), 'Коваль', 'Ірина', '   '),
      item('r-5', at(4), 'Коваль', 'Ірина', null),
    ]);

    expect(result).toMatchObject({ inserted: 5, unmatched: 0, rejected: [] });
    const rows = await studentRows();
    expect(rows).toHaveLength(1);
    const [student] = rows;
    expect(student).toMatchObject({
      normalizedName: 'коваль ірина',
      baseFullName: 'Коваль Ірина',
      // The most recent Submission with a patronymic (r-3), as typed, trimmed.
      fullName: 'Коваль Ірина Павлівна',
    });
    for (const row of await submissionRows()) {
      expect(row).toMatchObject({ studentId: student.id, assignment: 'auto', unmatchedReason: null });
    }
  });

  it('keeps the displayed name when a later Submission has no patronymic', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });
    await ingestOk([item('r-1', at(0), 'Коваль', 'Ірина', 'Петрівна')]);

    const later = await ingestOk([item('r-2', at(1), 'Коваль', 'Ірина', ''), item('r-3', at(2), 'Коваль', 'Ірина', null)]);

    expect(later).toMatchObject({ inserted: 2, unmatched: 0 });
    const rows = await studentRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fullName: 'Коваль Ірина Петрівна', baseFullName: 'Коваль Ірина' });
  });

  it('updates the displayed name in the same request when an edited Submission changes the patronymic', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });
    await ingestOk([item('r-1', at(0), 'Коваль', 'Ірина', 'Петрівна')]);
    const [before] = await studentRows();
    expect(before.fullName).toBe('Коваль Ірина Петрівна');

    const edited = await ingestOk([item('r-1', at(5), 'Коваль', 'Ірина', 'Павлівна')]);

    expect(edited).toMatchObject({ inserted: 0, updated: 1, unmatched: 0 });
    const rows = await studentRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: before.id, fullName: 'Коваль Ірина Павлівна' });
  });

  it('gives a Student created without a patronymic the patronymic of a later Submission', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });
    await ingestOk([item('r-1', at(0), 'Коваль', 'Ірина', null)]);
    const [created] = await studentRows();
    expect(created).toMatchObject({ fullName: 'Коваль Ірина', baseFullName: 'Коваль Ірина' });

    await ingestOk([item('r-2', at(1), 'Коваль', 'Ірина', 'Петрівна')]);

    const rows = await studentRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: created.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
    });
  });

  it('shows the displayed name in the Student list and the Dossier right after the POST', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });

    await ingestOk([item('r-1', at(0), 'Коваль', 'Ірина', null), item('r-2', at(1), 'Коваль', 'Ірина', 'Петрівна')]);

    const list = await listStudentsForList();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ fullName: 'Коваль Ірина Петрівна', groupName: 'ІТ-21', submissionCount: 2 });
    const dossier = await getDossier(list[0].id);
    expect(dossier?.student.fullName).toBe('Коваль Ірина Петрівна');
  });
});

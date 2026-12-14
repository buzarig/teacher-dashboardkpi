import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/sync/submissions/route';
import { db, pool } from '@/lib/db/client';
import {
  forms,
  groupAliases,
  groups,
  studentAliases,
  students,
  submissions,
  syncErrors,
  syncState,
  teacherNotes,
} from '@/lib/db/schema';
import { getSyncForms } from '@/lib/services/sync';
import { insertForm, insertGroup, insertStudent } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const SECRET = 'k'.repeat(43);
const FORM_A = 'AAAAAAAAAAAAAAAAAAAAAAAAa';
const FORM_B = 'BBBBBBBBBBBBBBBBBBBBBBBBb';
const AUTH = { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };

const BASE = Date.parse('2026-11-30T10:00:00.000Z');
/** ISO timestamp `minutes` after the base time, with milliseconds. */
const at = (minutes: number) => new Date(BASE + minutes * 60_000).toISOString();

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', SECRET);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await assertAliasInvariant(db);
});

type Item = { responseId: string; submittedAt: string; answers: { q: string; a: string | string[]; itemId?: number }[] };

type PostResponse = {
  ok: true;
  formId: string;
  inserted: number;
  updated: number;
  unchanged: number;
  stale: number;
  unmatched: number;
  rejected: { index: number; responseId: string | null; reason: string }[];
};

/** A Submission with a full-name and a Group Answer. */
function item(responseId: string, submittedAt: string, name: string, group: string, extra: Item['answers'] = []): Item {
  return {
    responseId,
    submittedAt,
    answers: [{ q: 'ПІБ', a: name }, { q: 'Група', a: group }, ...extra],
  };
}

function body(items: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    formId: FORM_A,
    title: 'Лабораторна робота 3',
    questions: ['ПІБ', 'Група', 'Посилання на репозиторій'],
    submissions: items,
    ...overrides,
  };
}

function post(payload: unknown, headers: Record<string, string> = AUTH) {
  return POST(
    new Request('http://test/api/sync/submissions', {
      method: 'POST',
      headers,
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    }),
  );
}

async function postOk(payload: unknown): Promise<PostResponse> {
  const res = await post(payload);
  expect(res.status).toBe(200);
  return (await res.json()) as PostResponse;
}

async function formRow(googleFormId = FORM_A) {
  const [row] = await db.select().from(forms).where(eq(forms.googleFormId, googleFormId));
  return row;
}

async function storedSubmissions() {
  return db.select().from(submissions).orderBy(asc(submissions.submittedAt), asc(submissions.responseId));
}

async function submissionOf(responseId: string) {
  const [row] = await db.select().from(submissions).where(eq(submissions.responseId, responseId));
  return row;
}

async function readSyncState() {
  const [row] = await db.select().from(syncState);
  return row;
}

describe('POST /api/sync/submissions: authentication and request', () => {
  const cases: [string, () => void, Record<string, string>][] = [
    ['no header', () => {}, { 'Content-Type': 'application/json' }],
    ['a wrong secret', () => {}, { ...AUTH, Authorization: `Bearer ${'x'.repeat(43)}` }],
    ['an empty SYNC_SECRET', () => vi.stubEnv('SYNC_SECRET', ''), { ...AUTH, Authorization: 'Bearer ' }],
  ];

  it.each(cases)('answers 401 with no data, stores nothing and issues no query for %s', async (_name, arrange, headers) => {
    await insertForm({ googleFormId: FORM_A, title: null });
    arrange();
    const connect = vi.spyOn(pool, 'connect');
    const query = vi.spyOn(pool, 'query');

    const res = await post(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21')]), headers);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(connect).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(await storedSubmissions()).toEqual([]);
    expect((await formRow()).title).toBeNull();
    expect((await readSyncState()).lastSuccessAt).toBeNull();
  });

  it('answers 400 with issue paths only for an invalid body', async () => {
    await insertForm({ googleFormId: FORM_A });
    const secret = 'private answer text';

    const res = await post({ formId: 'short', title: 42, questions: [secret, 7], submissions: secret });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json).toEqual({ error: 'invalid_body', issues: ['formId', 'title', 'questions.1', 'submissions'] });
    expect(JSON.stringify(json)).not.toContain(secret);
    expect(await storedSubmissions()).toEqual([]);
  });

  it('answers 400 for a body that is not JSON', async () => {
    const res = await post('{not json');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_body', issues: [''] });
  });

  it('answers 404 naming an unknown Form ID and stores nothing', async () => {
    const res = await post(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21')]));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'unknown_form', formId: FORM_A });
    expect(await storedSubmissions()).toEqual([]);
    expect(await db.select().from(students)).toEqual([]);
    expect((await readSyncState()).lastSuccessAt).toBeNull();
  });

  it('answers 409 for a disconnected Form and stores nothing', async () => {
    await insertForm({ googleFormId: FORM_A, title: 'Стара назва', connected: false, disconnectedAt: new Date() });

    const res = await post(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21')]));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'form_disconnected', formId: FORM_A });
    expect(await storedSubmissions()).toEqual([]);
    expect(await db.select().from(students)).toEqual([]);
    expect(await db.select().from(groups)).toEqual([]);
    const form = await formRow();
    expect(form).toMatchObject({ title: 'Стара назва', currentQuestions: [], fullNameQuestion: null, lastPostAt: null });
    expect((await readSyncState()).lastSuccessAt).toBeNull();
  });
});

describe('POST /api/sync/submissions: storing', () => {
  it('stores the title, the questions, detected Identity Fields, Students and Groups on the first POST', async () => {
    await insertForm({ googleFormId: FORM_A, title: null });
    const before = Date.now();

    const res = await post(
      body([
        item('r-1', at(0), '  Іваненко   Олена ', 'ІТ-21', [
          { q: 'Використані інструменти', a: ['Git', 'Docker'], itemId: 223456789 },
        ]),
        item('r-2', at(1), 'Петренко Іван', 'IT 21'),
        item('r-3', at(2), 'Іваненко Олена', 'КН-31'),
      ]),
      { ...AUTH, 'X-Sync-Script-Version': '2' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      ok: true,
      formId: FORM_A,
      inserted: 3,
      updated: 0,
      unchanged: 0,
      stale: 0,
      unmatched: 0,
      rejected: [],
    });

    const form = await formRow();
    expect(form).toMatchObject({
      title: 'Лабораторна робота 3',
      currentQuestions: ['ПІБ', 'Група', 'Посилання на репозиторій'],
      nameMode: 'single',
      fullNameQuestion: 'ПІБ',
      surnameQuestion: null,
      firstNameQuestion: null,
      groupQuestion: 'Група',
      nameFieldManual: false,
      groupFieldManual: false,
      nameDetectedPartial: false,
    });
    expect(form.firstSyncedAt!.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    expect(form.lastPostAt!.getTime()).toBeGreaterThanOrEqual(before - 5_000);

    const groupRows = await db.select().from(groups);
    expect(groupRows.map((g) => g.name).sort()).toEqual(['ІТ-21', 'КН-31']);
    const studentRows = await db.select().from(students);
    expect(studentRows).toHaveLength(3);
    expect(studentRows.map((s) => s.fullName).sort()).toEqual(['Іваненко Олена', 'Іваненко Олена', 'Петренко Іван']);

    const rows = await storedSubmissions();
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({ formId: form.id, assignment: 'auto', unmatchedReason: null });
      expect(row.studentId).not.toBeNull();
    }
    expect(rows[0].answers).toEqual([
      { q: 'ПІБ', a: '  Іваненко   Олена ' },
      { q: 'Група', a: 'ІТ-21' },
      { q: 'Використані інструменти', a: ['Git', 'Docker'], itemId: 223456789 },
    ]);
    expect(rows[0].submittedAt.toISOString()).toBe(at(0));

    const state = await readSyncState();
    expect(state.lastSuccessAt!.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    expect(state.lastScriptVersion).toBe(2);
  });

  it('detects a name split into surname and first-name questions', async () => {
    await insertForm({ googleFormId: FORM_A });

    const result = await postOk(
      body(
        [
          {
            responseId: 'r-1',
            submittedAt: at(0),
            answers: [
              { q: 'Прізвище', a: 'Іваненко' },
              { q: "Ім'я", a: 'Олена' },
              { q: 'Група', a: 'ІТ-21' },
            ],
          },
        ],
        { questions: ['Прізвище', "Ім'я", 'Група'] },
      ),
    );

    expect(result.inserted).toBe(1);
    expect(await formRow()).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
    });
    const [student] = await db.select().from(students);
    expect(student.fullName).toBe('Іваненко Олена');
  });

  it('stores Unmatched Submissions with their reason', async () => {
    await insertForm({ googleFormId: FORM_A });

    const result = await postOk(
      body([item('r-1', at(0), 'Іваненко Олена', ' '), item('r-2', at(1), 'Петренко Іван', 'ІТ-21')]),
    );

    expect(result).toMatchObject({ inserted: 2, unmatched: 1 });
    expect(await submissionOf('r-1')).toMatchObject({
      studentId: null,
      assignment: null,
      unmatchedReason: 'identity_answer_empty',
    });
    expect(await submissionOf('r-2')).toMatchObject({ assignment: 'auto', unmatchedReason: null });
  });

  it('accepts the same batch twice and reports it unchanged the second time', async () => {
    await insertForm({ googleFormId: FORM_A });
    const items = [item('r-1', at(0), 'Іваненко Олена', 'ІТ-21'), item('r-2', at(1), 'Петренко Іван', 'ІТ-21')];

    await postOk(body(items));
    const firstSyncedAt = (await formRow()).firstSyncedAt;
    const before = await storedSubmissions();

    const second = await postOk(body(items));

    expect(second).toMatchObject({ inserted: 0, updated: 0, unchanged: 2, stale: 0, unmatched: 0, rejected: [] });
    expect(await storedSubmissions()).toEqual(before);
    expect(await db.select().from(students)).toHaveLength(2);
    expect((await formRow()).firstSyncedAt).toEqual(firstSyncedAt);
  });

  it('replaces the Answers of an edited Submission and keeps its Student; ignores an older one', async () => {
    await insertForm({ googleFormId: FORM_A });
    await postOk(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21', [{ q: 'Посилання на репозиторій', a: 'v1' }])]));
    const original = await submissionOf('r-1');

    const edited = await postOk(
      body([item('r-1', at(5), 'Іваненко Олена Петрівна', 'ІТ-21', [{ q: 'Посилання на репозиторій', a: 'v2' }])]),
    );

    expect(edited).toMatchObject({ inserted: 0, updated: 1, unchanged: 0, stale: 0 });
    const updated = await submissionOf('r-1');
    expect(updated.id).toBe(original.id);
    expect(updated.studentId).toBe(original.studentId);
    expect(updated.assignment).toBe('auto');
    expect(updated.submittedAt.toISOString()).toBe(at(5));
    expect(updated.answers).toEqual([
      { q: 'ПІБ', a: 'Іваненко Олена Петрівна' },
      { q: 'Група', a: 'ІТ-21' },
      { q: 'Посилання на репозиторій', a: 'v2' },
    ]);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(original.updatedAt.getTime());
    expect(await db.select().from(students)).toHaveLength(1);

    const stale = await postOk(body([item('r-1', at(1), 'Іваненко Олена', 'ІТ-21')]));

    expect(stale).toMatchObject({ inserted: 0, updated: 0, unchanged: 0, stale: 1 });
    expect(await submissionOf('r-1')).toEqual(updated);
  });

  it('keeps a manual assignment when a Submission is edited', async () => {
    const form = await insertForm({ googleFormId: FORM_A, fullNameQuestion: 'ПІБ', groupQuestion: 'Група' });
    const student = await insertStudent({ fullName: 'Інший Студент', normalizedName: 'інший студент' });
    await db.insert(submissions).values({
      formId: form.id,
      responseId: 'r-1',
      submittedAt: new Date(at(0)),
      answers: [],
      studentId: student.id,
      assignment: 'manual',
    });

    await postOk(body([item('r-1', at(1), 'Іваненко Олена', 'ІТ-21')]));

    expect(await submissionOf('r-1')).toMatchObject({ studentId: student.id, assignment: 'manual' });
  });

  it('stores the valid items of a batch and rejects the malformed ones by index', async () => {
    await insertForm({ googleFormId: FORM_A });
    const valid = item('r-1', at(0), 'Іваненко Олена', 'ІТ-21');

    const result = await postOk(
      body([
        { submittedAt: at(1), answers: [] },
        valid,
        { responseId: 'r-bad-time', submittedAt: '30.11.2026 10:00', answers: [] },
        'not an object',
        { responseId: 'r-bad-answers', submittedAt: at(2), answers: [{ q: 'ПІБ' }] },
        { responseId: '', submittedAt: at(3), answers: [] },
        item('r-2', at(4), 'Петренко Іван', 'ІТ-21'),
      ]),
    );

    expect(result).toMatchObject({ inserted: 2, updated: 0, unchanged: 0, stale: 0 });
    expect(result.rejected).toEqual([
      { index: 0, responseId: null, reason: 'missing_response_id' },
      { index: 2, responseId: 'r-bad-time', reason: 'invalid_submitted_at' },
      { index: 3, responseId: null, reason: 'invalid_item' },
      { index: 4, responseId: 'r-bad-answers', reason: 'invalid_item' },
      { index: 5, responseId: null, reason: 'missing_response_id' },
    ]);
    expect((await storedSubmissions()).map((s) => s.responseId)).toEqual(['r-1', 'r-2']);
  });

  it('rejects a responseId that is stored for another Form', async () => {
    await insertForm({ googleFormId: FORM_A });
    await insertForm({ googleFormId: FORM_B });
    await postOk(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21')]));
    const original = await submissionOf('r-1');

    const result = await postOk(
      body([item('r-1', at(5), 'Петренко Іван', 'ІТ-21'), item('r-2', at(6), 'Петренко Іван', 'ІТ-21')], {
        formId: FORM_B,
      }),
    );

    expect(result).toMatchObject({ inserted: 1, updated: 0 });
    expect(result.rejected).toEqual([{ index: 0, responseId: 'r-1', reason: 'response_id_conflict' }]);
    expect(await submissionOf('r-1')).toEqual(original);
  });

  it('suffixes a duplicate title inside one Submission and in the question list', async () => {
    await insertForm({ googleFormId: FORM_A });

    await postOk(
      body(
        [
          item('r-1', at(0), 'Іваненко Олена', 'ІТ-21', [
            { q: 'Коментар', a: 'перший' },
            { q: 'Коментар', a: 'другий' },
          ]),
        ],
        { questions: ['ПІБ', 'Група', 'Коментар', 'Коментар'] },
      ),
    );

    expect((await formRow()).currentQuestions).toEqual(['ПІБ', 'Група', 'Коментар', 'Коментар (2)']);
    expect((await submissionOf('r-1')).answers).toEqual([
      { q: 'ПІБ', a: 'Іваненко Олена' },
      { q: 'Група', a: 'ІТ-21' },
      { q: 'Коментар', a: 'перший' },
      { q: 'Коментар (2)', a: 'другий' },
    ]);
  });

  it('accepts an empty submissions array and updates the title and questions', async () => {
    await insertForm({ googleFormId: FORM_A, title: null });

    const result = await postOk(body([], { title: 'Нова назва', questions: ['ПІБ', 'Група'] }));

    expect(result).toEqual({
      ok: true,
      formId: FORM_A,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      stale: 0,
      unmatched: 0,
      rejected: [],
    });
    expect(await formRow()).toMatchObject({
      title: 'Нова назва',
      currentQuestions: ['ПІБ', 'Група'],
      fullNameQuestion: 'ПІБ',
      groupQuestion: 'Група',
    });
    expect((await readSyncState()).lastSuccessAt).toBeInstanceOf(Date);
  });

  it('does not delete or change a Submission that is missing from a later POST', async () => {
    await insertForm({ googleFormId: FORM_A });
    await postOk(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21'), item('r-2', at(1), 'Петренко Іван', 'ІТ-21')]));
    const before = await submissionOf('r-1');

    await postOk(body([item('r-2', at(1), 'Петренко Іван', 'ІТ-21'), item('r-3', at(2), 'Коваль Марія', 'ІТ-21')]));

    expect(await submissionOf('r-1')).toEqual(before);
    expect(await storedSubmissions()).toHaveLength(3);
  });

  it('clears the stored Sync error of the Form', async () => {
    const form = await insertForm({ googleFormId: FORM_A });
    const other = await insertForm({ googleFormId: FORM_B });
    for (const formId of [form.id, other.id]) {
      await db.insert(syncErrors).values({ formId, kind: 'post_failed', message: 'boom', occurredAt: new Date() });
    }

    await postOk(body([]));

    expect((await db.select().from(syncErrors)).map((e) => e.formId)).toEqual([other.id]);
  });

  it('applies Group and Student Aliases', async () => {
    await insertForm({ googleFormId: FORM_A });
    const group = await insertGroup({ name: 'ІТ-22', normalizedName: 'іт22' });
    await db.insert(groupAliases).values({ normalizedName: 'іт21', groupId: group.id, displayName: 'ІТ-21' });
    const student = await insertStudent({ fullName: 'Іваненко Олена', normalizedName: 'іваненко олена', groupId: group.id });
    await db
      .insert(studentAliases)
      .values({ groupId: group.id, normalizedName: 'іваненко олена петрівна', studentId: student.id });

    await postOk(
      body([item('r-1', at(0), 'Іваненко Олена Петрівна', 'IT 21'), item('r-2', at(1), 'Іваненко Олена', 'ІТ-21')]),
    );

    expect((await storedSubmissions()).map((s) => s.studentId)).toEqual([student.id, student.id]);
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it('leaves a Teacher Note untouched', async () => {
    await insertForm({ googleFormId: FORM_A });
    await postOk(body([item('r-1', at(0), 'Іваненко Олена', 'ІТ-21')]));
    const { studentId } = await submissionOf('r-1');
    const noteAt = new Date('2026-11-01T12:00:00.000Z');
    await db.insert(teacherNotes).values({ studentId: studentId!, body: 'Сильна робота', updatedAt: noteAt });

    await postOk(
      body([item('r-1', at(5), 'Іваненко Олена', 'ІТ-21'), item('r-2', at(6), 'Іваненко Олена', 'ІТ-21')]),
    );

    expect(await db.select().from(teacherNotes)).toEqual([{ studentId, body: 'Сильна робота', updatedAt: noteAt }]);
  });
});

describe('POST /api/sync/submissions: Identity Field detection', () => {
  it('never overwrites a Teacher-set field, set or unset', async () => {
    await insertForm({ googleFormId: FORM_A, fullNameQuestion: 'Студент', nameFieldManual: true, groupFieldManual: true });

    await postOk(body([], { questions: ['Студент', 'ПІБ', 'Група'] }));

    expect(await formRow()).toMatchObject({
      nameMode: 'single',
      fullNameQuestion: 'Студент',
      groupQuestion: null,
      nameFieldManual: true,
      groupFieldManual: true,
    });
  });

  it('does not pick a Teacher-set full-name question titled "Група" as the Group', async () => {
    await insertForm({ googleFormId: FORM_A, fullNameQuestion: 'Група', nameFieldManual: true });

    await postOk(body([], { questions: ['Група', 'ПІБ', 'Номер групи'] }));

    expect(await formRow()).toMatchObject({
      fullNameQuestion: 'Група',
      groupQuestion: 'Номер групи',
      nameFieldManual: true,
      groupFieldManual: false,
    });
  });

  it('keeps an auto-detected Group and does not reuse its question for the name', async () => {
    await insertForm({ googleFormId: FORM_A, groupQuestion: 'Прізвище куратора групи' });

    await postOk(body([], { questions: ['Прізвище куратора групи', "Ім'я", 'Група'] }));

    expect(await formRow()).toMatchObject({
      nameMode: 'single',
      fullNameQuestion: "Ім'я",
      surnameQuestion: null,
      firstNameQuestion: null,
      groupQuestion: 'Прізвище куратора групи',
      nameDetectedPartial: true,
    });
  });

  it('stores split mode with the patronymic question on the first POST', async () => {
    await insertForm({ googleFormId: FORM_A });

    await postOk(body([], { questions: ['Прізвище', "Ім'я", 'По батькові', 'Група'] }));

    expect(await formRow()).toMatchObject({
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      patronymicQuestion: 'По батькові',
      groupQuestion: 'Група',
      nameFieldManual: false,
      nameDetectedPartial: false,
    });
  });

  it('does not add a patronymic question to a split name field that is already set', async () => {
    await insertForm({
      googleFormId: FORM_A,
      nameMode: 'split',
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
    });

    const result = await postOk(
      body(
        [
          {
            responseId: 'r-1',
            submittedAt: at(0),
            answers: [
              { q: 'Прізвище', a: 'Коваль' },
              { q: "Ім'я", a: 'Ірина' },
              { q: 'По батькові', a: 'Петрівна' },
              { q: 'Група', a: 'ІТ-21' },
            ],
          },
        ],
        { questions: ['Прізвище', "Ім'я", 'По батькові', 'Група'] },
      ),
    );

    expect(result).toMatchObject({ inserted: 1, unmatched: 0 });
    expect(await formRow()).toMatchObject({
      nameMode: 'split',
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      patronymicQuestion: null,
      groupQuestion: 'Група',
      nameFieldManual: false,
    });
    const [student] = await db.select().from(students);
    expect(student.fullName).toBe('Коваль Ірина');
  });

  it('stores no patronymic question with a single-mode detection', async () => {
    await insertForm({ googleFormId: FORM_A });

    await postOk(body([], { questions: ['ПІБ', 'По батькові', 'Група'] }));

    expect(await formRow()).toMatchObject({
      nameMode: 'single',
      fullNameQuestion: 'ПІБ',
      surnameQuestion: null,
      firstNameQuestion: null,
      patronymicQuestion: null,
      groupQuestion: 'Група',
    });
  });

  it('keeps a re-delivered Unmatched Submission Unmatched and matches it again when edited', async () => {
    await insertForm({ googleFormId: FORM_A });
    const answers = [
      { q: 'ПІБ', a: 'Іваненко Олена' },
      { q: 'Група', a: 'ІТ-21' },
    ];

    const first = await postOk(body([{ responseId: 'r-1', submittedAt: at(0), answers }], { questions: ['Відповідь'] }));
    expect(first).toMatchObject({ inserted: 1, unmatched: 1 });
    expect(await submissionOf('r-1')).toMatchObject({ studentId: null, unmatchedReason: 'identity_fields_unset' });

    // The Identity Fields are detected now, but a re-delivery with the same timestamp writes nothing.
    const again = await postOk(body([{ responseId: 'r-1', submittedAt: at(0), answers }]));
    expect(again).toMatchObject({ unchanged: 1, unmatched: 0 });
    expect(await formRow()).toMatchObject({ fullNameQuestion: 'ПІБ', groupQuestion: 'Група' });
    expect(await submissionOf('r-1')).toMatchObject({
      studentId: null,
      assignment: null,
      unmatchedReason: 'identity_fields_unset',
    });
    expect(await db.select().from(students)).toEqual([]);

    const edited = await postOk(body([{ responseId: 'r-1', submittedAt: at(1), answers }]));
    expect(edited).toMatchObject({ updated: 1, unmatched: 0 });
    const [student] = await db.select().from(students);
    expect(await submissionOf('r-1')).toMatchObject({
      studentId: student.id,
      assignment: 'auto',
      unmatchedReason: null,
    });
  });
});

describe('POST /api/sync/submissions: recovery', () => {
  it('stores every item exactly once after a failed batch is re-sent from the watermark', async () => {
    await insertForm({ googleFormId: FORM_A });
    const names = ['Іваненко Олена', 'Петренко Іван', 'Коваль Марія'];
    const all = Array.from({ length: 9 }, (_, i) => item(`r-${i}`, at(i), names[i % 3], 'ІТ-21'));
    const batches = [all.slice(0, 3), all.slice(3, 6), all.slice(6, 9)];

    // Batch 1 is stored; batch 2 fails and is not posted, so the script stops before batch 3.
    await postOk(body(batches[0]));

    const { forms: syncForms } = await getSyncForms('incremental', null);
    const [state] = syncForms;
    expect(state.watermark).toBe(at(2));
    const since = Date.parse(state.since!);
    const known = new Set(state.known.map((k) => k.responseId));
    expect(known).toEqual(new Set(['r-0', 'r-1', 'r-2']));

    // The next run sends everything from `since` on that is not known yet: batches 2 and 3.
    const pending = all.filter((s) => Date.parse(s.submittedAt) >= since && !known.has(s.responseId));
    expect(pending.map((s) => s.responseId)).toEqual(batches[1].concat(batches[2]).map((s) => s.responseId));
    const resent = await postOk(body(pending));
    expect(resent).toMatchObject({ inserted: 6, unchanged: 0, rejected: [] });

    // A POST that committed but was not acknowledged is sent again: nothing is duplicated.
    const repeated = await postOk(body(batches[1].concat(batches[2])));
    expect(repeated).toMatchObject({ inserted: 0, unchanged: 6 });

    const rows = await storedSubmissions();
    expect(rows.map((s) => s.responseId)).toEqual(all.map((s) => s.responseId));
    expect(await db.select().from(students)).toHaveLength(3);
  });
});

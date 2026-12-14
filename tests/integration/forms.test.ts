import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { forms, submissions, syncErrors } from '@/lib/db/schema';
import { connectForm, disconnectForm, listForms } from '@/lib/services/forms';
import { insertForm, insertStudent, insertSubmission } from './helpers/db';

const FORM_ID = '1FAIpQLSdExampleFormId_0123456789';
const EDITOR_URL = `https://docs.google.com/forms/d/${FORM_ID}/edit`;

async function formRows() {
  return db.select().from(forms);
}

describe('connectForm', () => {
  it('stores an editor link with the canonical editor URL', async () => {
    const result = await connectForm(`  https://docs.google.com/forms/u/1/d/${FORM_ID}/edit?usp=sharing#settings `);

    expect(result).toEqual({ ok: true, reconnected: false });
    const rows = await formRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      googleFormId: FORM_ID,
      editorUrl: EDITOR_URL,
      title: null,
      connected: true,
      disconnectedAt: null,
    });
  });

  it('refuses a responder link and stores nothing', async () => {
    expect(await connectForm(`https://docs.google.com/forms/d/e/${FORM_ID}/viewform`)).toEqual({
      ok: false,
      code: 'responderLink',
    });
    expect(await connectForm('https://forms.gle/AbCdEf123456')).toEqual({
      ok: false,
      code: 'responderLink',
    });
    expect(await formRows()).toHaveLength(0);
  });

  it('refuses text that is not a Form link and stores nothing', async () => {
    expect(await connectForm('just some text')).toEqual({ ok: false, code: 'notFormLink' });
    expect(await connectForm(`https://example.com/forms/d/${FORM_ID}/edit`)).toEqual({
      ok: false,
      code: 'notFormLink',
    });
    expect(await formRows()).toHaveLength(0);
  });

  it('refuses a Form that is already connected and keeps one row', async () => {
    await connectForm(EDITOR_URL);
    expect(await connectForm(`${EDITOR_URL}?usp=drive_link`)).toEqual({
      ok: false,
      code: 'alreadyConnected',
    });
    expect(await formRows()).toHaveLength(1);
  });

  it('reconnects a disconnected Form on the same row with its previous Identity Fields', async () => {
    const form = await insertForm({
      googleFormId: FORM_ID,
      connected: false,
      connectedAt: new Date('2026-11-01T10:00:00Z'),
      disconnectedAt: new Date('2026-11-15T10:00:00Z'),
      nameMode: 'split',
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
      nameFieldManual: true,
      groupFieldManual: true,
    });

    expect(await connectForm(EDITOR_URL)).toEqual({ ok: true, reconnected: true });

    const rows = await formRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: form.id,
      connected: true,
      disconnectedAt: null,
      nameMode: 'split',
      fullNameQuestion: null,
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
      nameFieldManual: true,
      groupFieldManual: true,
    });
    expect(rows[0].connectedAt.getTime()).toBeGreaterThan(form.connectedAt.getTime());
  });
});

describe('disconnectForm', () => {
  it('keeps the Form, its Submissions, its Identity Fields and its Sync error', async () => {
    const form = await insertForm({ fullNameQuestion: 'ПІБ', groupQuestion: 'Група', nameFieldManual: true });
    const student = await insertStudent();
    await insertSubmission({ formId: form.id, studentId: student.id });
    await insertSubmission({ formId: form.id });
    await db
      .insert(syncErrors)
      .values({ formId: form.id, kind: 'cannot_open_form', message: 'Exception', occurredAt: new Date() });

    await disconnectForm(form.id);

    const [row] = await db.select().from(forms).where(eq(forms.id, form.id));
    expect(row).toMatchObject({
      connected: false,
      fullNameQuestion: 'ПІБ',
      groupQuestion: 'Група',
      nameFieldManual: true,
    });
    expect(row.disconnectedAt).toBeInstanceOf(Date);
    expect(await db.select().from(submissions).where(eq(submissions.formId, form.id))).toHaveLength(2);
    expect(await db.select().from(syncErrors).where(eq(syncErrors.formId, form.id))).toHaveLength(1);
  });

  it('lets the same editor link reconnect the Form with its previous Identity Fields', async () => {
    await connectForm(EDITOR_URL);
    const [created] = await formRows();
    await db
      .update(forms)
      .set({ fullNameQuestion: 'ПІБ', groupQuestion: 'Група', groupFieldManual: true })
      .where(eq(forms.id, created.id));

    await disconnectForm(created.id);
    expect(await connectForm(EDITOR_URL)).toEqual({ ok: true, reconnected: true });

    const rows = await formRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: created.id,
      connected: true,
      disconnectedAt: null,
      fullNameQuestion: 'ПІБ',
      groupQuestion: 'Група',
      groupFieldManual: true,
    });
  });
});

describe('listForms', () => {
  it('returns an empty list when no Form is known', async () => {
    expect(await listForms()).toEqual([]);
  });

  it('counts Submissions and returns the latest Submission time per Form', async () => {
    const form = await insertForm({ fullNameQuestion: 'ПІБ', groupQuestion: 'Група', currentQuestions: ['ПІБ', 'Група'] });
    const other = await insertForm({ fullNameQuestion: 'ПІБ', groupQuestion: 'Група', currentQuestions: ['ПІБ', 'Група'] });
    const student = await insertStudent();
    const latest = new Date('2026-11-30T09:15:00.123Z');
    await insertSubmission({ formId: form.id, submittedAt: new Date('2026-11-01T08:00:00Z') });
    await insertSubmission({ formId: form.id, submittedAt: latest, studentId: student.id });
    await insertSubmission({ formId: form.id, submittedAt: new Date('2026-11-20T08:00:00Z') });
    await insertSubmission({ formId: other.id, submittedAt: new Date('2026-10-01T08:00:00Z') });

    const list = await listForms();
    const byId = new Map(list.map((item) => [item.id, item]));
    expect(byId.get(form.id)).toMatchObject({ submissionCount: 3, latestSubmittedAt: latest, warnings: [] });
    expect(byId.get(other.id)).toMatchObject({
      submissionCount: 1,
      latestSubmittedAt: new Date('2026-10-01T08:00:00Z'),
    });
  });

  it('returns a null title, zero Submissions and no error before the first Sync', async () => {
    await connectForm(EDITOR_URL);

    const [item] = await listForms();
    expect(item).toMatchObject({
      googleFormId: FORM_ID,
      editorUrl: EDITOR_URL,
      title: null,
      connected: true,
      submissionCount: 0,
      latestSubmittedAt: null,
      error: null,
      warnings: ['nameMissing', 'groupMissing'],
    });
  });

  it('derives the warnings from the stored Identity Fields', async () => {
    const partial = await insertForm({
      fullNameQuestion: 'Прізвище',
      groupQuestion: 'Група',
      nameDetectedPartial: true,
      currentQuestions: ['Прізвище', 'Група'],
    });
    const gone = await insertForm({
      nameMode: 'split',
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
      currentQuestions: ['Прізвище', 'Група'],
    });
    const noGroup = await insertForm({ fullNameQuestion: 'ПІБ', currentQuestions: ['ПІБ'] });

    const byId = new Map((await listForms()).map((item) => [item.id, item.warnings]));
    expect(byId.get(partial.id)).toEqual(['namePartial']);
    expect(byId.get(gone.id)).toEqual(['questionGone']);
    expect(byId.get(noGroup.id)).toEqual(['groupMissing']);
  });

  it('returns the stored Sync error of a Form', async () => {
    const form = await insertForm();
    const occurredAt = new Date('2026-12-01T07:30:00.000Z');
    await db
      .insert(syncErrors)
      .values({ formId: form.id, kind: 'read_failed', message: 'Service unavailable', occurredAt });

    const [item] = await listForms();
    expect(item.error).toEqual({ kind: 'read_failed', message: 'Service unavailable', occurredAt });
  });

  it('lists connected Forms first, then disconnected ones, newest first within each', async () => {
    const at = (day: number) => new Date(`2026-11-${String(day).padStart(2, '0')}T10:00:00Z`);
    const connectedOld = await insertForm({ createdAt: at(1) });
    const disconnectedNew = await insertForm({ createdAt: at(9), connected: false, disconnectedAt: at(10) });
    const connectedNew = await insertForm({ createdAt: at(5) });
    const disconnectedOld = await insertForm({ createdAt: at(2), connected: false, disconnectedAt: at(3) });

    expect((await listForms()).map((item) => [item.id, item.connected])).toEqual([
      [connectedNew.id, true],
      [connectedOld.id, true],
      [disconnectedNew.id, false],
      [disconnectedOld.id, false],
    ]);
  });
});

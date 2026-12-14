import { asc, eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { updateIdentityFieldsAction } from '@/app/(app)/forms/[formId]/actions';
import { db } from '@/lib/db/client';
import { forms, students, submissions, type Answer } from '@/lib/db/schema';
import { getFormSettings, rematchFormNow } from '@/lib/services/forms';
import { insertForm, insertStudent, insertSubmission } from './helpers/db';

const CONFIG = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: 'Група',
} as const;

// cookies() is unavailable outside a Next request, so the session check is mocked.
vi.mock('@/lib/auth/dal', () => ({ requireSession: vi.fn(async () => ({ id: 'test-session' })) }));

// revalidatePath() needs a Next request context as well.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const answers = (...titles: string[]): Answer[] => titles.map((q) => ({ q, a: 'x' }));

describe('getFormSettings', () => {
  it('returns null for an unknown Form and for an id that is not a UUID', async () => {
    expect(await getFormSettings('7c9e6679-7425-40de-944b-e07fc1f09a01')).toBeNull();
    expect(await getFormSettings('not-a-form')).toBeNull();
  });

  it('returns the Form, its config, the current questions, warnings and the Submission count', async () => {
    const form = await insertForm({
      title: 'Лабораторна робота 3',
      currentQuestions: ['ПІБ', 'Номер'],
      ...CONFIG,
    });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ', 'Група') });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ', 'Група') });

    const settings = await getFormSettings(form.id);

    expect(settings).toMatchObject({
      form: { id: form.id, googleFormId: form.googleFormId, editorUrl: form.editorUrl, title: 'Лабораторна робота 3', connected: true },
      config: CONFIG,
      currentQuestions: ['ПІБ', 'Номер'],
      // «Група» is configured but no longer in the Form.
      warnings: ['questionGone'],
      submissionCount: 2,
      // Both were stored Unmatched before the fields were set.
      unmatchedFieldsUnsetCount: 2,
    });
  });

  it('orders options: current questions in Form order, then removed titles in first-appearance order', async () => {
    const form = await insertForm({ currentQuestions: ['Група', 'ПІБ', 'Коментар'] });
    // Inserted out of time order: first appearance follows submittedAt, then the Answer order.
    await insertSubmission({
      formId: form.id,
      submittedAt: new Date('2026-11-20T10:00:00Z'),
      answers: answers('ПІБ', 'Стара група', 'Група', 'Друге питання'),
    });
    await insertSubmission({
      formId: form.id,
      submittedAt: new Date('2026-11-10T10:00:00Z'),
      answers: answers('Прізвище', 'ПІБ', 'Перше питання'),
    });
    await insertSubmission({ answers: answers('Інша форма') }); // another Form

    const settings = await getFormSettings(form.id);

    expect(settings?.options).toEqual([
      'Група',
      'ПІБ',
      'Коментар',
      'Прізвище',
      'Перше питання',
      'Стара група',
      'Друге питання',
    ]);
  });

  it('counts Unmatched Submissions with unset fields for the banner only once all fields are set', async () => {
    const form = await insertForm({ currentQuestions: ['ПІБ', 'Група'], ...CONFIG, groupQuestion: null });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ', 'Група') });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ', 'Група') });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ'), unmatchedReason: 'identity_answer_empty' });
    await insertSubmission({ formId: form.id, answers: answers('ПІБ', 'Група'), studentId: (await insertStudent()).id });

    // The Group field is unset: a re-match could not match them yet.
    expect((await getFormSettings(form.id))?.unmatchedFieldsUnsetCount).toBe(0);
    expect((await getFormSettings(form.id))?.warnings).toEqual(['groupMissing']);

    // Auto-detection later fills the Group field, as a Sync would.
    await db.update(forms).set({ groupQuestion: 'Група' }).where(eq(forms.id, form.id));

    const settings = await getFormSettings(form.id);
    expect(settings?.unmatchedFieldsUnsetCount).toBe(2);
    expect(settings?.submissionCount).toBe(4);
    expect(settings?.warnings).toEqual([]);
  });
});

describe('updateIdentityFieldsAction: patronymic question', () => {
  const SPLIT = {
    nameMode: 'split',
    fullNameQuestion: null,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: null,
    groupQuestion: 'Група',
  } as const;

  async function splitForm() {
    return insertForm({ currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'], ...SPLIT });
  }

  async function formRow(formId: string) {
    const [row] = await db.select().from(forms).where(eq(forms.id, formId));
    return row;
  }

  it('refuses a patronymic without surname and first name with its code and leaves the Form unchanged', async () => {
    const form = await splitForm();
    const before = await formRow(form.id);

    const result = await updateIdentityFieldsAction(form.id, {
      ...SPLIT,
      surnameQuestion: null,
      firstNameQuestion: null,
      patronymicQuestion: 'По батькові',
    });

    expect(result).toEqual({ ok: false, code: 'patronymicWithoutName' });
    expect(await formRow(form.id)).toEqual(before);
  });

  it('refuses the same question for the patronymic and the Group with duplicateRole and leaves the Form unchanged', async () => {
    const form = await splitForm();
    const before = await formRow(form.id);

    const result = await updateIdentityFieldsAction(form.id, { ...SPLIT, patronymicQuestion: 'Група' });

    expect(result).toEqual({ ok: false, code: 'duplicateRole' });
    expect(await formRow(form.id)).toEqual(before);
  });

  it('rejects a direct database update of a single-mode Form with a patronymic question', async () => {
    const form = await insertForm({ currentQuestions: ['ПІБ', 'По батькові', 'Група'], ...CONFIG });

    await expect(
      db.update(forms).set({ patronymicQuestion: 'По батькові' }).where(eq(forms.id, form.id)),
    ).rejects.toThrow();
    expect((await formRow(form.id))?.patronymicQuestion).toBeNull();
  });
});

describe('getFormSettings: unused patronymic question', () => {
  const SPLIT = {
    nameMode: 'split',
    fullNameQuestion: null,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: null,
    groupQuestion: 'Група',
  } as const;
  const QUESTIONS = ['Прізвище', "Ім'я", 'По батькові', 'Група'];

  it('names the question for a split Form without patronymic, whether its fields are auto-set, Teacher-set or migrated', async () => {
    const auto = await insertForm({ currentQuestions: QUESTIONS, ...SPLIT });
    const teacherSet = await insertForm({
      currentQuestions: QUESTIONS,
      ...SPLIT,
      nameFieldManual: true,
      groupFieldManual: true,
    });
    // As the migration left a Form connected before the patronymic existed: the column is unset.
    const migrated = await insertForm({
      currentQuestions: ['Прізвище', "Ім'я", 'Група', 'По-батькові'],
      nameMode: 'split',
      surnameQuestion: 'Прізвище',
      firstNameQuestion: "Ім'я",
      groupQuestion: 'Група',
    });

    expect((await getFormSettings(auto.id))?.unusedPatronymicQuestion).toBe('По батькові');
    expect((await getFormSettings(teacherSet.id))?.unusedPatronymicQuestion).toBe('По батькові');
    expect((await getFormSettings(migrated.id))?.unusedPatronymicQuestion).toBe('По-батькові');
  });

  it('is null once the question is assigned, after it leaves the Form, and in single mode', async () => {
    const assigned = await insertForm({ currentQuestions: QUESTIONS, ...SPLIT, patronymicQuestion: 'По батькові' });
    const gone = await insertForm({ currentQuestions: ['Прізвище', "Ім'я", 'Група'], ...SPLIT });
    const single = await insertForm({ currentQuestions: ['ПІБ', 'По батькові', 'Група'], ...CONFIG });

    expect((await getFormSettings(assigned.id))?.unusedPatronymicQuestion).toBeNull();
    expect((await getFormSettings(gone.id))?.unusedPatronymicQuestion).toBeNull();
    expect((await getFormSettings(single.id))?.unusedPatronymicQuestion).toBeNull();
  });

  it('assigns the question through the hint action: no Submission moves and the displayed names change', async () => {
    const form = await insertForm({ currentQuestions: QUESTIONS, ...SPLIT });
    const split = (surname: string, first: string, patronymic: string): Answer[] => [
      { q: 'Прізвище', a: surname },
      { q: "Ім'я", a: first },
      { q: 'По батькові', a: patronymic },
      { q: 'Група', a: 'ІТ-21' },
    ];
    await insertSubmission({ formId: form.id, answers: split('Коваль', 'Ірина', 'Петрівна') });
    await insertSubmission({ formId: form.id, answers: split('Петренко', 'Іван', 'Олегович') });
    await insertSubmission({ formId: form.id, answers: split('', 'Олена', 'Іванівна') });
    await rematchFormNow(form.id);

    const assignments = async () =>
      db
        .select({
          id: submissions.id,
          studentId: submissions.studentId,
          assignment: submissions.assignment,
          unmatchedReason: submissions.unmatchedReason,
        })
        .from(submissions)
        .orderBy(asc(submissions.id));
    const names = async () =>
      (await db.select().from(students).orderBy(asc(students.normalizedName))).map((s) => [s.id, s.fullName]);

    const before = await assignments();
    const studentIds = (await names()).map(([id]) => id);
    expect((await names()).map(([, name]) => name)).toEqual(['Коваль Ірина', 'Петренко Іван']);

    const settings = await getFormSettings(form.id);
    const question = settings?.unusedPatronymicQuestion;
    expect(question).toBe('По батькові');
    if (settings === null || question == null) return;

    const result = await updateIdentityFieldsAction(form.id, { ...settings.config, patronymicQuestion: question });

    expect(result).toEqual({ ok: true });
    expect(await assignments()).toEqual(before);
    expect((await names()).map(([id]) => id)).toEqual(studentIds);
    expect((await names()).map(([, name]) => name)).toEqual(['Коваль Ірина Петрівна', 'Петренко Іван Олегович']);
    expect((await getFormSettings(form.id))?.unusedPatronymicQuestion).toBeNull();
  });
});

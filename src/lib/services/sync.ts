import { and, asc, eq, gte, inArray, max, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { db, type Tx, withIdentityLock } from '@/lib/db/client';
import { forms, submissions, syncErrors, syncState, type Answer } from '@/lib/db/schema';
import {
  detectedNameFields,
  detectIdentityFields,
  hasNameFields,
  type IdentityConfig,
  type StoredIdentityConfig,
} from '@/lib/domain/detect';
import { readIdentity } from '@/lib/domain/identity';
import { dedupeTitles } from '@/lib/domain/normalize';
import { recomputeDisplayNames } from '@/lib/services/displayNames';
import { IdentityResolver } from '@/lib/services/matching';
import {
  CONTRACT_VERSION,
  SYNC_BATCH_SIZE,
  SYNC_OVERLAP_SECONDS,
  SubmissionZ,
  type ErrorReport,
  type PostBody,
  type SyncFormsResponse,
  type SyncMode,
} from '@/lib/sync/syncContract';

export async function markSyncSuccess(tx: Tx, scriptVersion: number | null): Promise<void> {
  const set =
    scriptVersion === null
      ? { lastSuccessAt: sql`now()` }
      : { lastSuccessAt: sql`now()`, lastScriptVersion: scriptVersion };
  await tx
    .insert(syncState)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: syncState.id, set });
}

export async function getSyncForms(mode: SyncMode, scriptVersion: number | null): Promise<SyncFormsResponse> {
  return db.transaction(async (tx) => {
    const connected = await tx
      .select({ id: forms.id, googleFormId: forms.googleFormId })
      .from(forms)
      .where(eq(forms.connected, true))
      .orderBy(asc(forms.createdAt));
    const ids = connected.map((form) => form.id);

    const watermarks = new Map<string, Date>();
    if (ids.length > 0) {
      const rows = await tx
        .select({ formId: submissions.formId, watermark: max(submissions.submittedAt) })
        .from(submissions)
        .where(inArray(submissions.formId, ids))
        .groupBy(submissions.formId);
      for (const row of rows) {
        if (row.watermark !== null) watermarks.set(row.formId, row.watermark);
      }
    }

    const since = new Map<string, Date>();
    if (mode === 'incremental') {
      for (const [formId, watermark] of watermarks) {
        since.set(formId, new Date(watermark.getTime() - SYNC_OVERLAP_SECONDS * 1000));
      }
    }

    const known = new Map<string, { responseId: string; submittedAt: string }[]>();
    let knownFilter;
    if (mode === 'full' && ids.length > 0) {
      knownFilter = inArray(submissions.formId, ids);
    } else if (since.size > 0) {
      const ranges = [];
      for (const [formId, from] of since) {
        ranges.push(and(eq(submissions.formId, formId), gte(submissions.submittedAt, from)));
      }
      knownFilter = or(...ranges);
    }
    if (knownFilter) {
      const rows = await tx
        .select({
          formId: submissions.formId,
          responseId: submissions.responseId,
          submittedAt: submissions.submittedAt,
        })
        .from(submissions)
        .where(knownFilter)
        .orderBy(asc(submissions.submittedAt));
      for (const row of rows) {
        const list = known.get(row.formId) ?? [];
        list.push({ responseId: row.responseId, submittedAt: row.submittedAt.toISOString() });
        known.set(row.formId, list);
      }
    }

    await markSyncSuccess(tx, scriptVersion);

    return {
      contractVersion: CONTRACT_VERSION,
      serverTime: new Date().toISOString(),
      mode,
      batchSize: SYNC_BATCH_SIZE,
      overlapSeconds: SYNC_OVERLAP_SECONDS,
      forms: connected.map((form) => ({
        formId: form.googleFormId,
        watermark: watermarks.get(form.id)?.toISOString() ?? null,
        since: since.get(form.id)?.toISOString() ?? null,
        known: known.get(form.id) ?? [],
      })),
    };
  });
}

export type RecordSyncErrorResult = 'unknown' | 'ignored' | 'stored';

export async function recordSyncError(
  report: ErrorReport,
  scriptVersion: number | null,
): Promise<RecordSyncErrorResult> {
  return db.transaction(async (tx) => {
    const [form] = await tx
      .select({ id: forms.id, connected: forms.connected })
      .from(forms)
      .where(eq(forms.googleFormId, report.formId))
      .limit(1);
    if (!form) return 'unknown';

    if (!form.connected) {
      await markSyncSuccess(tx, scriptVersion);
      return 'ignored';
    }

    const error = { kind: report.kind, message: report.message, occurredAt: sql`now()` };
    await tx
      .insert(syncErrors)
      .values({ formId: form.id, ...error })
      .onConflictDoUpdate({ target: syncErrors.formId, set: error });
    await markSyncSuccess(tx, scriptVersion);
    return 'stored';
  });
}

export type RejectReason =
  'missing_response_id' | 'invalid_submitted_at' | 'invalid_item' | 'response_id_conflict';

export type RejectedSubmission = { index: number; responseId: string | null; reason: RejectReason };

export type IngestResponse = {
  ok: true;
  formId: string;
  inserted: number;
  updated: number;
  unchanged: number;
  stale: number;
  unmatched: number;
  rejected: RejectedSubmission[];
};

export type IngestResult =
  { status: 'unknown_form' } | { status: 'form_disconnected' } | { status: 'ok'; response: IngestResponse };

type FormRow = StoredIdentityConfig & {
  id: string;
  connected: boolean;
  nameFieldManual: boolean;
  groupFieldManual: boolean;
};

type IdentityUpdate = Partial<StoredIdentityConfig> & { nameDetectedPartial?: boolean };

type Assignment =
  | { studentId: string; assignment: 'auto'; unmatchedReason: null }
  | {
      studentId: null;
      assignment: null;
      unmatchedReason: 'identity_fields_unset' | 'identity_answer_empty';
    };

type NewSubmission = typeof submissions.$inferInsert & Assignment;

type Known = {
  id: string | null;
  formId: string;
  submittedAt: Date;
  studentId: string | null;
  insert: NewSubmission | null;
};

const isSet = (question: string | null): question is string => question !== null;

function detectUnsetFields(questions: readonly string[], form: FormRow): IdentityUpdate {
  // Ручні налаштування залишаємо без змін
  const fillName = !form.nameFieldManual && !hasNameFields(form);
  const fillGroup = !form.groupFieldManual && form.groupQuestion === null;
  if (!fillName && !fillGroup) return {};

  const exclude = new Set(
    [
      form.fullNameQuestion,
      form.surnameQuestion,
      form.firstNameQuestion,
      form.patronymicQuestion,
      form.groupQuestion,
    ].filter(isSet),
  );
  const detected = detectIdentityFields(questions, exclude);

  const update: IdentityUpdate = fillName && detected.name ? detectedNameFields(detected.name) : {};
  if (fillGroup && detected.group !== null) update.groupQuestion = detected.group;
  return update;
}

async function matchSubmission(
  resolver: IdentityResolver,
  answers: readonly Answer[],
  cfg: IdentityConfig,
): Promise<Assignment> {
  const identity = readIdentity(answers, cfg);
  if (!identity.ok) return { studentId: null, assignment: null, unmatchedReason: identity.reason };
  const { studentId } = await resolver.resolveStudent(identity);
  return { studentId, assignment: 'auto', unmatchedReason: null };
}

function rejectReason(error: z.ZodError): RejectReason {
  const fields = new Set(error.issues.map((issue) => issue.path[0]));
  if (fields.has('responseId')) return 'missing_response_id';
  if (fields.has('submittedAt')) return 'invalid_submitted_at';
  return 'invalid_item';
}

function itemResponseId(item: unknown): string | null {
  if (typeof item !== 'object' || item === null) return null;
  const parsed = SubmissionZ.shape.responseId.safeParse((item as Record<string, unknown>).responseId);
  return parsed.success ? parsed.data : null;
}

type ValidSubmission = {
  index: number;
  responseId: string;
  submittedAt: Date;
  answers: Answer[];
};

async function loadFormForSync(tx: Tx, googleFormId: string) {
  const [form] = await tx
    .select({
      id: forms.id,
      connected: forms.connected,
      nameMode: forms.nameMode,
      fullNameQuestion: forms.fullNameQuestion,
      surnameQuestion: forms.surnameQuestion,
      firstNameQuestion: forms.firstNameQuestion,
      patronymicQuestion: forms.patronymicQuestion,
      groupQuestion: forms.groupQuestion,
      nameFieldManual: forms.nameFieldManual,
      groupFieldManual: forms.groupFieldManual,
    })
    .from(forms)
    .where(eq(forms.googleFormId, googleFormId))
    .for('update');
  return form;
}

async function updateFormQuestions(tx: Tx, form: FormRow, body: PostBody): Promise<StoredIdentityConfig> {
  const questions = dedupeTitles(body.questions);
  const identityUpdate = detectUnsetFields(questions, form);
  await tx
    .update(forms)
    .set({
      title: body.title,
      currentQuestions: questions,
      firstSyncedAt: sql`coalesce(${forms.firstSyncedAt}, now())`,
      lastPostAt: sql`now()`,
      ...identityUpdate,
    })
    .where(eq(forms.id, form.id));
  return { ...form, ...identityUpdate };
}

function validateSubmissions(items: unknown[]) {
  const valid: ValidSubmission[] = [];
  const rejected: RejectedSubmission[] = [];

  // Одна помилка не зупиняє весь пакет
  for (const [index, item] of items.entries()) {
    const parsed = SubmissionZ.safeParse(item);
    if (!parsed.success) {
      rejected.push({ index, responseId: itemResponseId(item), reason: rejectReason(parsed.error) });
      continue;
    }
    const { responseId, answers } = parsed.data;
    const submittedAt = new Date(parsed.data.submittedAt);
    if (Number.isNaN(submittedAt.getTime())) {
      rejected.push({ index, responseId, reason: 'invalid_submitted_at' });
      continue;
    }
    const titles = dedupeTitles(answers.map((answer) => answer.q));
    valid.push({
      index,
      responseId,
      submittedAt,
      answers: answers.map((answer, i) => ({ ...answer, q: titles[i] })),
    });
  }
  return { valid, rejected };
}

async function loadKnownSubmissions(tx: Tx, valid: ValidSubmission[]) {
  const known = new Map<string, Known>();
  if (valid.length === 0) return known;

  const responseIds = new Set(valid.map((item) => item.responseId));
  const rows = await tx
    .select({
      id: submissions.id,
      responseId: submissions.responseId,
      formId: submissions.formId,
      submittedAt: submissions.submittedAt,
      studentId: submissions.studentId,
    })
    .from(submissions)
    .where(inArray(submissions.responseId, [...responseIds]));
  for (const { responseId, ...row } of rows) {
    known.set(responseId, { ...row, insert: null });
  }
  return known;
}

async function saveSubmissions(
  tx: Tx,
  formId: string,
  config: StoredIdentityConfig,
  valid: ValidSubmission[],
  rejected: RejectedSubmission[],
) {
  const known = await loadKnownSubmissions(tx, valid);
  const resolver = new IdentityResolver(tx);
  const counts = { inserted: 0, updated: 0, unchanged: 0, stale: 0 };
  const inserts: NewSubmission[] = [];
  const writtenUnmatched = new Map<string, boolean>();
  const affected = new Set<string>();

  for (const item of valid) {
    const { index, responseId, submittedAt, answers } = item;
    const stored = known.get(responseId);

    if (stored === undefined) {
      const assignment = await matchSubmission(resolver, answers, config);
      const row: NewSubmission = { formId, responseId, submittedAt, answers, ...assignment };
      inserts.push(row);
      // У пакеті може бути кілька версій однієї відповіді
      known.set(responseId, { id: null, formId, submittedAt, studentId: assignment.studentId, insert: row });
      writtenUnmatched.set(responseId, assignment.studentId === null);
      if (assignment.studentId !== null) affected.add(assignment.studentId);
      counts.inserted += 1;
      continue;
    }

    if (stored.formId !== formId) {
      rejected.push({ index, responseId, reason: 'response_id_conflict' });
      continue;
    }

    const diff = submittedAt.getTime() - stored.submittedAt.getTime();
    if (diff === 0) {
      counts.unchanged += 1;
      continue;
    }
    if (diff < 0) {
      counts.stale += 1;
      continue;
    }

    // Повторно шукаємо студента тільки для нерозпізнаних подань
    const rematch = stored.studentId === null ? await matchSubmission(resolver, answers, config) : null;
    if (stored.insert !== null) {
      Object.assign(stored.insert, { submittedAt, answers }, rematch);
    } else if (stored.id !== null) {
      await tx
        .update(submissions)
        .set({ answers, submittedAt, updatedAt: sql`now()`, ...rematch })
        .where(eq(submissions.id, stored.id));
    }
    stored.submittedAt = submittedAt;
    if (rematch !== null) stored.studentId = rematch.studentId;
    if (stored.studentId !== null) affected.add(stored.studentId);
    writtenUnmatched.set(responseId, stored.studentId === null);
    counts.updated += 1;
  }

  if (inserts.length > 0) await tx.insert(submissions).values(inserts);

  if (config.nameMode === 'split' && config.patronymicQuestion !== null) {
    await recomputeDisplayNames(tx, affected);
  }
  return { ...counts, unmatched: [...writtenUnmatched.values()].filter(Boolean).length };
}

export async function ingestBatch(body: PostBody, scriptVersion: number | null): Promise<IngestResult> {
  return withIdentityLock(async (tx) => {
    const form = await loadFormForSync(tx, body.formId);
    if (!form) return { status: 'unknown_form' };
    if (!form.connected) return { status: 'form_disconnected' };

    const config = await updateFormQuestions(tx, form, body);
    const { valid, rejected } = validateSubmissions(body.submissions);
    const counts = await saveSubmissions(tx, form.id, config, valid, rejected);

    await tx.delete(syncErrors).where(eq(syncErrors.formId, form.id));
    await markSyncSuccess(tx, scriptVersion);

    return {
      status: 'ok',
      response: {
        ok: true,
        formId: body.formId,
        ...counts,
        rejected: rejected.sort((a, b) => a.index - b.index),
      },
    };
  });
}

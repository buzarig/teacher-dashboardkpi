import { and, asc, eq, gte, inArray, max, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { db, type Tx } from '@/lib/db/client';
import { forms, submissions, syncErrors, syncState, type Answer } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { detectIdentityFields, type IdentityConfig, type StoredIdentityConfig } from '@/lib/domain/detect';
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

/**
 * Records a successful Sync request: `last_success_at = now()`, and the script version when the
 * request carried one. Runs in the caller's transaction, so it commits together with the work.
 */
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

/**
 * The Connected Forms with what is already stored for each (design 8.1). The server is the
 * source of truth: `watermark` is the newest stored timestamp, `since` is the watermark minus the
 * overlap window (null in full mode or without data), and `known` lists the stored Submissions
 * from `since` on (all of them in full mode).
 */
export async function getSyncForms(
  mode: SyncMode,
  scriptVersion: number | null,
): Promise<SyncFormsResponse> {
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
    const knownFilter =
      mode === 'full'
        ? ids.length > 0
          ? inArray(submissions.formId, ids)
          : undefined
        : since.size > 0
          ? or(
              ...[...since].map(([formId, from]) =>
                and(eq(submissions.formId, formId), gte(submissions.submittedAt, from)),
              ),
            )
          : undefined;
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

/**
 * Stores the latest error reported for a Connected Form (one row per Form, replaced on each
 * report). Reports for a disconnected Form are ignored; an unknown Form ID is reported back.
 */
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

// ---------- POST /api/sync/submissions ----------

export type RejectReason =
  | 'missing_response_id'
  | 'invalid_submitted_at'
  | 'invalid_item'
  | 'response_id_conflict';

export type RejectedSubmission = { index: number; responseId: string | null; reason: RejectReason };

/** Body of a successful reply to `POST /api/sync/submissions` (design 8.1). */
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
  | { status: 'unknown_form' }
  | { status: 'form_disconnected' }
  | { status: 'ok'; response: IngestResponse };

type FormRow = StoredIdentityConfig & {
  id: string;
  connected: boolean;
  nameFieldManual: boolean;
  groupFieldManual: boolean;
};

type IdentityUpdate = Partial<
  Pick<
    typeof forms.$inferInsert,
    | 'nameMode'
    | 'fullNameQuestion'
    | 'surnameQuestion'
    | 'firstNameQuestion'
    | 'patronymicQuestion'
    | 'groupQuestion'
    | 'nameDetectedPartial'
  >
>;

type Assignment =
  | { studentId: string; assignment: 'auto'; unmatchedReason: null }
  | {
      studentId: null;
      assignment: null;
      unmatchedReason: 'identity_fields_unset' | 'identity_answer_empty';
    };

type NewSubmission = typeof submissions.$inferInsert & Assignment;

/** What is known about one `responseId`: stored before this POST (`id`) or inserted by it (`insert`). */
type Known = {
  id: string | null;
  formId: string;
  submittedAt: Date;
  studentId: string | null;
  insert: NewSubmission | null;
};

const isSet = (question: string | null): question is string => question !== null;

/**
 * Auto-detects the Identity Fields that are unset and not Teacher-set (design 6.1). Questions held
 * by a field that detection keeps (Teacher-set fields and auto-detected fields that are already
 * set) are excluded from every role; unset fields hold no question. Returns only the columns of
 * the fields being filled. A patronymic question is stored only when the name field is filled in
 * split mode, so it is never added to a name field that is already set.
 */
function detectUnsetFields(questions: readonly string[], form: FormRow): IdentityUpdate {
  const nameSet =
    form.nameMode === 'single'
      ? form.fullNameQuestion !== null
      : form.surnameQuestion !== null && form.firstNameQuestion !== null;
  const fillName = !form.nameFieldManual && !nameSet;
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

  const update: IdentityUpdate = {};
  if (fillName && detected.name !== null) {
    if (detected.name.mode === 'single') {
      Object.assign(update, {
        nameMode: 'single',
        fullNameQuestion: detected.name.question,
        surnameQuestion: null,
        firstNameQuestion: null,
        patronymicQuestion: null,
        nameDetectedPartial: detected.name.partial,
      } satisfies IdentityUpdate);
    } else {
      Object.assign(update, {
        nameMode: 'split',
        fullNameQuestion: null,
        surnameQuestion: detected.name.surname,
        firstNameQuestion: detected.name.firstName,
        patronymicQuestion: detected.name.patronymic,
        nameDetectedPartial: false,
      } satisfies IdentityUpdate);
    }
  }
  if (fillGroup && detected.group !== null) update.groupQuestion = detected.group;
  return update;
}

/** Matches one Submission by the Form's Identity Fields, or says why it stays Unmatched. */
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

/** Reason for rejecting an item that failed `SubmissionZ`. */
function rejectReason(error: z.ZodError): RejectReason {
  const fields = new Set(error.issues.map((issue) => issue.path[0]));
  if (fields.has('responseId')) return 'missing_response_id';
  if (fields.has('submittedAt')) return 'invalid_submitted_at';
  return 'invalid_item';
}

/** The item's `responseId` when it is valid, so a rejection can name it. */
function itemResponseId(item: unknown): string | null {
  if (typeof item !== 'object' || item === null) return null;
  const parsed = SubmissionZ.shape.responseId.safeParse((item as Record<string, unknown>).responseId);
  return parsed.success ? parsed.data : null;
}

/**
 * Stores one batch of Submissions for one Connected Form in a single transaction under the
 * identity lock (design 8.3). Idempotent by `responseId`: a re-sent item is unchanged, an item
 * with a newer timestamp replaces the stored Answers and keeps the assignment, an older one is
 * ignored. Submissions missing from the batch are never touched.
 */
export async function ingestBatch(body: PostBody, scriptVersion: number | null): Promise<IngestResult> {
  return withIdentityLock(async (tx) => {
    // 1. Lock the Form row.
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
      .where(eq(forms.googleFormId, body.formId))
      .for('update');
    if (!form) return { status: 'unknown_form' };
    if (!form.connected) return { status: 'form_disconnected' };

    // 2–3. Title, current questions and auto-detection of unset Identity Fields.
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
    const cfg: StoredIdentityConfig = {
      nameMode: identityUpdate.nameMode ?? form.nameMode,
      fullNameQuestion:
        identityUpdate.fullNameQuestion !== undefined ? identityUpdate.fullNameQuestion : form.fullNameQuestion,
      surnameQuestion:
        identityUpdate.surnameQuestion !== undefined ? identityUpdate.surnameQuestion : form.surnameQuestion,
      firstNameQuestion:
        identityUpdate.firstNameQuestion !== undefined ? identityUpdate.firstNameQuestion : form.firstNameQuestion,
      patronymicQuestion:
        identityUpdate.patronymicQuestion !== undefined ? identityUpdate.patronymicQuestion : form.patronymicQuestion,
      groupQuestion: identityUpdate.groupQuestion !== undefined ? identityUpdate.groupQuestion : form.groupQuestion,
    };

    // 4. Validate each item; unique titles within each Submission.
    const rejected: RejectedSubmission[] = [];
    const valid: { index: number; responseId: string; submittedAt: Date; answers: Answer[] }[] = [];
    body.submissions.forEach((item, index) => {
      const parsed = SubmissionZ.safeParse(item);
      if (!parsed.success) {
        rejected.push({ index, responseId: itemResponseId(item), reason: rejectReason(parsed.error) });
        return;
      }
      const { responseId, answers } = parsed.data;
      const submittedAt = new Date(parsed.data.submittedAt);
      if (Number.isNaN(submittedAt.getTime())) {
        rejected.push({ index, responseId, reason: 'invalid_submitted_at' });
        return;
      }
      const titles = dedupeTitles(answers.map((answer) => answer.q));
      valid.push({
        index,
        responseId,
        submittedAt,
        answers: answers.map((answer, i) => ({ ...answer, q: titles[i] })),
      });
    });

    // 5. What is already stored.
    const known = new Map<string, Known>();
    if (valid.length > 0) {
      const rows = await tx
        .select({
          id: submissions.id,
          responseId: submissions.responseId,
          formId: submissions.formId,
          submittedAt: submissions.submittedAt,
          studentId: submissions.studentId,
        })
        .from(submissions)
        .where(inArray(submissions.responseId, [...new Set(valid.map((item) => item.responseId))]));
      for (const row of rows) {
        known.set(row.responseId, {
          id: row.id,
          formId: row.formId,
          submittedAt: row.submittedAt,
          studentId: row.studentId,
          insert: null,
        });
      }
    }

    // 6. Classify each valid item. An item repeated within the batch is compared with the
    //    earlier one, as if that one had been stored. `affected` collects the Students that
    //    receive an inserted Submission, keep an edited one or get a newly matched one.
    const resolver = new IdentityResolver(tx);
    const counts = { inserted: 0, updated: 0, unchanged: 0, stale: 0 };
    const inserts: NewSubmission[] = [];
    const writtenUnmatched = new Map<string, boolean>();
    const affected = new Set<string>();

    for (const item of valid) {
      const { index, responseId, submittedAt, answers } = item;
      const stored = known.get(responseId);

      if (stored === undefined) {
        const assignment = await matchSubmission(resolver, answers, cfg);
        const row: NewSubmission = { formId: form.id, responseId, submittedAt, answers, ...assignment };
        inserts.push(row);
        known.set(responseId, { id: null, formId: form.id, submittedAt, studentId: assignment.studentId, insert: row });
        writtenUnmatched.set(responseId, assignment.studentId === null);
        if (assignment.studentId !== null) affected.add(assignment.studentId);
        counts.inserted += 1;
        continue;
      }

      if (stored.formId !== form.id) {
        rejected.push({ index, responseId, reason: 'response_id_conflict' });
        continue;
      }

      const diff = submittedAt.getTime() - stored.submittedAt.getTime();
      if (diff === 0) {
        // Nothing is written, even when the stored row is Unmatched.
        counts.unchanged += 1;
        continue;
      }
      if (diff < 0) {
        counts.stale += 1;
        continue;
      }

      // Edited: replace the Answers and the timestamp and keep the assignment. An Unmatched row
      // is matched again with the new Answers.
      const rematch = stored.studentId === null ? await matchSubmission(resolver, answers, cfg) : null;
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

    // 7. Displayed full names of the affected Students, when the Form reads a patronymic.
    if (cfg.nameMode === 'split' && cfg.patronymicQuestion !== null) {
      await recomputeDisplayNames(tx, affected);
    }

    // 8–9. A successful POST clears the Form's Sync error and records the successful Sync.
    await tx.delete(syncErrors).where(eq(syncErrors.formId, form.id));
    await markSyncSuccess(tx, scriptVersion);

    return {
      status: 'ok',
      response: {
        ok: true,
        formId: body.formId,
        ...counts,
        unmatched: [...writtenUnmatched.values()].filter(Boolean).length,
        rejected: rejected.sort((a, b) => a.index - b.index),
      },
    };
  });
}

import { and, count, desc, eq, max, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '@/lib/db/client';
import { forms, submissions, syncErrors, syncState } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { detectIdentityFields, type IdentityConfig, type StoredIdentityConfig } from '@/lib/domain/detect';
import {
  deriveFormWarnings,
  findUnusedPatronymicQuestion,
  IdentityConfigZ,
  type FormWarning,
} from '@/lib/domain/identity';
import { parseFormLink } from '@/lib/domain/formLink';
import { identityFieldOptions, titlesInFirstAppearanceOrder } from '@/lib/domain/titles';
import { getSyncSecret, isSyncSecretStrong } from '@/lib/env';
import { rematchForm, type RematchResult } from '@/lib/services/matching';
import { MIN_SCRIPT_VERSION } from '@/lib/sync/syncContract';

export type ConnectFormResult =
  | { ok: true; reconnected: boolean }
  | { ok: false; code: 'responderLink' | 'notFormLink' | 'alreadyConnected' };

/**
 * Connects a Form from a pasted editor link (design 10.5). A Form that is already connected is
 * refused (Requirement 2.5). A disconnected Form is reconnected on the same row, so its Identity
 * Fields and settings are kept (Requirement 2.9). Connecting changes no identity, so it does not
 * take the identity lock.
 */
export async function connectForm(input: string): Promise<ConnectFormResult> {
  const link = parseFormLink(input);
  if (!link.ok) return { ok: false, code: link.code };

  return db.transaction(async (tx): Promise<ConnectFormResult> => {
    const [existing] = await tx
      .select({ id: forms.id, connected: forms.connected })
      .from(forms)
      .where(eq(forms.googleFormId, link.formId))
      .for('update');

    if (existing !== undefined) {
      if (existing.connected) return { ok: false, code: 'alreadyConnected' };
      await tx
        .update(forms)
        .set({ connected: true, connectedAt: sql`now()`, disconnectedAt: null })
        .where(eq(forms.id, existing.id));
      return { ok: true, reconnected: true };
    }

    // A concurrent connect of the same Form may have inserted it meanwhile: then it is connected.
    const inserted = await tx
      .insert(forms)
      .values({ googleFormId: link.formId, editorUrl: link.editorUrl })
      .onConflictDoNothing({ target: forms.googleFormId })
      .returning({ id: forms.id });
    if (inserted.length === 0) return { ok: false, code: 'alreadyConnected' };
    return { ok: true, reconnected: false };
  });
}

/**
 * Disconnects a Form: the Sync script stops receiving it, and nothing is deleted. Its
 * Submissions, Identity Fields and Sync error stay stored (Requirement 2.7).
 */
export async function disconnectForm(formId: string): Promise<void> {
  await db
    .update(forms)
    .set({ connected: false, disconnectedAt: sql`now()` })
    .where(eq(forms.id, formId));
}

export type FormListItem = {
  id: string;
  googleFormId: string;
  editorUrl: string;
  /** Null until the first Sync reports the Form (Requirement 2.6). */
  title: string | null;
  connected: boolean;
  submissionCount: number;
  latestSubmittedAt: Date | null;
  error: { kind: (typeof syncErrors.$inferSelect)['kind']; message: string; occurredAt: Date } | null;
  warnings: FormWarning[];
};

/**
 * Every Form for the Forms screen (Requirement 2.1): connected Forms first, then disconnected
 * ones; newest first within each. Submission counts come from one aggregate query.
 */
export async function listForms(): Promise<FormListItem[]> {
  const stats = db
    .select({
      formId: submissions.formId,
      submissionCount: count().as('submission_count'),
      latestSubmittedAt: max(submissions.submittedAt).as('latest_submitted_at'),
    })
    .from(submissions)
    .groupBy(submissions.formId)
    .as('stats');

  const rows = await db
    .select({
      id: forms.id,
      googleFormId: forms.googleFormId,
      editorUrl: forms.editorUrl,
      title: forms.title,
      connected: forms.connected,
      currentQuestions: forms.currentQuestions,
      nameMode: forms.nameMode,
      fullNameQuestion: forms.fullNameQuestion,
      surnameQuestion: forms.surnameQuestion,
      firstNameQuestion: forms.firstNameQuestion,
      patronymicQuestion: forms.patronymicQuestion,
      groupQuestion: forms.groupQuestion,
      nameDetectedPartial: forms.nameDetectedPartial,
      submissionCount: stats.submissionCount,
      latestSubmittedAt: stats.latestSubmittedAt,
      errorKind: syncErrors.kind,
      errorMessage: syncErrors.message,
      errorOccurredAt: syncErrors.occurredAt,
    })
    .from(forms)
    .leftJoin(stats, eq(stats.formId, forms.id))
    .leftJoin(syncErrors, eq(syncErrors.formId, forms.id))
    .orderBy(desc(forms.connected), desc(forms.createdAt));

  return rows.map((row) => ({
    id: row.id,
    googleFormId: row.googleFormId,
    editorUrl: row.editorUrl,
    title: row.title,
    connected: row.connected,
    submissionCount: row.submissionCount ?? 0,
    latestSubmittedAt: row.latestSubmittedAt ?? null,
    error:
      row.errorKind !== null && row.errorMessage !== null && row.errorOccurredAt !== null
        ? { kind: row.errorKind, message: row.errorMessage, occurredAt: row.errorOccurredAt }
        : null,
    warnings: deriveFormWarnings({
      config: {
        nameMode: row.nameMode,
        fullNameQuestion: row.fullNameQuestion,
        surnameQuestion: row.surnameQuestion,
        firstNameQuestion: row.firstNameQuestion,
        patronymicQuestion: row.patronymicQuestion,
        groupQuestion: row.groupQuestion,
      },
      currentQuestions: row.currentQuestions,
      nameDetectedPartial: row.nameDetectedPartial,
    }),
  }));
}

export type SyncSetupStatus = {
  /** Whether SYNC_SECRET is set and long enough. The value itself is never returned (design 14.4). */
  secret: 'missing' | 'tooShort' | 'ok';
  /** True when the script last reported a version older than MIN_SCRIPT_VERSION (design 8.1). */
  scriptOutdated: boolean;
};

/** Status for the Sync setup panel on the Forms screen. */
export async function getSyncSetupStatus(): Promise<SyncSetupStatus> {
  const secret = getSyncSecret() === '' ? 'missing' : isSyncSecretStrong() ? 'ok' : 'tooShort';

  const [state] = await db
    .select({ lastScriptVersion: syncState.lastScriptVersion })
    .from(syncState)
    .where(eq(syncState.id, 1));
  const lastScriptVersion = state?.lastScriptVersion ?? null;

  return {
    secret,
    scriptOutdated: lastScriptVersion !== null && lastScriptVersion < MIN_SCRIPT_VERSION,
  };
}

// ---------- Identity Fields and re-matching ----------

const identityColumns = {
  nameMode: forms.nameMode,
  fullNameQuestion: forms.fullNameQuestion,
  surnameQuestion: forms.surnameQuestion,
  firstNameQuestion: forms.firstNameQuestion,
  patronymicQuestion: forms.patronymicQuestion,
  groupQuestion: forms.groupQuestion,
};

/** The stored Identity Fields of a Form; throws when the Form does not exist. */
async function loadIdentityConfig(tx: Tx, formId: string): Promise<StoredIdentityConfig> {
  const [cfg] = await tx.select(identityColumns).from(forms).where(eq(forms.id, formId));
  if (cfg === undefined) throw new Error('Unknown Form');
  return cfg;
}

/** True when both the full-name and the Group Identity Fields are set. */
function allFieldsSet(cfg: IdentityConfig): boolean {
  const nameSet =
    cfg.nameMode === 'single'
      ? cfg.fullNameQuestion !== null
      : cfg.surnameQuestion !== null && cfg.firstNameQuestion !== null;
  return nameSet && cfg.groupQuestion !== null;
}

/** Number of Submissions of a Form, all of which a re-match touches (Requirement 7.11). */
export async function countFormSubmissions(formId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(submissions).where(eq(submissions.formId, formId));
  return row?.n ?? 0;
}

/**
 * Saves the Teacher's Identity Fields and re-matches every Submission of the Form in the same
 * transaction under the identity lock (design 6.2). Only a field whose value changed becomes
 * Teacher-set, so auto-detection never overwrites it (Requirement 7.10); the patronymic question
 * belongs to the name field. A change of the patronymic question alone moves no Submission: it
 * only recomputes the displayed full names. Any error rolls back both the config and the re-match.
 */
export async function updateIdentityFields(
  formId: string,
  config: z.input<typeof IdentityConfigZ>,
): Promise<RematchResult> {
  const next = IdentityConfigZ.parse(config);

  return withIdentityLock(async (tx) => {
    const current = await loadIdentityConfig(tx, formId);
    const coreNameChanged =
      next.nameMode !== current.nameMode ||
      next.fullNameQuestion !== current.fullNameQuestion ||
      next.surnameQuestion !== current.surnameQuestion ||
      next.firstNameQuestion !== current.firstNameQuestion;
    const patronymicChanged = next.patronymicQuestion !== current.patronymicQuestion;
    const groupChanged = next.groupQuestion !== current.groupQuestion;
    const nameChanged = coreNameChanged || patronymicChanged;

    await tx
      .update(forms)
      .set({
        ...next,
        ...(nameChanged ? { nameFieldManual: true, nameDetectedPartial: false } : {}),
        ...(groupChanged ? { groupFieldManual: true } : {}),
      })
      .where(eq(forms.id, formId));

    const scope = patronymicChanged && !coreNameChanged && !groupChanged ? 'displayNames' : 'full';
    return rematchForm(tx, formId, { scope });
  });
}

/**
 * Clears all Identity Fields of a Form, including Teacher-set ones and the patronymic question,
 * detects them again from the current questions (the patronymic included) and re-matches every
 * Submission, in one transaction under the identity lock (design 6.2, "Reset to auto-detection").
 */
export async function resetIdentityFields(formId: string): Promise<RematchResult> {
  return withIdentityLock(async (tx) => {
    // 1. Clear all Identity Fields.
    const cleared = await tx
      .update(forms)
      .set({
        nameMode: 'single',
        fullNameQuestion: null,
        surnameQuestion: null,
        firstNameQuestion: null,
        patronymicQuestion: null,
        groupQuestion: null,
        nameFieldManual: false,
        groupFieldManual: false,
        nameDetectedPartial: false,
      })
      .where(eq(forms.id, formId))
      .returning({ currentQuestions: forms.currentQuestions });
    if (cleared.length === 0) throw new Error('Unknown Form');

    // 2. Detect from the current questions with nothing excluded.
    const detected = detectIdentityFields(cleared[0].currentQuestions, new Set<string>());
    const name = detected.name;
    await tx
      .update(forms)
      .set({
        ...(name === null
          ? {}
          : name.mode === 'single'
            ? { fullNameQuestion: name.question, nameDetectedPartial: name.partial }
            : {
                nameMode: 'split' as const,
                surnameQuestion: name.surname,
                firstNameQuestion: name.firstName,
                patronymicQuestion: name.patronymic,
              }),
        groupQuestion: detected.group,
      })
      .where(eq(forms.id, formId));

    // 3. Re-match.
    return rematchForm(tx, formId, { scope: 'full' });
  });
}

/** Re-matches a Form with its current Identity Fields (the banner of design 6.1 I3). */
export async function rematchFormNow(formId: string): Promise<RematchResult> {
  return withIdentityLock((tx) => rematchForm(tx, formId));
}

/**
 * Number of the Form's Unmatched Submissions with reason `identity_fields_unset`, when all its
 * Identity Fields are now set, so a re-match can match them (design 6.1 I3). Zero otherwise.
 */
export async function countUnmatchedFieldsUnset(formId: string): Promise<number> {
  const [cfg] = await db.select(identityColumns).from(forms).where(eq(forms.id, formId));
  if (cfg === undefined || !allFieldsSet(cfg)) return 0;

  const [row] = await db
    .select({ n: count() })
    .from(submissions)
    .where(and(eq(submissions.formId, formId), eq(submissions.unmatchedReason, 'identity_fields_unset')));
  return row?.n ?? 0;
}

export type FormSettings = {
  form: { id: string; googleFormId: string; editorUrl: string; title: string | null; connected: boolean };
  config: StoredIdentityConfig;
  /** The Form's questions in Form order, as last reported by Sync. */
  currentQuestions: string[];
  /** Choices for the Identity Field selects (design 6.2, Requirement 7.8). */
  options: string[];
  warnings: FormWarning[];
  submissionCount: number;
  /** Unmatched Submissions a re-match can now match: the banner of design 6.1 I3. */
  unmatchedFieldsUnsetCount: number;
  /** A current patronymic question that holds no Identity Field role: the hint of design 10.9. */
  unusedPatronymicQuestion: string | null;
};

/**
 * Everything the Form settings page shows (design 6.2, 10.3 `/forms/[id]`). Null when the Form
 * does not exist.
 */
export async function getFormSettings(formId: string): Promise<FormSettings | null> {
  if (!z.uuid().safeParse(formId).success) return null;

  const [row] = await db
    .select({
      id: forms.id,
      googleFormId: forms.googleFormId,
      editorUrl: forms.editorUrl,
      title: forms.title,
      connected: forms.connected,
      currentQuestions: forms.currentQuestions,
      nameDetectedPartial: forms.nameDetectedPartial,
      ...identityColumns,
    })
    .from(forms)
    .where(eq(forms.id, formId));
  if (row === undefined) return null;

  const stored = await db
    .select({ submittedAt: submissions.submittedAt, answers: submissions.answers })
    .from(submissions)
    .where(eq(submissions.formId, formId));

  const config: StoredIdentityConfig = {
    nameMode: row.nameMode,
    fullNameQuestion: row.fullNameQuestion,
    surnameQuestion: row.surnameQuestion,
    firstNameQuestion: row.firstNameQuestion,
    patronymicQuestion: row.patronymicQuestion,
    groupQuestion: row.groupQuestion,
  };

  return {
    form: {
      id: row.id,
      googleFormId: row.googleFormId,
      editorUrl: row.editorUrl,
      title: row.title,
      connected: row.connected,
    },
    config,
    currentQuestions: row.currentQuestions,
    options: identityFieldOptions(row.currentQuestions, titlesInFirstAppearanceOrder(stored)),
    warnings: deriveFormWarnings({
      config,
      currentQuestions: row.currentQuestions,
      nameDetectedPartial: row.nameDetectedPartial,
    }),
    submissionCount: stored.length,
    unmatchedFieldsUnsetCount: await countUnmatchedFieldsUnset(formId),
    unusedPatronymicQuestion: findUnusedPatronymicQuestion(config, row.currentQuestions),
  };
}

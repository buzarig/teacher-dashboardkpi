import { and, count, desc, eq, max, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx, withIdentityLock } from '@/lib/db/client';
import { forms, submissions, syncErrors, syncState } from '@/lib/db/schema';
import {
  detectedNameFields,
  detectIdentityFields,
  hasNameFields,
  type IdentityConfig,
  type StoredIdentityConfig,
} from '@/lib/domain/detect';
import {
  deriveFormWarnings,
  findUnusedPatronymicQuestion,
  IdentityConfigZ,
  type FormWarning,
} from '@/lib/domain/identity';
import { parseFormLink } from '@/lib/domain/formLink';
import { identityFieldOptions, titlesInFirstAppearanceOrder } from '@/lib/domain/normalize';
import { getSyncSecret, isSyncSecretStrong } from '@/lib/env';
import { rematchForm, type RematchResult } from '@/lib/services/matching';
import { MIN_SCRIPT_VERSION } from '@/lib/sync/syncContract';

export type ConnectFormResult =
  | { ok: true; reconnected: boolean }
  | { ok: false; code: 'responderLink' | 'notFormLink' | 'alreadyConnected' };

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

    const inserted = await tx
      .insert(forms)
      .values({ googleFormId: link.formId, editorUrl: link.editorUrl })
      .onConflictDoNothing({ target: forms.googleFormId })
      .returning({ id: forms.id });
    if (inserted.length === 0) return { ok: false, code: 'alreadyConnected' };
    return { ok: true, reconnected: false };
  });
}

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
  title: string | null;
  connected: boolean;
  submissionCount: number;
  latestSubmittedAt: Date | null;
  error: { kind: (typeof syncErrors.$inferSelect)['kind']; message: string; occurredAt: Date } | null;
  warnings: FormWarning[];
};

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
  secret: 'missing' | 'tooShort' | 'ok';
  scriptOutdated: boolean;
};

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

const identityColumns = {
  nameMode: forms.nameMode,
  fullNameQuestion: forms.fullNameQuestion,
  surnameQuestion: forms.surnameQuestion,
  firstNameQuestion: forms.firstNameQuestion,
  patronymicQuestion: forms.patronymicQuestion,
  groupQuestion: forms.groupQuestion,
};

async function loadIdentityConfig(tx: Tx, formId: string): Promise<StoredIdentityConfig> {
  const [cfg] = await tx.select(identityColumns).from(forms).where(eq(forms.id, formId));
  if (cfg === undefined) throw new Error('Unknown Form');
  return cfg;
}

function allFieldsSet(cfg: IdentityConfig): boolean {
  return hasNameFields(cfg) && cfg.groupQuestion !== null;
}

export async function countFormSubmissions(formId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(submissions).where(eq(submissions.formId, formId));
  return row?.n ?? 0;
}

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

    // По батькові змінює лише відображення ПІБ
    const scope = patronymicChanged && !coreNameChanged && !groupChanged ? 'displayNames' : 'full';
    return rematchForm(tx, formId, { scope });
  });
}

export async function resetIdentityFields(formId: string): Promise<RematchResult> {
  return withIdentityLock(async (tx) => {
    const [form] = await tx
      .select({ questions: forms.currentQuestions })
      .from(forms)
      .where(eq(forms.id, formId))
      .for('update');
    if (!form) throw new Error('Unknown Form');

    const detected = detectIdentityFields(form.questions);
    await tx
      .update(forms)
      .set({
        ...detectedNameFields(detected.name),
        groupQuestion: detected.group,
        nameFieldManual: false,
        groupFieldManual: false,
      })
      .where(eq(forms.id, formId));

    return rematchForm(tx, formId, { scope: 'full' });
  });
}

export async function rematchFormNow(formId: string): Promise<RematchResult> {
  return withIdentityLock((tx) => rematchForm(tx, formId));
}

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
  currentQuestions: string[];
  options: string[];
  warnings: FormWarning[];
  submissionCount: number;
  unmatchedFieldsUnsetCount: number;
  unusedPatronymicQuestion: string | null;
};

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

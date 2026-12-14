import { sql } from 'drizzle-orm';
import {
  pgTable, pgEnum, uuid, text, boolean, timestamp, jsonb, integer, smallint,
  primaryKey, uniqueIndex, index, check,
} from 'drizzle-orm/pg-core';

const tstz = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });

export const nameModeEnum = pgEnum('name_mode', ['single', 'split']);
export const assignmentEnum = pgEnum('assignment', ['auto', 'manual']);
export const unmatchedReasonEnum = pgEnum('unmatched_reason', [
  'identity_fields_unset',   // a Form Identity Field is unset (Req 10.1)
  'identity_answer_empty',   // full-name or Group Answer empty after normalization (Req 10.1)
]);
export const syncErrorKindEnum = pgEnum('sync_error_kind', [
  'cannot_open_form', 'read_failed', 'post_failed', 'other',
]);

// ---------- Groups ----------
export const groups = pgTable('groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),                       // display name, as typed (trimmed, collapsed)
  normalizedName: text('normalized_name').notNull(),  // normalizeGroup(name)
  isSeed: boolean('is_seed').notNull().default(false),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('groups_normalized_name_uq').on(t.normalizedName),
  check('groups_normalized_not_empty', sql`${t.normalizedName} <> ''`),
]);

export const groupAliases = pgTable('group_aliases', {
  normalizedName: text('normalized_name').primaryKey(),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  displayName: text('display_name'),                  // former Group name as typed; null → show the key
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('group_aliases_group_idx').on(t.groupId)]);

// ---------- Students ----------
export const students = pgTable('students', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Displayed full name (Req 29.5): base full name, or "surname first-name patronymic" from the most
   *  recent qualifying Submission. Derived; written only by IdentityResolver.createStudent and
   *  recomputeDisplayNames. */
  fullName: text('full_name').notNull(),
  /** Base full name (Req 29.4): the name the Student was created with, never with an added patronymic.
   *  Nullable only for rows written by the previous release during a deploy; read as
   *  coalesce(base_full_name, full_name) and healed by recomputeDisplayNames. */
  baseFullName: text('base_full_name'),
  normalizedName: text('normalized_name').notNull(),  // identity key (Req 8.1 amended); never contains a split-mode patronymic
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'restrict' }),
  isSeed: boolean('is_seed').notNull().default(false),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('students_identity_uq').on(t.groupId, t.normalizedName),
  index('students_group_idx').on(t.groupId),
]);

export const studentAliases = pgTable('student_aliases', {
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  normalizedName: text('normalized_name').notNull(),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  displayName: text('display_name'),                 // former full name as typed; null → show the key
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.groupId, t.normalizedName] }),
  index('student_aliases_student_idx').on(t.studentId),
]);

export const teacherNotes = pgTable('teacher_notes', {
  studentId: uuid('student_id').primaryKey().references(() => students.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
}, (t) => [check('teacher_notes_not_blank', sql`length(btrim(${t.body})) > 0`)]);

// ---------- Forms ----------
export const forms = pgTable('forms', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleFormId: text('google_form_id').notNull(),
  editorUrl: text('editor_url').notNull(),
  title: text('title'),                               // null = "waiting for first Sync" (Req 2.6)
  connected: boolean('connected').notNull().default(true),
  currentQuestions: jsonb('current_questions').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  // Identity Fields (Req 7)
  nameMode: nameModeEnum('name_mode').notNull().default('single'),
  fullNameQuestion: text('full_name_question'),
  surnameQuestion: text('surname_question'),
  firstNameQuestion: text('first_name_question'),
  /** Optional third name question, split mode only (Req 7.1 amended); display only, never matched. */
  patronymicQuestion: text('patronymic_question'),
  groupQuestion: text('group_question'),
  nameFieldManual: boolean('name_field_manual').notNull().default(false),
  groupFieldManual: boolean('group_field_manual').notNull().default(false),
  nameDetectedPartial: boolean('name_detected_partial').notNull().default(false), // Req 7.6 warning
  // Bookkeeping
  firstSyncedAt: tstz('first_synced_at'),
  lastPostAt: tstz('last_post_at'),
  connectedAt: tstz('connected_at').notNull().defaultNow(),
  disconnectedAt: tstz('disconnected_at'),
  isSeed: boolean('is_seed').notNull().default(false),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('forms_google_form_id_uq').on(t.googleFormId),
  check('forms_name_mode_columns', sql`
    (${t.nameMode} = 'single' and ${t.surnameQuestion} is null and ${t.firstNameQuestion} is null
       and ${t.patronymicQuestion} is null)
    or (${t.nameMode} = 'split' and ${t.fullNameQuestion} is null
       and (${t.patronymicQuestion} is null
            or (${t.surnameQuestion} is not null and ${t.firstNameQuestion} is not null)))`),
]);

// ---------- Submissions ----------
export type AnswerValue = string | string[];
/** One Answer. `q` = question title (unique within the Submission), `a` = value, `itemId` = Google item id (metadata only). */
export type Answer = { q: string; a: AnswerValue; itemId?: number };

export const submissions = pgTable('submissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  formId: uuid('form_id').notNull().references(() => forms.id, { onDelete: 'restrict' }),
  responseId: text('response_id').notNull(),
  submittedAt: tstz('submitted_at').notNull(),        // Google timestamp, ms precision
  answers: jsonb('answers').$type<Answer[]>().notNull(),
  studentId: uuid('student_id').references(() => students.id, { onDelete: 'restrict' }),
  assignment: assignmentEnum('assignment'),            // 'auto' | 'manual' | null (= Unmatched)
  unmatchedReason: unmatchedReasonEnum('unmatched_reason'),
  receivedAt: tstz('received_at').notNull().defaultNow(),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
  isSeed: boolean('is_seed').notNull().default(false),
}, (t) => [
  uniqueIndex('submissions_response_id_uq').on(t.responseId),                 // Req 4.1
  index('submissions_form_submitted_idx').on(t.formId, t.submittedAt),        // watermark, export
  index('submissions_student_form_submitted_idx').on(t.studentId, t.formId, t.submittedAt), // Dossier
  index('submissions_unmatched_idx').on(t.submittedAt).where(sql`${t.studentId} is null`),
  check('submissions_assignment_consistent', sql`
    (${t.studentId} is null and ${t.assignment} is null and ${t.unmatchedReason} is not null)
    or (${t.studentId} is not null and ${t.assignment} is not null and ${t.unmatchedReason} is null)`),
]);

// ---------- Sync health ----------
export const syncState = pgTable('sync_state', {
  id: smallint('id').primaryKey().default(1),
  lastSuccessAt: tstz('last_success_at'),
  lastScriptVersion: integer('last_script_version'),
}, (t) => [check('sync_state_singleton', sql`${t.id} = 1`)]);

export const syncErrors = pgTable('sync_errors', {
  formId: uuid('form_id').primaryKey().references(() => forms.id, { onDelete: 'cascade' }),
  kind: syncErrorKindEnum('kind').notNull(),
  message: text('message').notNull(),                 // technical message from the script, ≤ 1000 chars
  occurredAt: tstz('occurred_at').notNull(),
});

// ---------- Auth ----------
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),         // sha256(token), base64url
  createdAt: tstz('created_at').notNull().defaultNow(),
  expiresAt: tstz('expires_at').notNull(),
}, (t) => [index('sessions_expires_idx').on(t.expiresAt)]);

export const loginAttempts = pgTable('login_attempts', {   // failed attempts only
  id: uuid('id').primaryKey().defaultRandom(),
  ipHash: text('ip_hash').notNull(),                  // HMAC(ip), never the raw IP
  attemptedAt: tstz('attempted_at').notNull().defaultNow(),
}, (t) => [index('login_attempts_ip_time_idx').on(t.ipHash, t.attemptedAt)]);

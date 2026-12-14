// Small insert factories for integration tests. Each fills in defaults and returns the row.
import { db } from '@/lib/db/client';
import { forms, groups, students, submissions } from '@/lib/db/schema';

type GroupInsert = typeof groups.$inferInsert;
type StudentInsert = typeof students.$inferInsert;
type FormInsert = typeof forms.$inferInsert;
type SubmissionInsert = typeof submissions.$inferInsert;

let counter = 0;
const next = () => ++counter;

export async function insertGroup(overrides: Partial<GroupInsert> = {}) {
  const n = next();
  const [row] = await db
    .insert(groups)
    .values({ name: `Group ${n}`, normalizedName: `group${n}`, ...overrides })
    .returning();
  return row;
}

/** Creates a Group as well when no `groupId` is given. */
export async function insertStudent(overrides: Partial<StudentInsert> = {}) {
  const groupId = overrides.groupId ?? (await insertGroup()).id;
  const n = next();
  const [row] = await db
    .insert(students)
    .values({ fullName: `Student ${n}`, normalizedName: `student ${n}`, ...overrides, groupId })
    .returning();
  return row;
}

export async function insertForm(overrides: Partial<FormInsert> = {}) {
  const n = next();
  const googleFormId = overrides.googleFormId ?? `test-form-${n}`;
  const [row] = await db
    .insert(forms)
    .values({
      googleFormId,
      editorUrl: `https://docs.google.com/forms/d/${googleFormId}/edit`,
      title: `Form ${n}`,
      ...overrides,
    })
    .returning();
  return row;
}

/**
 * Creates a Form as well when no `formId` is given. Without a `studentId` the Submission is
 * Unmatched (`identity_fields_unset`); with one it is assigned automatically.
 */
export async function insertSubmission(overrides: Partial<SubmissionInsert> = {}) {
  const formId = overrides.formId ?? (await insertForm()).id;
  const n = next();
  const matched = overrides.studentId != null;
  const [row] = await db
    .insert(submissions)
    .values({
      responseId: `test-response-${n}`,
      submittedAt: new Date(),
      answers: [],
      assignment: matched ? 'auto' : null,
      unmatchedReason: matched ? null : 'identity_fields_unset',
      ...overrides,
      formId,
    })
    .returning();
  return row;
}

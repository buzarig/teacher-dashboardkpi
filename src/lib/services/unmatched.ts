import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '@/lib/db/client';
import { type Answer, forms, students, submissions } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { displayText, normalizeGroup, normalizeName } from '@/lib/domain/normalize';
import { recomputeDisplayNames } from '@/lib/services/displayNames';
import { IdentityResolver } from '@/lib/services/matching';

type UnmatchedReason = NonNullable<(typeof submissions.$inferSelect)['unmatchedReason']>;

export type UnmatchedSubmission = {
  id: string;
  /** Null until the first Sync reports the Form title (Requirement 2.6). */
  formTitle: string | null;
  submittedAt: Date;
  unmatchedReason: UnmatchedReason;
  answers: Answer[];
};

/** Every Unmatched Submission with its Form title and all Answers, newest first (Requirement 10.2). */
export async function listUnmatched(): Promise<UnmatchedSubmission[]> {
  const rows = await db
    .select({
      id: submissions.id,
      formTitle: forms.title,
      submittedAt: submissions.submittedAt,
      unmatchedReason: submissions.unmatchedReason,
      answers: submissions.answers,
    })
    .from(submissions)
    .innerJoin(forms, eq(forms.id, submissions.formId))
    .where(isNull(submissions.studentId))
    .orderBy(desc(submissions.submittedAt));

  // The assignment check constraint guarantees a reason on every row without a Student.
  return rows.map((row) => ({ ...row, unmatchedReason: row.unmatchedReason as UnmatchedReason }));
}

export type AssignResult = { ok: true } | { ok: false; code: 'stale' };

export type AssignByIdentityResult = AssignResult | { ok: false; code: 'unmatched.emptyIdentity' };

/** Whether the Submission still exists and is still Unmatched. */
async function isStillUnmatched(tx: Tx, submissionId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), isNull(submissions.studentId)));
  return row !== undefined;
}

/** Makes the Submission a regular Submission of the Student, marked as assigned by hand. */
async function assignManually(tx: Tx, submissionId: string, studentId: string): Promise<void> {
  await tx
    .update(submissions)
    .set({ studentId, assignment: 'manual', unmatchedReason: null, updatedAt: sql`now()` })
    .where(eq(submissions.id, submissionId));
}

/**
 * Assigns an Unmatched Submission to an existing Student by hand (Requirement 10.4). A Submission
 * that is no longer Unmatched (for example after a concurrent re-match) or a Student that is gone
 * is reported as `stale`.
 */
export async function assignToStudent(submissionId: string, studentId: string): Promise<AssignResult> {
  return withIdentityLock(async (tx): Promise<AssignResult> => {
    if (!(await isStillUnmatched(tx, submissionId))) return { ok: false, code: 'stale' };

    const [student] = await tx.select({ id: students.id }).from(students).where(eq(students.id, studentId));
    if (student === undefined) return { ok: false, code: 'stale' };

    await assignManually(tx, submissionId, studentId);
    await recomputeDisplayNames(tx, [studentId]);
    return { ok: true };
  });
}

/**
 * Assigns an Unmatched Submission by a typed full name and Group (Requirement 10.5). The typed
 * name finds a Student by identity key, then by Student Alias, then by displayed full name (so a
 * name typed as shown, patronymic included, finds its Student); the Student and the Group are
 * created when nothing matches (Requirement 9.6), with the typed name as full and base name. Both
 * values must be non-empty after normalization. A Submission that is no longer Unmatched is
 * reported as `stale`, and then nothing is created.
 */
export async function assignByIdentity(
  submissionId: string,
  fullName: string,
  groupName: string,
): Promise<AssignByIdentityResult> {
  return withIdentityLock(async (tx): Promise<AssignByIdentityResult> => {
    const display = displayText(fullName);
    const nameKey = normalizeName(display);
    const groupKey = normalizeGroup(groupName);
    if (nameKey === '' || groupKey === '') return { ok: false, code: 'unmatched.emptyIdentity' };
    const identity = { nameKey, baseNameDisplay: display, groupKey, groupDisplay: displayText(groupName) };

    if (!(await isStillUnmatched(tx, submissionId))) return { ok: false, code: 'stale' };

    const { studentId } = await new IdentityResolver(tx).resolveStudent(identity, { matchDisplayName: true });
    await assignManually(tx, submissionId, studentId);
    await recomputeDisplayNames(tx, [studentId]);
    return { ok: true };
  });
}

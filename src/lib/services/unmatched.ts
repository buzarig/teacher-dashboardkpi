import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db, type Tx, withIdentityLock } from '@/lib/db/client';
import { type Answer, forms, students, submissions } from '@/lib/db/schema';
import { displayText, normalizeGroup, normalizeName } from '@/lib/domain/normalize';
import { recomputeDisplayNames } from '@/lib/services/displayNames';
import { IdentityResolver } from '@/lib/services/matching';

type UnmatchedReason = NonNullable<(typeof submissions.$inferSelect)['unmatchedReason']>;

export type UnmatchedSubmission = {
  id: string;
  formTitle: string | null;
  submittedAt: Date;
  unmatchedReason: UnmatchedReason;
  answers: Answer[];
};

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

  return rows.map((row) => ({ ...row, unmatchedReason: row.unmatchedReason as UnmatchedReason }));
}

export type AssignResult = { ok: true } | { ok: false; code: 'stale' };

export type AssignByIdentityResult = AssignResult | { ok: false; code: 'unmatched.emptyIdentity' };

async function isStillUnmatched(tx: Tx, submissionId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), isNull(submissions.studentId)));
  return row !== undefined;
}

async function assignManually(tx: Tx, submissionId: string, studentId: string): Promise<void> {
  await tx
    .update(submissions)
    .set({ studentId, assignment: 'manual', unmatchedReason: null, updatedAt: sql`now()` })
    .where(eq(submissions.id, submissionId));
}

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

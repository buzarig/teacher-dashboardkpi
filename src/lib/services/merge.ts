import { asc, count, eq, inArray, sql } from 'drizzle-orm';
import { db, type Tx } from '@/lib/db/client';
import { groups, studentAliases, students, submissions, teacherNotes } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { recomputeDisplayNames } from '@/lib/services/displayNames';

export type StudentRef = { id: string; fullName: string; groupName: string };

export type MergeErrorCode = 'merge.errors.sameStudent' | 'merge.errors.stale';

/** A refused Merge. `code` is the dictionary key of the message to show. */
export class MergeError extends Error {
  readonly code: MergeErrorCode;

  constructor(code: MergeErrorCode) {
    super(code);
    this.name = 'MergeError';
    this.code = code;
  }
}

async function loadStudentRefs(sourceId: string, targetId: string): Promise<{ source: StudentRef; target: StudentRef }> {
  const rows = await db
    .select({ id: students.id, fullName: students.fullName, groupName: groups.name })
    .from(students)
    .innerJoin(groups, eq(groups.id, students.groupId))
    .where(inArray(students.id, [sourceId, targetId]));
  const source = rows.find((row) => row.id === sourceId);
  const target = rows.find((row) => row.id === targetId);
  if (source === undefined || target === undefined) throw new MergeError('merge.errors.stale');
  return { source, target };
}

/**
 * The numbers for the Merge confirmation (Requirement 15.2): both Students and how many
 * Submissions move from the source to the target. Read-only; it does not take the identity lock.
 */
export async function previewMerge(
  sourceId: string,
  targetId: string,
): Promise<{ source: StudentRef; target: StudentRef; submissionsMoved: number }> {
  if (sourceId === targetId) throw new MergeError('merge.errors.sameStudent');

  const { source, target } = await loadStudentRefs(sourceId, targetId);
  const [{ submissionsMoved }] = await db
    .select({ submissionsMoved: count() })
    .from(submissions)
    .where(eq(submissions.studentId, sourceId));
  return { source, target, submissionsMoved };
}

/**
 * Merges the source Student into the target Student (Requirements 15.3–15.6, 9.1). All Submissions
 * and Aliases of the source move to the target, the source's own identity becomes an Alias of the
 * target, the Teacher Notes are combined, and the source is removed. The target keeps its Group,
 * and its displayed full name is recomputed: the source's Submissions carry another identity, so
 * they never supply it (Requirements 15.4, 29.10). Must run under the identity lock; Group Merge
 * reuses it for colliding Students.
 */
export async function mergeStudents(tx: Tx, sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) throw new MergeError('merge.errors.sameStudent');

  const locked = await tx
    .select({
      id: students.id,
      fullName: students.fullName,
      normalizedName: students.normalizedName,
      groupId: students.groupId,
    })
    .from(students)
    .where(inArray(students.id, [sourceId, targetId]))
    .orderBy(asc(students.id))
    .for('update');
  const source = locked.find((row) => row.id === sourceId);
  if (source === undefined || !locked.some((row) => row.id === targetId)) {
    throw new MergeError('merge.errors.stale');
  }

  // Submissions keep their assignment kind.
  await tx
    .update(submissions)
    .set({ studentId: targetId, updatedAt: sql`now()` })
    .where(eq(submissions.studentId, sourceId));

  // Moved Aliases keep their display_name.
  await tx.update(studentAliases).set({ studentId: targetId }).where(eq(studentAliases.studentId, sourceId));

  // Cannot conflict: this key is the source's own identity, and no Alias equals an own identity (9.7).
  await tx.insert(studentAliases).values({
    groupId: source.groupId,
    normalizedName: source.normalizedName,
    studentId: targetId,
    displayName: source.fullName,
  });

  const notes = await tx
    .select({ studentId: teacherNotes.studentId, body: teacherNotes.body })
    .from(teacherNotes)
    .where(inArray(teacherNotes.studentId, [sourceId, targetId]));
  const sourceNote = notes.find((note) => note.studentId === sourceId);
  const targetNote = notes.find((note) => note.studentId === targetId);
  if (sourceNote !== undefined && targetNote !== undefined) {
    await tx
      .update(teacherNotes)
      .set({ body: `${targetNote.body}\n\n${sourceNote.body}`, updatedAt: sql`now()` })
      .where(eq(teacherNotes.studentId, targetId));
  } else if (sourceNote !== undefined) {
    await tx.update(teacherNotes).set({ studentId: targetId }).where(eq(teacherNotes.studentId, sourceId));
  }

  // The source's remaining Teacher Note, if any, goes with it by cascade.
  await tx.delete(students).where(eq(students.id, sourceId));

  await recomputeDisplayNames(tx, [targetId]);
}

/** Merges the source Student into the target Student under the identity lock. */
export async function mergeStudentsLocked(sourceId: string, targetId: string): Promise<void> {
  await withIdentityLock((tx) => mergeStudents(tx, sourceId, targetId));
}

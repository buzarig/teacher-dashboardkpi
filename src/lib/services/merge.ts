import { asc, count, eq, inArray, sql } from 'drizzle-orm';
import { db, type Tx, withIdentityLock } from '@/lib/db/client';
import { groups, studentAliases, students, submissions, teacherNotes } from '@/lib/db/schema';
import { recomputeDisplayNames } from '@/lib/services/displayNames';

export type StudentRef = { id: string; fullName: string; groupName: string };

export type MergeErrorCode = 'merge.errors.sameStudent' | 'merge.errors.stale';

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

  await tx
    .update(submissions)
    .set({ studentId: targetId, updatedAt: sql`now()` })
    .where(eq(submissions.studentId, sourceId));

  await tx.update(studentAliases).set({ studentId: targetId }).where(eq(studentAliases.studentId, sourceId));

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

  await tx.delete(students).where(eq(students.id, sourceId));

  await recomputeDisplayNames(tx, [targetId]);
}

export async function mergeStudentsLocked(sourceId: string, targetId: string): Promise<void> {
  await withIdentityLock((tx) => mergeStudents(tx, sourceId, targetId));
}

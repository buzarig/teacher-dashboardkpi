import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { students, teacherNotes } from '@/lib/db/schema';

export type SaveTeacherNoteResult = { ok: true } | { ok: false; code: 'stale' };

/**
 * Saves the Student's one Teacher Note (Requirement 14.1–14.3, design 4.3). A body that is empty
 * after trimming removes the note; any other body is stored as typed. A Student that no longer
 * exists (merged or removed meanwhile) is reported as `stale`. A Teacher Note changes no identity,
 * so this does not take the identity lock.
 */
export async function saveTeacherNote(studentId: string, body: string): Promise<SaveTeacherNoteResult> {
  return db.transaction(async (tx): Promise<SaveTeacherNoteResult> => {
    // The key-share lock keeps the Student from being removed until the note is written.
    const [student] = await tx
      .select({ id: students.id })
      .from(students)
      .where(eq(students.id, studentId))
      .for('key share');
    if (student === undefined) return { ok: false, code: 'stale' };

    if (body.trim() === '') {
      await tx.delete(teacherNotes).where(eq(teacherNotes.studentId, studentId));
      return { ok: true };
    }

    await tx
      .insert(teacherNotes)
      .values({ studentId, body })
      .onConflictDoUpdate({ target: teacherNotes.studentId, set: { body, updatedAt: sql`now()` } });
    return { ok: true };
  });
}

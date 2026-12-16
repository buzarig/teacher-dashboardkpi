import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { students, teacherNotes } from '@/lib/db/schema';

export type SaveTeacherNoteResult = { ok: true } | { ok: false; code: 'stale' };

export async function saveTeacherNote(studentId: string, body: string): Promise<SaveTeacherNoteResult> {
  return db.transaction(async (tx): Promise<SaveTeacherNoteResult> => {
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

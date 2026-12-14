'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/dal';
import { log } from '@/lib/log';
import { MergeError, mergeStudentsLocked, previewMerge, type MergeErrorCode, type StudentRef } from '@/lib/services/merge';
import { saveTeacherNote } from '@/lib/services/notes';

export type SaveTeacherNoteActionResult = { ok: true } | { ok: false; code: 'stale' | 'generic' };

export type MergeActionErrorCode = MergeErrorCode | 'generic';

export type MergePreview = { source: StudentRef; target: StudentRef; submissionsMoved: number };

export type PreviewMergeActionResult = ({ ok: true } & MergePreview) | { ok: false; code: MergeActionErrorCode };

/** A successful Merge redirects instead of returning, so only a refusal comes back. */
export type MergeStudentsActionResult = { ok: false; code: MergeActionErrorCode };

const saveTeacherNoteInput = z.object({ studentId: z.uuid(), body: z.string() });
const mergeInput = z.object({ sourceId: z.uuid(), targetId: z.uuid() });

/** Saves the Teacher Note from the Dossier; an empty one removes it (Requirement 14.2–14.3). */
export async function saveTeacherNoteAction(studentId: string, body: string): Promise<SaveTeacherNoteActionResult> {
  await requireSession();
  const input = saveTeacherNoteInput.safeParse({ studentId, body });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    const result = await saveTeacherNote(input.data.studentId, input.data.body);
    if (result.ok) revalidatePath(`/students/${input.data.studentId}`);
    return result;
  } catch {
    log('notes.save.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/** The numbers for the Merge confirmation: both Students and the Submissions that move (Requirement 15.2). */
export async function previewMergeAction(sourceId: string, targetId: string): Promise<PreviewMergeActionResult> {
  await requireSession();
  const input = mergeInput.safeParse({ sourceId, targetId });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    return { ok: true, ...(await previewMerge(input.data.sourceId, input.data.targetId)) };
  } catch (error) {
    if (error instanceof MergeError) return { ok: false, code: error.code };
    log('merge.preview.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/**
 * Merges the source Student into the target Student (Requirement 15.3) and opens the kept
 * Student's Dossier, whichever direction was chosen (design 7.1).
 */
export async function mergeStudentsAction(sourceId: string, targetId: string): Promise<MergeStudentsActionResult> {
  await requireSession();
  const input = mergeInput.safeParse({ sourceId, targetId });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    await mergeStudentsLocked(input.data.sourceId, input.data.targetId);
  } catch (error) {
    if (error instanceof MergeError) return { ok: false, code: error.code };
    log('merge.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }

  revalidatePath('/students');
  // Every page below the layout, so none still shows the removed Student.
  revalidatePath('/', 'layout');
  // Outside the try block: redirect() works by throwing.
  redirect(`/students/${input.data.targetId}`);
}

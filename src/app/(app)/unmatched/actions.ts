'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/dal';
import { log } from '@/lib/log';
import { assignByIdentity, assignToStudent } from '@/lib/services/unmatched';

export type AssignToStudentActionResult = { ok: true } | { ok: false; code: 'stale' | 'generic' };

export type AssignByIdentityActionResult =
  | { ok: true }
  | { ok: false; code: 'stale' | 'generic' | 'unmatched.emptyIdentity' };

const assignToStudentInput = z.object({ submissionId: z.uuid(), studentId: z.uuid() });
const assignByIdentityInput = z.object({
  submissionId: z.uuid(),
  fullName: z.string().max(500),
  groupName: z.string().max(500),
});

function revalidate(): void {
  revalidatePath('/unmatched');
  revalidatePath('/students');
  // The navigation shows the number of Unmatched Submissions (Requirement 10.3).
  revalidatePath('/', 'layout');
}

/** Assigns an Unmatched Submission to an existing Student by hand (Requirement 10.4). */
export async function assignToStudentAction(
  submissionId: string,
  studentId: string,
): Promise<AssignToStudentActionResult> {
  await requireSession();
  const input = assignToStudentInput.safeParse({ submissionId, studentId });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    const result = await assignToStudent(input.data.submissionId, input.data.studentId);
    if (result.ok) revalidate();
    return result;
  } catch {
    log('unmatched.assignToStudent.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/**
 * Assigns an Unmatched Submission by a typed full name and Group; Aliases apply and a missing
 * Student or Group is created (Requirement 10.5, 9.6).
 */
export async function assignByIdentityAction(
  submissionId: string,
  fullName: string,
  groupName: string,
): Promise<AssignByIdentityActionResult> {
  await requireSession();
  const input = assignByIdentityInput.safeParse({ submissionId, fullName, groupName });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    const result = await assignByIdentity(input.data.submissionId, input.data.fullName, input.data.groupName);
    if (result.ok) revalidate();
    return result;
  } catch {
    log('unmatched.assignByIdentity.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

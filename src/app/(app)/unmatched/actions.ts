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
  revalidatePath('/', 'layout');
}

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

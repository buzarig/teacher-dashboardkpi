'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/dal';
import { IdentityConfigZ, type IdentityConfigErrorKey } from '@/lib/domain/identity';
import { log } from '@/lib/log';
import {
  countFormSubmissions,
  rematchFormNow,
  resetIdentityFields,
  updateIdentityFields,
} from '@/lib/services/forms';

export type CountFormSubmissionsActionResult = { ok: true; count: number } | { ok: false; code: 'generic' };

export type IdentityFieldsErrorCode = 'duplicateRole' | 'splitIncomplete' | 'patronymicWithoutName';

export type UpdateIdentityFieldsActionResult =
  | { ok: true }
  | { ok: false; code: IdentityFieldsErrorCode | 'generic' };

export type RematchActionResult = { ok: true } | { ok: false; code: 'generic' };

const formIdInput = z.uuid();

const ISSUE_CODES: Record<IdentityConfigErrorKey, IdentityFieldsErrorCode> = {
  'identity.errors.duplicateRole': 'duplicateRole',
  'identity.errors.splitIncomplete': 'splitIncomplete',
  'identity.errors.patronymicWithoutName': 'patronymicWithoutName',
};

/** A re-match can change the Students, the Unmatched list and the navigation badges. */
function revalidate(formId: string): void {
  revalidatePath('/forms');
  revalidatePath(`/forms/${formId}`);
  revalidatePath('/students');
  revalidatePath('/unmatched');
  revalidatePath('/', 'layout');
}

/** Number of Submissions a re-match of the Form touches, for the confirmation (Requirement 7.11). */
export async function countFormSubmissionsAction(formId: string): Promise<CountFormSubmissionsActionResult> {
  await requireSession();
  const input = formIdInput.safeParse(formId);
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    return { ok: true, count: await countFormSubmissions(input.data) };
  } catch {
    log('forms.count.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/** Saves the Teacher's Identity Fields and re-matches the Form (design 6.2, Requirement 7.8–7.12). */
export async function updateIdentityFieldsAction(
  formId: string,
  config: z.input<typeof IdentityConfigZ>,
): Promise<UpdateIdentityFieldsActionResult> {
  await requireSession();
  const id = formIdInput.safeParse(formId);
  if (!id.success) return { ok: false, code: 'generic' };
  const parsed = IdentityConfigZ.safeParse(config);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    const code = message !== undefined && message in ISSUE_CODES ? ISSUE_CODES[message as IdentityConfigErrorKey] : 'generic';
    return { ok: false, code };
  }

  try {
    await updateIdentityFields(id.data, parsed.data);
    revalidate(id.data);
    return { ok: true };
  } catch {
    log('forms.identityFields.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/** Detects the Identity Fields again and re-matches the Form (design 6.2, "Reset to auto-detection"). */
export async function resetIdentityFieldsAction(formId: string): Promise<RematchActionResult> {
  await requireSession();
  const input = formIdInput.safeParse(formId);
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    await resetIdentityFields(input.data);
    revalidate(input.data);
    return { ok: true };
  } catch {
    log('forms.identityFields.reset.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/** Re-matches the Form with its current Identity Fields, after confirmation (design 6.1 I3). */
export async function rematchFormNowAction(formId: string): Promise<RematchActionResult> {
  await requireSession();
  const input = formIdInput.safeParse(formId);
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    await rematchFormNow(input.data);
    revalidate(input.data);
    return { ok: true };
  } catch {
    log('forms.rematch.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

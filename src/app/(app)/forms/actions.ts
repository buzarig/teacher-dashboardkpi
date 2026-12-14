'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/dal';
import { log } from '@/lib/log';
import { connectForm, disconnectForm } from '@/lib/services/forms';

export type ConnectFormActionResult =
  | { ok: true; reconnected: boolean }
  | { ok: false; code: 'responderLink' | 'notFormLink' | 'alreadyConnected' | 'generic' };

export type DisconnectFormActionResult = { ok: true } | { ok: false; code: 'generic' };

const connectInput = z.object({ link: z.string().max(2000) });
const disconnectInput = z.uuid();

function revalidate(): void {
  revalidatePath('/forms');
  // The navigation's Forms error indicator depends on which Forms are connected.
  revalidatePath('/', 'layout');
}

/** Connects or reconnects a Form from a pasted editor link (Requirement 2.2–2.5, 2.9). */
export async function connectFormAction(formData: FormData): Promise<ConnectFormActionResult> {
  await requireSession();
  const input = connectInput.safeParse({ link: formData.get('link') ?? '' });
  if (!input.success) return { ok: false, code: 'notFormLink' };

  try {
    const result = await connectForm(input.data.link);
    if (result.ok) revalidate();
    return result;
  } catch {
    log('forms.connect.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

/** Disconnects a Form; nothing is deleted (Requirement 2.7). */
export async function disconnectFormAction(formId: string): Promise<DisconnectFormActionResult> {
  await requireSession();
  const input = disconnectInput.safeParse(formId);
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    await disconnectForm(input.data);
    revalidate();
    return { ok: true };
  } catch {
    log('forms.disconnect.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/dal';
import { log } from '@/lib/log';
import {
  GroupError,
  mergeGroupsLocked,
  previewGroupMerge,
  renameGroupLocked,
  type GroupErrorCode,
  type GroupRef,
} from '@/lib/services/groups';

export type GroupActionErrorCode = GroupErrorCode | 'generic';

export type RenameGroupActionResult =
  | { ok: true }
  | { ok: false; code: 'empty' | 'conflict'; conflictGroup?: GroupRef }
  | { ok: false; code: GroupActionErrorCode };

export type GroupMergePreview = { source: GroupRef; target: GroupRef; studentsMoved: number; studentsAutoMerged: number };

export type PreviewGroupMergeActionResult = ({ ok: true } & GroupMergePreview) | { ok: false; code: GroupActionErrorCode };

export type MergeGroupsActionResult = { ok: true } | { ok: false; code: GroupActionErrorCode };

const renameInput = z.object({ groupId: z.uuid(), newName: z.string().max(500) });
const mergeInput = z.object({ sourceGroupId: z.uuid(), targetGroupId: z.uuid() });

function revalidate(): void {
  revalidatePath('/groups');
  revalidatePath('/students');
  revalidatePath('/', 'layout');
}

export async function renameGroupAction(groupId: string, newName: string): Promise<RenameGroupActionResult> {
  await requireSession();
  const input = renameInput.safeParse({ groupId, newName });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    const result = await renameGroupLocked(input.data.groupId, input.data.newName);
    if (result.ok) revalidate();
    return result;
  } catch (error) {
    if (error instanceof GroupError) return { ok: false, code: error.code };
    log('groups.rename.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

export async function previewGroupMergeAction(
  sourceGroupId: string,
  targetGroupId: string,
): Promise<PreviewGroupMergeActionResult> {
  await requireSession();
  const input = mergeInput.safeParse({ sourceGroupId, targetGroupId });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    return { ok: true, ...(await previewGroupMerge(input.data.sourceGroupId, input.data.targetGroupId)) };
  } catch (error) {
    if (error instanceof GroupError) return { ok: false, code: error.code };
    log('groups.mergePreview.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }
}

export async function mergeGroupsAction(sourceGroupId: string, targetGroupId: string): Promise<MergeGroupsActionResult> {
  await requireSession();
  const input = mergeInput.safeParse({ sourceGroupId, targetGroupId });
  if (!input.success) return { ok: false, code: 'generic' };

  try {
    await mergeGroupsLocked(input.data.sourceGroupId, input.data.targetGroupId);
  } catch (error) {
    if (error instanceof GroupError) return { ok: false, code: error.code };
    log('groups.merge.error', { code: 'generic' });
    return { ok: false, code: 'generic' };
  }

  revalidate();
  return { ok: true };
}

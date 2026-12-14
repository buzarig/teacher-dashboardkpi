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
  // Group names appear on every page below the layout, e.g. in Dossiers (Requirement 11.4).
  revalidatePath('/', 'layout');
}

/** Renames a Group; a name of another Group is refused with that Group, for a Group Merge instead (Requirement 11.4–11.5). */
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

/** The numbers for the Group Merge confirmation: both Groups, Students moved and merged automatically (Requirement 11.8). */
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

/** Merges the source Group into the target Group after the Teacher confirmed (Requirement 11.6–11.7). */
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

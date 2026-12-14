'use client';

import { useId, useRef, useState, useTransition, type FormEvent, type RefObject } from 'react';
import { Loader2Icon, MergeIcon } from 'lucide-react';
import { toast } from 'sonner';
import {
  mergeGroupsAction,
  previewGroupMergeAction,
  type GroupActionErrorCode,
  type GroupMergePreview,
  type MergeGroupsActionResult,
  type PreviewGroupMergeActionResult,
} from '@/app/(app)/groups/actions';
import { ConfirmDialog, focusOpener } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatNumber } from '@/lib/format';
import type { GroupRef } from '@/lib/services/groups';
import { uk } from '@/messages/uk';

/** The message for a refused Group action. */
export function groupErrorMessage(code: GroupActionErrorCode): string {
  switch (code) {
    case 'groups.errors.sameGroup':
      return uk.groups.errors.sameGroup;
    case 'stale':
      return uk.errors.stale;
    case 'generic':
      return uk.errors.generic;
  }
}

type GroupMergeDialogProps = {
  /** The Group that is removed. */
  source: GroupRef;
  /** Every Group; the target Select offers all but the source. */
  groups: readonly GroupRef[];
  /** The target chosen when the dialog opens, e.g. the conflicting Group of a refused rename. */
  initialTargetId?: string;
  /** With `open` set, the dialog is controlled by its caller and renders no button of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** In the controlled case, the control that focus returns to when the dialogs close. */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Merges a Group into another one (Requirement 11.6–11.8, design 7.3). The target is chosen in a
 * Select; a preview then gives the numbers for the confirmation, which names the Group that is
 * removed and the one that is kept, how many Students move and how many of them are merged
 * automatically.
 */
export function GroupMergeDialog({
  source,
  groups,
  initialTargetId,
  open,
  onOpenChange,
  returnFocusRef,
}: GroupMergeDialogProps) {
  const controlled = open !== undefined;
  const [ownOpen, setOwnOpen] = useState(false);
  const [targetId, setTargetId] = useState(initialTargetId ?? '');
  const [preview, setPreview] = useState<GroupMergePreview | null>(null);
  const [selectError, setSelectError] = useState<GroupActionErrorCode | null>(null);
  const [confirmError, setConfirmError] = useState<GroupActionErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const targetFieldId = useId();
  const selectErrorId = useId();
  const ownOpenerRef = useRef<HTMLButtonElement>(null);
  const openerRef = returnFocusRef ?? ownOpenerRef;

  const targets = groups.filter((group) => group.id !== source.id);
  const selectOpen = controlled ? open : ownOpen;

  function setSelectOpen(next: boolean) {
    if (controlled) onOpenChange?.(next);
    else setOwnOpen(next);
  }

  function openSelect() {
    setTargetId('');
    setSelectError(null);
    setOwnOpen(true);
  }

  function submitTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targetId === '' || pending) return;
    setSelectError(null);
    startTransition(async () => {
      let result: PreviewGroupMergeActionResult;
      try {
        result = await previewGroupMergeAction(source.id, targetId);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        const { source: from, target, studentsMoved, studentsAutoMerged } = result;
        setConfirmError(null);
        setPreview({ source: from, target, studentsMoved, studentsAutoMerged });
        setSelectOpen(false);
      } else {
        setSelectError(result.code);
        toast.error(groupErrorMessage(result.code));
      }
    });
  }

  function confirmMerge() {
    if (preview === null) return;
    const { source: from, target } = preview;
    setConfirmError(null);
    startTransition(async () => {
      let result: MergeGroupsActionResult;
      try {
        result = await mergeGroupsAction(from.id, target.id);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        setPreview(null);
        toast.success(uk.groups.merge.merged);
      } else {
        setConfirmError(result.code);
        toast.error(groupErrorMessage(result.code));
      }
    });
  }

  return (
    <>
      {controlled ? null : (
        <Button
          ref={ownOpenerRef}
          type="button"
          variant="outline"
          size="sm"
          disabled={targets.length === 0}
          onClick={openSelect}
        >
          <MergeIcon aria-hidden="true" />
          {uk.groups.merge.open}
        </Button>
      )}

      <Dialog
        open={selectOpen}
        onOpenChange={(next) => (pending ? undefined : setSelectOpen(next))}
        returnFocusRef={openerRef}
      >
        <DialogContent onCloseAutoFocus={(event) => focusOpener(event, openerRef)}>
          <DialogHeader>
            <DialogTitle>{uk.groups.merge.title(source.name)}</DialogTitle>
            <DialogDescription>{uk.groups.merge.description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTarget} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={targetFieldId}>{uk.groups.merge.targetLabel}</Label>
              <Select value={targetId} onValueChange={setTargetId} disabled={pending}>
                <SelectTrigger
                  id={targetFieldId}
                  className="w-full"
                  aria-invalid={selectError !== null ? true : undefined}
                  aria-describedby={selectErrorId}
                >
                  <SelectValue placeholder={uk.groups.merge.targetPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  {targets.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div id={selectErrorId} aria-live="polite" className="text-sm text-destructive">
              {selectError !== null ? <p>{groupErrorMessage(selectError)}</p> : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setSelectOpen(false)}>
                {uk.common.cancel}
              </Button>
              <Button type="submit" disabled={pending || targetId === ''} aria-busy={pending}>
                {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
                {uk.groups.merge.next}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={preview !== null}
        onOpenChange={(next) => (next ? undefined : setPreview(null))}
        title={uk.groups.merge.confirm.title}
        description={
          preview === null ? null : (
            <>
              <span className="block">{uk.groups.merge.confirm.summary(preview.source.name, preview.target.name)}</span>
              <span className="mt-2 block pl-4 tabular-nums">
                {uk.groups.merge.confirm.moved(formatNumber(preview.studentsMoved))}
              </span>
              <span className="block pl-4 tabular-nums">
                {uk.groups.merge.confirm.autoMerged(formatNumber(preview.studentsAutoMerged))}
              </span>
              <span className="mt-2 block">
                {uk.groups.merge.confirm.remembered(preview.source.name, preview.target.name)}
              </span>
            </>
          )
        }
        actionLabel={uk.groups.merge.confirm.action}
        variant="destructive"
        pending={pending}
        onConfirm={confirmMerge}
        returnFocusRef={openerRef}
      >
        <p aria-live="polite" className="text-sm text-destructive">
          {confirmError !== null ? groupErrorMessage(confirmError) : null}
        </p>
      </ConfirmDialog>
    </>
  );
}

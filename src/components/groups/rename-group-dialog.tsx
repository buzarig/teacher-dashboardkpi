'use client';

import { useId, useRef, useState, useTransition, type FormEvent } from 'react';
import { Loader2Icon, MergeIcon, PencilIcon } from 'lucide-react';
import { toast } from 'sonner';
import { renameGroupAction, type RenameGroupActionResult } from '@/app/(app)/groups/actions';
import { focusOpener } from '@/components/confirm-dialog';
import { GroupMergeDialog, groupErrorMessage } from '@/components/groups/group-merge-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { GroupRef } from '@/lib/services/groups';
import { uk } from '@/messages/uk';

type RenameError = Extract<RenameGroupActionResult, { ok: false }>;

function errorMessage(error: RenameError): string {
  switch (error.code) {
    case 'empty':
      return uk.groups.errors.empty;
    case 'conflict':
      return error.conflictGroup === undefined ? uk.errors.generic : uk.groups.rename.conflict(error.conflictGroup.name);
    default:
      return groupErrorMessage(error.code);
  }
}

type RenameGroupDialogProps = {
  group: GroupRef;
  /** Every Group, for the Group Merge that a conflicting name suggests. */
  groups: readonly GroupRef[];
};

/**
 * Renames a Group (Requirement 11.4). A name that belongs to another Group is refused with a
 * message naming that Group and a button that opens the Group Merge into it instead (Requirement 11.5).
 */
export function RenameGroupDialog({ group, groups }: RenameGroupDialogProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(group.name);
  const [error, setError] = useState<RenameError | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const nameId = useId();
  const errorId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);

  const conflictGroup = error?.code === 'conflict' ? (error.conflictGroup ?? null) : null;

  function openDialog() {
    setName(group.name);
    setError(null);
    setOpen(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    startTransition(async () => {
      let result: RenameGroupActionResult;
      try {
        result = await renameGroupAction(group.id, name);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        setOpen(false);
        toast.success(uk.common.saved);
      } else {
        // The dialog stays open with the typed name kept.
        setError(result);
        toast.error(errorMessage(result));
      }
    });
  }

  function mergeInstead() {
    setOpen(false);
    setMergeOpen(true);
  }

  return (
    <>
      <Button ref={openerRef} type="button" variant="outline" size="sm" onClick={openDialog}>
        <PencilIcon aria-hidden="true" />
        {uk.groups.rename.open}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => (pending ? undefined : setOpen(next))}
        returnFocusRef={openerRef}
      >
        <DialogContent onCloseAutoFocus={(event) => focusOpener(event, openerRef)}>
          <DialogHeader>
            <DialogTitle>{uk.groups.rename.title(group.name)}</DialogTitle>
            <DialogDescription>{uk.groups.rename.description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={nameId}>{uk.groups.rename.label}</Label>
              <Input
                id={nameId}
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="off"
                aria-invalid={error !== null ? true : undefined}
                aria-describedby={errorId}
              />
            </div>
            <div className="flex flex-col items-start gap-2">
              <div id={errorId} aria-live="polite" className="text-sm text-destructive">
                {error !== null ? <p>{errorMessage(error)}</p> : null}
              </div>
              {conflictGroup !== null ? (
                <Button type="button" variant="outline" size="sm" onClick={mergeInstead}>
                  <MergeIcon aria-hidden="true" />
                  {uk.groups.rename.mergeInstead(conflictGroup.name)}
                </Button>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                {uk.common.cancel}
              </Button>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
                {uk.groups.rename.submit}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {conflictGroup !== null ? (
        <GroupMergeDialog
          key={conflictGroup.id}
          source={group}
          groups={groups}
          initialTargetId={conflictGroup.id}
          open={mergeOpen}
          onOpenChange={setMergeOpen}
          returnFocusRef={openerRef}
        />
      ) : null}
    </>
  );
}

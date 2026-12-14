'use client';

import { useRef, useState, useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Loader2Icon, MergeIcon } from 'lucide-react';
import { toast } from 'sonner';
import {
  mergeStudentsAction,
  previewMergeAction,
  type MergeActionErrorCode,
  type MergePreview,
  type MergeStudentsActionResult,
  type PreviewMergeActionResult,
} from '@/app/(app)/students/[studentId]/actions';
import { ConfirmDialog, focusOpener } from '@/components/confirm-dialog';
import { StudentPicker, type PickerStudent } from '@/components/student-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

function errorMessage(code: MergeActionErrorCode): string {
  switch (code) {
    case 'merge.errors.sameStudent':
      return uk.merge.errors.sameStudent;
    case 'merge.errors.stale':
      return uk.merge.errors.stale;
    case 'generic':
      return uk.errors.generic;
  }
}

type MergeDialogProps = {
  /** The Student whose Dossier is open. */
  studentId: string;
  /** Every Student, from all Groups, for the picker. */
  students: readonly PickerStudent[];
};

/**
 * Starts a Merge from the Dossier (Requirement 15.1–15.3, design 7.1). The current Student is the
 * source by default; the swap toggle keeps it instead. After the target is chosen, a confirmation
 * names the Student that is removed, the one that is kept and how many Submissions move. On
 * success the action opens the kept Student's Dossier.
 */
export function MergeDialog({ studentId, students }: MergeDialogProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [pickerError, setPickerError] = useState<MergeActionErrorCode | null>(null);
  const [confirmError, setConfirmError] = useState<MergeActionErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const openerRef = useRef<HTMLButtonElement>(null);

  function openPicker() {
    setSwapped(false);
    setPickerError(null);
    setPickerOpen(true);
  }

  function choose(picked: PickerStudent) {
    if (pending) return;
    const sourceId = swapped ? picked.id : studentId;
    const targetId = swapped ? studentId : picked.id;
    setPickerError(null);
    startTransition(async () => {
      let result: PreviewMergeActionResult;
      try {
        result = await previewMergeAction(sourceId, targetId);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        const { source, target, submissionsMoved } = result;
        setConfirmError(null);
        setPreview({ source, target, submissionsMoved });
        setPickerOpen(false);
      } else {
        setPickerError(result.code);
        toast.error(errorMessage(result.code));
      }
    });
  }

  function confirmMerge() {
    if (preview === null) return;
    const { source, target } = preview;
    setConfirmError(null);
    startTransition(async () => {
      let result: MergeStudentsActionResult;
      try {
        result = await mergeStudentsAction(source.id, target.id);
      } catch (error) {
        // A successful Merge ends in the action's redirect to the kept Student's Dossier. The call
        // then rejects with the navigation, which is passed on to the router; the toast stays on
        // screen across the navigation.
        try {
          unstable_rethrow(error);
        } catch (navigation) {
          toast.success(uk.merge.merged);
          throw navigation;
        }
        result = { ok: false, code: 'generic' };
      }
      setConfirmError(result.code);
      toast.error(errorMessage(result.code));
    });
  }

  return (
    <>
      <Button ref={openerRef} type="button" variant="outline" className="max-sm:w-full" onClick={openPicker}>
        <MergeIcon aria-hidden="true" />
        {uk.merge.open}
      </Button>

      <Dialog
        open={pickerOpen}
        onOpenChange={(open) => (pending ? undefined : setPickerOpen(open))}
        returnFocusRef={openerRef}
      >
        <DialogContent onCloseAutoFocus={(event) => focusOpener(event, openerRef)}>
          <DialogHeader>
            <DialogTitle>{uk.merge.title}</DialogTitle>
            <DialogDescription>{swapped ? uk.merge.descriptionSwapped : uk.merge.description}</DialogDescription>
          </DialogHeader>
          <Button
            type="button"
            variant="outline"
            aria-pressed={swapped}
            className="w-fit aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            onClick={() => setSwapped((value) => !value)}
          >
            {uk.merge.swap}
          </Button>
          <StudentPicker students={students} onSelect={choose} excludeId={studentId} />
          <div aria-live="polite" className="text-sm">
            {pending ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                {uk.common.loading}
              </p>
            ) : pickerError !== null ? (
              <p className="text-destructive">{errorMessage(pickerError)}</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={preview !== null}
        onOpenChange={(open) => (open ? undefined : setPreview(null))}
        title={uk.merge.confirm.title}
        description={
          preview === null ? null : (
            <>
              <span className="block">{uk.merge.confirm.removed(preview.source.fullName, preview.source.groupName)}</span>
              <span className="block">{uk.merge.confirm.kept(preview.target.fullName, preview.target.groupName)}</span>
              <span className="block tabular-nums">
                {uk.merge.confirm.moved(formatNumber(preview.submissionsMoved))}
              </span>
            </>
          )
        }
        actionLabel={uk.merge.confirm.action}
        variant="destructive"
        pending={pending}
        onConfirm={confirmMerge}
        returnFocusRef={openerRef}
      >
        <p aria-live="polite" className="text-sm text-destructive">
          {confirmError !== null ? errorMessage(confirmError) : null}
        </p>
      </ConfirmDialog>
    </>
  );
}

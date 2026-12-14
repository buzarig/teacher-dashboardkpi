'use client';

import { useId, useRef, useState, useTransition, type FormEvent } from 'react';
import { Loader2Icon } from 'lucide-react';
import { toast } from 'sonner';
import {
  assignByIdentityAction,
  assignToStudentAction,
  type AssignByIdentityActionResult,
} from '@/app/(app)/unmatched/actions';
import { AnswersList } from '@/components/answers-list';
import { ConfirmDialog, focusOpener } from '@/components/confirm-dialog';
import { StudentPicker, type PickerStudent } from '@/components/student-picker';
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
import { formatDateTime } from '@/lib/format';
import type { StaggerItemProps } from '@/lib/hooks/use-entrance-stagger';
import type { UnmatchedSubmission } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

type ErrorCode = Extract<AssignByIdentityActionResult, { ok: false }>['code'];

/** One general message per reason code, with no per-field naming (design 10.3 `/unmatched`). */
const REASON_MESSAGES: Record<UnmatchedSubmission['unmatchedReason'], string> = {
  identity_fields_unset: uk.unmatched.reasons.fieldsUnset,
  identity_answer_empty: uk.unmatched.reasons.answerEmpty,
};

function errorMessage(code: ErrorCode): string {
  return code === 'unmatched.emptyIdentity' ? uk.unmatched.emptyIdentity : uk.errors[code];
}

type UnmatchedItemProps = {
  submission: UnmatchedSubmission;
  /** Every Student, from all Groups, for the picker. */
  students: readonly PickerStudent[];
  /** The first-render stagger attributes of this item in its list. */
  itemProps?: StaggerItemProps;
};

/**
 * One Unmatched Submission with its Form, time, reason and all Answers, and both ways to assign
 * it by hand: to an existing Student, or by a typed full name and Group (Requirement 10.2, 10.4, 10.5).
 */
export function UnmatchedItem({ submission, students, itemProps }: UnmatchedItemProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [chosen, setChosen] = useState<PickerStudent | null>(null);
  const [identityOpen, setIdentityOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [error, setError] = useState<ErrorCode | null>(null);
  const [identityError, setIdentityError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const headingId = useId();
  const fullNameId = useId();
  const groupId = useId();
  const identityErrorId = useId();
  const assignOpenerRef = useRef<HTMLButtonElement>(null);
  const identityOpenerRef = useRef<HTMLButtonElement>(null);

  function choose(student: PickerStudent) {
    setPickerOpen(false);
    setChosen(student);
  }

  function confirmAssign() {
    if (chosen === null) return;
    const studentId = chosen.id;
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof assignToStudentAction>>;
      try {
        result = await assignToStudentAction(submission.id, studentId);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      setChosen(null);
      if (result.ok) {
        toast.success(uk.unmatched.assigned);
      } else {
        setError(result.code);
        toast.error(uk.errors[result.code]);
      }
    });
  }

  function submitIdentity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIdentityError(null);
    startTransition(async () => {
      let result: AssignByIdentityActionResult;
      try {
        result = await assignByIdentityAction(submission.id, fullName, groupName);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        setIdentityOpen(false);
        toast.success(uk.unmatched.assigned);
      } else {
        // The dialog stays open with the typed values kept.
        setIdentityError(result.code);
        toast.error(errorMessage(result.code));
      }
    });
  }

  return (
    <li {...itemProps} aria-labelledby={headingId} className="flex flex-col gap-4 rounded-lg border px-4 py-4">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-lg leading-tight font-semibold">
          {submission.formTitle === null ? (
            <span className="text-muted-foreground">{uk.forms.waitingFirstSync}</span>
          ) : (
            <span className="wrap-anywhere">{submission.formTitle}</span>
          )}
          <span aria-hidden="true" className="text-muted-foreground">
            ·
          </span>
          <time dateTime={submission.submittedAt.toISOString()} className="text-base font-normal tabular-nums">
            {formatDateTime(submission.submittedAt)}
          </time>
        </h2>
        <p className="text-sm text-muted-foreground">{REASON_MESSAGES[submission.unmatchedReason]}</p>
      </div>

      <AnswersList answers={submission.answers} />

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            ref={assignOpenerRef}
            type="button"
            variant="outline"
            className="max-sm:w-full"
            onClick={() => {
              setError(null);
              setPickerOpen(true);
            }}
          >
            {uk.unmatched.assignToStudent}
          </Button>
          <Button
            ref={identityOpenerRef}
            type="button"
            variant="outline"
            className="max-sm:w-full"
            onClick={() => {
              setError(null);
              setIdentityError(null);
              setIdentityOpen(true);
            }}
          >
            {uk.unmatched.assignByIdentity}
          </Button>
        </div>
        <p aria-live="polite" className="text-sm text-destructive">
          {error !== null ? errorMessage(error) : null}
        </p>
      </div>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen} returnFocusRef={assignOpenerRef}>
        <DialogContent onCloseAutoFocus={(event) => focusOpener(event, assignOpenerRef)}>
          <DialogHeader>
            <DialogTitle>{uk.unmatched.pickerTitle}</DialogTitle>
            <DialogDescription>{uk.unmatched.pickerDescription}</DialogDescription>
          </DialogHeader>
          <StudentPicker students={students} onSelect={choose} />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={chosen !== null}
        onOpenChange={(open) => (open ? undefined : setChosen(null))}
        title={uk.unmatched.confirm.title}
        description={chosen === null ? null : uk.unmatched.confirm.description(chosen.fullName, chosen.groupName)}
        actionLabel={uk.unmatched.confirm.action}
        pending={pending}
        onConfirm={confirmAssign}
        returnFocusRef={assignOpenerRef}
      />

      <Dialog
        open={identityOpen}
        onOpenChange={(open) => (pending ? undefined : setIdentityOpen(open))}
        returnFocusRef={identityOpenerRef}
      >
        <DialogContent onCloseAutoFocus={(event) => focusOpener(event, identityOpenerRef)}>
          <DialogHeader>
            <DialogTitle>{uk.unmatched.identityTitle}</DialogTitle>
            <DialogDescription>{uk.unmatched.identityDescription}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitIdentity} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={fullNameId}>{uk.unmatched.fullName}</Label>
              <Input
                id={fullNameId}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="off"
                aria-invalid={identityError !== null ? true : undefined}
                aria-describedby={identityErrorId}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={groupId}>{uk.unmatched.group}</Label>
              <Input
                id={groupId}
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                autoComplete="off"
                aria-invalid={identityError !== null ? true : undefined}
                aria-describedby={identityErrorId}
              />
            </div>
            <div id={identityErrorId} aria-live="polite" className="text-sm text-destructive">
              {identityError !== null ? <p>{errorMessage(identityError)}</p> : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setIdentityOpen(false)}>
                {uk.common.cancel}
              </Button>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
                {uk.unmatched.submit}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </li>
  );
}

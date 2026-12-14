'use client';

import type { MouseEvent, ReactNode, RefObject } from 'react';
import { Loader2Icon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { uk } from '@/messages/uk';

/**
 * Moves focus back to the control that opened a dialog when the dialog closes, if that control is
 * still on the page. For `onCloseAutoFocus` of dialogs that are opened without a trigger element.
 */
export function focusOpener(event: Event, opener: RefObject<HTMLElement | null> | undefined) {
  const element = opener?.current;
  if (element?.isConnected) {
    event.preventDefault();
    element.focus();
  }
}

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Extra content between the description and the buttons, e.g. counts. */
  children?: ReactNode;
  /** Names the action, e.g. «Відключити» (design 12.6, rule 7). */
  actionLabel: string;
  variant?: 'default' | 'destructive';
  /** While true the confirm button shows a spinner and the dialog cannot be closed. */
  pending: boolean;
  /** Called on confirm. The dialog stays open; the caller closes it when the action is done. */
  onConfirm: () => void;
  /** The control that opened the dialog; focus returns to it when the dialog closes. */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  actionLabel,
  variant = 'default',
  pending,
  onConfirm,
  returnFocusRef,
}: ConfirmDialogProps) {
  function handleConfirm(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!pending) onConfirm();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}
      returnFocusRef={returnFocusRef}
    >
      {/* Without a description, an explicit undefined tells the dialog none is expected. */}
      <AlertDialogContent
        {...(description ? {} : { 'aria-describedby': undefined })}
        onCloseAutoFocus={(event) => focusOpener(event, returnFocusRef)}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{uk.common.cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant={variant}
            disabled={pending}
            aria-busy={pending}
            onClick={handleConfirm}
          >
            {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

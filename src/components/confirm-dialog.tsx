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
  children?: ReactNode;
  actionLabel: string;
  variant?: 'default' | 'destructive';
  pending: boolean;
  onConfirm: () => void;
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

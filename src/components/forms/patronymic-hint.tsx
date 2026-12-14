'use client';

import { useRef, useState, useTransition } from 'react';
import { InfoIcon, Loader2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { countFormSubmissionsAction, updateIdentityFieldsAction } from '@/app/(app)/forms/[formId]/actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { StoredIdentityConfig } from '@/lib/domain/detect';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

type PatronymicHintProps = {
  formId: string;
  /** The stored Identity Fields; only the patronymic question changes on confirm. */
  config: StoredIdentityConfig;
  /** The current patronymic question that holds no Identity Field role. */
  question: string;
};

/**
 * The "unused patronymic question" hint of design 10.9: informational, derived from stored data
 * on every render, with no dismiss control. Its action assigns the question as the patronymic
 * after the usual confirmation, which re-matches the Form's displayed names only.
 */
export function PatronymicHint({ formId, config, question }: PatronymicHintProps) {
  const [count, setCount] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [counting, setCounting] = useState(false);
  const [pending, startTransition] = useTransition();
  const openerRef = useRef<HTMLButtonElement>(null);

  function fail() {
    toast.error(uk.errors.generic);
  }

  async function openConfirmation() {
    setCounting(true);
    try {
      const result = await countFormSubmissionsAction(formId);
      if (result.ok) {
        setCount(result.count);
        setOpen(true);
      } else fail();
    } catch {
      fail();
    } finally {
      setCounting(false);
    }
  }

  function confirm() {
    startTransition(async () => {
      let ok: boolean;
      try {
        ok = (await updateIdentityFieldsAction(formId, { ...config, patronymicQuestion: question })).ok;
      } catch {
        ok = false;
      }
      setOpen(false);
      if (ok) toast.success(uk.common.saved);
      else fail();
    });
  }

  return (
    <Alert>
      <InfoIcon aria-hidden="true" />
      <AlertDescription className="flex flex-col items-start gap-3 text-foreground">
        <p className="wrap-anywhere">{uk.formSettings.patronymicHint.text(question)}</p>
        <Button
          ref={openerRef}
          type="button"
          variant="outline"
          className="max-sm:h-auto max-sm:min-h-11 max-sm:w-full max-sm:whitespace-normal"
          disabled={counting || pending}
          aria-busy={counting}
          onClick={openConfirmation}
        >
          {counting ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
          {uk.formSettings.patronymicHint.action}
        </Button>
      </AlertDescription>

      <ConfirmDialog
        open={open && count !== null}
        onOpenChange={setOpen}
        title={uk.formSettings.confirm.title}
        description={count === null ? undefined : uk.formSettings.confirm.description(count, formatNumber(count))}
        actionLabel={uk.formSettings.confirm.save}
        pending={pending}
        onConfirm={confirm}
        returnFocusRef={openerRef}
      />
    </Alert>
  );
}

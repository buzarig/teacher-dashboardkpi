'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { ExternalLinkIcon, InfoIcon, TriangleAlertIcon, UnplugIcon } from 'lucide-react';
import { disconnectFormAction } from '@/app/(app)/forms/actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SyncErrorPanel } from '@/components/forms/sync-error-panel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FormListItem } from '@/lib/services/forms';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useEntranceStagger, type StaggerItemProps } from '@/lib/hooks/use-entrance-stagger';
import { uk } from '@/messages/uk';

const linkClass =
  'inline-flex min-h-6 w-fit items-center gap-1 rounded-sm text-primary max-sm:min-h-11 underline underline-offset-4 transition-colors hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type FormRowProps = {
  form: FormListItem;
  failed: boolean;
  /** The first-render stagger attributes of this row. */
  staggerProps: StaggerItemProps;
  /** Receives the Disconnect button, so focus can return to it when the confirmation closes. */
  onDisconnect: (opener: HTMLButtonElement) => void;
};

function FormRow({ form, failed, staggerProps, onDisconnect }: FormRowProps) {
  return (
    <li
      {...staggerProps}
      className="flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {form.title === null ? (
            <h2 className="text-lg leading-tight font-semibold text-muted-foreground">
              {uk.forms.waitingFirstSync}
            </h2>
          ) : (
            <h2 className="text-lg leading-tight font-semibold wrap-anywhere">{form.title}</h2>
          )}
          <Badge variant={form.connected ? 'secondary' : 'outline'}>
            {form.connected ? uk.forms.connected : uk.forms.disconnected}
          </Badge>
          <span className="text-sm tabular-nums">
            {uk.forms.submissions(form.submissionCount, formatNumber(form.submissionCount))}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
          <a href={form.editorUrl} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLinkIcon aria-hidden="true" className="size-4" />
            {uk.forms.openInGoogleForms}
            <span className="sr-only">{uk.forms.opensInNewTab}</span>
          </a>
          <span className="min-w-0">
            {uk.forms.formId}{' '}
            <span className="font-mono break-all text-foreground">{form.googleFormId}</span>
          </span>
          {form.latestSubmittedAt === null ? null : (
            <span>
              {uk.forms.latestSubmission}{' '}
              <time dateTime={form.latestSubmittedAt.toISOString()} className="tabular-nums">
                {formatDateTime(form.latestSubmittedAt)}
              </time>
            </span>
          )}
        </div>

        {form.warnings.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {form.warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2 text-warning">
                <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{uk.forms.warnings[warning]}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {form.error === null ? null : <SyncErrorPanel error={form.error} />}
      </div>

      <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="max-sm:w-full">
            <Link href={`/forms/${form.id}`}>{uk.forms.settings}</Link>
          </Button>
          {form.connected ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive hover:text-destructive max-sm:w-full"
              onClick={(event) => onDisconnect(event.currentTarget)}
            >
              <UnplugIcon aria-hidden="true" />
              {uk.forms.disconnect}
            </Button>
          ) : null}
        </div>
        <p aria-live="polite" className="text-sm text-destructive">
          {failed ? uk.errors.generic : null}
        </p>
      </div>
    </li>
  );
}

/** The Forms with their state, counts, warnings and Sync errors (design 10.3 `/forms`, 12.8). */
export function FormsList({ forms }: { forms: FormListItem[] }) {
  const [target, setTarget] = useState<FormListItem | null>(null);
  const [failedFormId, setFailedFormId] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [pending, startTransition] = useTransition();
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const { containerProps, itemProps } = useEntranceStagger(null);

  function confirmDisconnect() {
    if (target === null) return;
    const formId = target.id;
    startTransition(async () => {
      const result = await disconnectFormAction(formId);
      setDisconnected(result.ok);
      setFailedFormId(result.ok ? null : formId);
      setTarget(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {disconnected ? (
        <Alert>
          <InfoIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{uk.forms.disconnectedNotice}</AlertDescription>
        </Alert>
      ) : null}

      <ul {...containerProps} aria-label={uk.forms.list} className="flex flex-col gap-3">
        {forms.map((form, index) => (
          <FormRow
            key={form.id}
            form={form}
            failed={failedFormId === form.id}
            staggerProps={itemProps(index)}
            onDisconnect={(opener) => {
              openerRef.current = opener;
              setFailedFormId(null);
              setTarget(form);
            }}
          />
        ))}
      </ul>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => (open ? undefined : setTarget(null))}
        title={uk.forms.disconnectConfirm.title}
        description={uk.forms.disconnectConfirm.description}
        actionLabel={uk.forms.disconnect}
        variant="destructive"
        pending={pending}
        onConfirm={confirmDisconnect}
        returnFocusRef={openerRef}
      />
    </div>
  );
}

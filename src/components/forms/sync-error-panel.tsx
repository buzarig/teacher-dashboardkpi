import { TriangleAlertIcon } from 'lucide-react';
import type { FormListItem } from '@/lib/services/forms';
import { formatDateTime } from '@/lib/format';
import { uk } from '@/messages/uk';

type SyncError = NonNullable<FormListItem['error']>;

/**
 * The latest Sync error of a Form with its time and technical message (Requirement 5.6, 5.7).
 * "Cannot open the Form" is explained in Ukrainian; any other kind gets a general message.
 */
export function SyncErrorPanel({ error }: { error: SyncError }) {
  const explanation =
    error.kind === 'cannot_open_form' ? uk.forms.syncErrors.cannotOpenForm : uk.forms.syncErrors.general;

  return (
    <div className="flex items-start gap-3 rounded-md border border-destructive/40 px-3 py-2 text-sm">
      <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium text-destructive">
          {uk.forms.syncErrors.title}{' '}
          <time dateTime={error.occurredAt.toISOString()} className="tabular-nums">
            {formatDateTime(error.occurredAt)}
          </time>
        </p>
        <p>{explanation}</p>
        <p className="text-muted-foreground">
          {uk.forms.syncErrors.technicalDetails}{' '}
          <span className="font-mono text-[0.8125rem] wrap-anywhere text-foreground">{error.message}</span>
        </p>
      </div>
    </div>
  );
}

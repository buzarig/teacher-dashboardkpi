import { ChevronRightIcon, HistoryIcon } from 'lucide-react';
import { AnswersList } from '@/components/answers-list';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { DossierSection, DossierSubmission } from '@/lib/services/queries';
import { uk } from '@/messages/uk';

function SubmittedAt({ submission }: { submission: DossierSubmission }) {
  return (
    <time dateTime={submission.submittedAt.toISOString()} className="tabular-nums">
      {formatDateTime(submission.submittedAt)}
    </time>
  );
}

/**
 * One Form on the Dossier: the latest Submission in full, then the earlier ones as history,
 * newest first, each expandable to its full Answers (Requirement 13.1–13.3). Read-only.
 */
export function DossierFormSection({ section }: { section: DossierSection }) {
  const [latest, ...history] = section.submissions;
  if (latest === undefined) return null;
  const headingId = `form-${section.formId}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {section.formTitle === null ? (
            <h2 id={headingId} className="text-lg leading-tight font-semibold text-muted-foreground">
              {uk.forms.waitingFirstSync}
            </h2>
          ) : (
            <h2 id={headingId} className="text-lg leading-tight font-semibold break-words">
              {section.formTitle}
            </h2>
          )}
          {section.connected ? null : <Badge variant="outline">{uk.dossier.disconnected}</Badge>}
        </div>
        <p className="text-[0.8125rem] text-muted-foreground">
          <span className="sr-only">{uk.dossier.latestSubmission}{' '}</span>
          <SubmittedAt submission={latest} />
        </p>
      </div>

      <AnswersList answers={latest.answers} />

      {history.length > 0 ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold tabular-nums">
            <HistoryIcon aria-hidden="true" className="size-4" />
            {uk.dossier.history(formatNumber(history.length))}
          </h3>
          <ul className="flex flex-col gap-1">
            {history.map((submission) => (
              <li key={submission.id}>
                <Collapsible>
                  <CollapsibleTrigger className="group inline-flex min-h-8 items-center gap-2 rounded-sm px-1 text-sm max-sm:min-h-11 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="size-4 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
                    />
                    <SubmittedAt submission={submission} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2 mb-3 ml-7">
                    <AnswersList answers={submission.answers} />
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

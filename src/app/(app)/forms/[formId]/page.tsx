import { notFound } from 'next/navigation';
import { TriangleAlertIcon } from 'lucide-react';
import { IdentityFieldsEditor, RematchBanner } from '@/components/forms/identity-fields-editor';
import { PatronymicHint } from '@/components/forms/patronymic-hint';
import { PageHeader } from '@/components/page-header';
import { requireSession } from '@/lib/auth/dal';
import { getFormSettings } from '@/lib/services/forms';
import { uk } from '@/messages/uk';

/**
 * The Form settings page (design 6.1, 6.2, 10.3 `/forms/[id]`): warnings, the Identity Fields
 * editor, the current questions, the re-match banner and the unused-patronymic hint.
 */
export default async function FormSettingsPage({ params }: { params: Promise<{ formId: string }> }) {
  await requireSession();
  const { formId } = await params;
  const settings = await getFormSettings(formId);
  if (settings === null) notFound();

  const { form, config, currentQuestions, options, warnings, unmatchedFieldsUnsetCount, unusedPatronymicQuestion } =
    settings;

  return (
    <>
      <PageHeader
        title={
          form.title === null ? (
            <span className="text-muted-foreground">{uk.forms.waitingFirstSync}</span>
          ) : (
            <span className="wrap-anywhere">{form.title}</span>
          )
        }
      />
      <div className="flex flex-col gap-8">
        {warnings.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2 text-warning">
                <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{uk.forms.warnings[warning]}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {unmatchedFieldsUnsetCount > 0 ? (
          <RematchBanner formId={form.id} unmatchedCount={unmatchedFieldsUnsetCount} />
        ) : null}

        {unusedPatronymicQuestion !== null ? (
          <PatronymicHint formId={form.id} config={config} question={unusedPatronymicQuestion} />
        ) : null}

        {/* A new key after a save or reset shows the stored Identity Fields again. */}
        <IdentityFieldsEditor key={JSON.stringify(config)} formId={form.id} config={config} options={options} />

        <section aria-labelledby="form-questions" className="flex flex-col gap-3">
          <h2 id="form-questions" className="text-lg leading-tight font-semibold">
            {uk.formSettings.questions}
          </h2>
          {currentQuestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{uk.formSettings.noQuestions}</p>
          ) : (
            <ol className="flex max-w-[75ch] list-inside list-decimal flex-col gap-1 text-sm">
              {currentQuestions.map((question, i) => (
                <li key={i} className="break-words">
                  {question}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

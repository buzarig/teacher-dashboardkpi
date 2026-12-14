import { FileTextIcon } from 'lucide-react';
import { ConnectForm } from '@/components/forms/connect-form';
import { FormsList } from '@/components/forms/forms-list';
import { SyncSetupPanel } from '@/components/forms/sync-setup-panel';
import { PageHeader } from '@/components/page-header';
import { requireSession } from '@/lib/auth/dal';
import { getSyncSetupStatus, listForms } from '@/lib/services/forms';
import { uk } from '@/messages/uk';

function EmptyForms() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
      <FileTextIcon aria-hidden="true" className="size-8 text-muted-foreground" />
      <p className="font-medium">{uk.forms.empty.title}</p>
      <ol className="flex list-inside list-decimal flex-col gap-1 text-sm text-muted-foreground">
        {uk.forms.empty.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

/** The Forms screen (design 10.3 `/forms`, 12.8): connect, the list, disconnect and Sync setup. */
export default async function FormsPage() {
  await requireSession();
  const [forms, syncSetup] = await Promise.all([listForms(), getSyncSetupStatus()]);

  return (
    <>
      <PageHeader title={uk.forms.title} />
      <div className="flex flex-col gap-8">
        <ConnectForm />
        {forms.length === 0 ? <EmptyForms /> : <FormsList forms={forms} />}
        <SyncSetupPanel status={syncSetup} />
      </div>
    </>
  );
}

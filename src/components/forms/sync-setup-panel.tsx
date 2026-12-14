'use client';

import { useState } from 'react';
import { CheckIcon, CircleCheckIcon, CopyIcon, KeyRoundIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { README_ANCHORS, readmeAnchorUrl } from '@/config';
import { generateSyncSecret } from '@/lib/domain/syncSecret';
import type { SyncSetupStatus } from '@/lib/services/forms';
import { uk } from '@/messages/uk';

const linkClass =
  'inline-flex min-h-6 w-fit items-center rounded-sm max-sm:min-h-11 text-primary underline underline-offset-4 transition-colors hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * The Sync setup panel on the Forms screen (design 14.4): whether SYNC_SECRET is set and long
 * enough, the script version warning (design 8.1), and a generator for a new key. The key is
 * generated in the browser and never sent to the server.
 */
export function SyncSetupPanel({ status }: { status: SyncSetupStatus }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');

  function generate() {
    setSecret(generateSyncSecret());
    setCopyState('idle');
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  const secretOk = status.secret === 'ok';
  const SecretIcon = secretOk ? CircleCheckIcon : TriangleAlertIcon;

  return (
    <section aria-labelledby="sync-setup-title" className="flex flex-col gap-4 border-t pt-6">
      <h2 id="sync-setup-title" className="text-lg leading-tight font-semibold">
        {uk.forms.syncSetup.title}
      </h2>

      <div className="flex flex-col gap-2 text-sm">
        <p className={secretOk ? 'flex items-start gap-2' : 'flex items-start gap-2 text-warning'}>
          <SecretIcon
            aria-hidden="true"
            className={secretOk ? 'mt-0.5 size-4 shrink-0 text-success' : 'mt-0.5 size-4 shrink-0'}
          />
          <span>{uk.forms.syncSetup.secret[status.secret]}</span>
        </p>
        {status.scriptOutdated ? (
          <div className="flex items-start gap-2 text-warning">
            <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <div className="flex flex-col gap-0.5">
              <p className="font-medium">{uk.forms.syncSetup.scriptOutdated}</p>
              <p>{uk.forms.syncSetup.scriptOutdatedHint}</p>
            </div>
          </div>
        ) : null}
        <a href={readmeAnchorUrl(README_ANCHORS.installScript)} className={linkClass}>
          {uk.forms.syncSetup.howToInstall}
        </a>
      </div>

      <div className="flex flex-col gap-3">
        <Button type="button" variant="outline" className="w-fit" onClick={generate}>
          <KeyRoundIcon aria-hidden="true" />
          {uk.forms.syncSetup.generate}
        </Button>

        {secret === null ? null : (
          <div className="flex max-w-[75ch] flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="sync-secret">{uk.forms.syncSetup.generatedLabel}</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="sync-secret"
                  type="text"
                  readOnly
                  value={secret}
                  autoComplete="off"
                  spellCheck={false}
                  onFocus={(event) => event.currentTarget.select()}
                  aria-describedby="sync-secret-copy sync-secret-steps"
                  className="font-mono sm:flex-1"
                />
                <Button type="button" variant="secondary" onClick={() => void copy(secret)}>
                  {copyState === 'copied' ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
                  {copyState === 'copied' ? uk.forms.syncSetup.copied : uk.forms.syncSetup.copy}
                </Button>
              </div>
              <p id="sync-secret-copy" aria-live="polite" className="text-sm text-destructive">
                {copyState === 'failed' ? uk.forms.syncSetup.copyFailed : null}
              </p>
            </div>
            <div id="sync-secret-steps" className="flex flex-col gap-1 text-sm">
              <ol className="flex list-inside list-decimal flex-col gap-1">
                {uk.forms.syncSetup.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="font-medium">{uk.forms.syncSetup.sameValue}</p>
              <p className="text-muted-foreground">{uk.forms.syncSetup.logoutNote}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

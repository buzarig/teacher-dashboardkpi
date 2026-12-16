'use client';

import { useActionState } from 'react';
import { InfoIcon, Loader2Icon } from 'lucide-react';
import { connectFormAction, type ConnectFormActionResult } from '@/app/(app)/forms/actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uk } from '@/messages/uk';

/** The last result, plus the typed link after a refusal so the field keeps it. */
type ConnectState = (ConnectFormActionResult & { link?: string }) | null;

async function submit(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const result = await connectFormAction(formData);
  if (result.ok) return result;
  const link = formData.get('link');
  return { ...result, link: typeof link === 'string' ? link : '' };
}

function errorMessage(state: ConnectState): string | null {
  if (!state || state.ok) return null;
  switch (state.code) {
    case 'responderLink':
      return uk.forms.errors.responderLink;
    case 'notFormLink':
      return uk.forms.errors.notFormLink;
    case 'alreadyConnected':
      return uk.forms.alreadyConnected;
    case 'generic':
      return uk.errors.generic;
  }
}

/** The connect field with its help text and the notice after a connect (design 10.3 `/forms`). */
export function ConnectForm() {
  const [state, formAction, pending] = useActionState(submit, null);
  const message = errorMessage(state);

  return (
    <div className="panel flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-2">
        <Label htmlFor="form-link">{uk.forms.connect.label}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            // A new key after each result keeps the refused link in the field.
            key={state ? JSON.stringify(state) : 'empty'}
            id="form-link"
            name="link"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            required
            defaultValue={state && !state.ok ? state.link : ''}
            placeholder={uk.forms.connect.placeholder}
            aria-invalid={message ? true : undefined}
            aria-describedby="form-link-error form-link-help"
            className="sm:flex-1"
          />
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {uk.forms.connect.submit}
          </Button>
        </div>
        <p id="form-link-error" aria-live="polite" className="text-sm text-destructive">
          {message}
        </p>
        <p id="form-link-help" className="max-w-[75ch] text-[0.8125rem] text-muted-foreground">
          {uk.forms.delays}
        </p>
      </form>

      {state?.ok ? (
        <Alert>
          <InfoIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{uk.forms.connectedNotice}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

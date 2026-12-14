'use client';

import { useActionState } from 'react';
import { Loader2Icon } from 'lucide-react';
import { login, type LoginState } from '@/app/login/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uk } from '@/messages/uk';

function errorMessage(state: LoginState): string | null {
  if (!state) return null;
  switch (state.code) {
    case 'wrongPassword':
      return uk.auth.wrongPassword;
    case 'blocked':
      return uk.auth.blocked(state.minutes ?? 0);
    case 'notConfigured':
      return uk.auth.notConfigured;
    case 'generic':
      return uk.errors.generic;
  }
}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, null);
  const message = errorMessage(state);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{uk.auth.password}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={message ? true : undefined}
          aria-describedby="login-error"
        />
        <p id="login-error" aria-live="polite" className="min-h-5 text-sm text-destructive">
          {message}
        </p>
      </div>
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
        {uk.auth.submit}
      </Button>
    </form>
  );
}

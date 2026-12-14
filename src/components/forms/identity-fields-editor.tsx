'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { InfoIcon, Loader2Icon } from 'lucide-react';
import { toast } from 'sonner';
import {
  countFormSubmissionsAction,
  rematchFormNowAction,
  resetIdentityFieldsAction,
  updateIdentityFieldsAction,
  type IdentityFieldsErrorCode,
} from '@/app/(app)/forms/[formId]/actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { IdentityConfig } from '@/lib/domain/detect';
import { IdentityConfigZ, type IdentityConfigErrorKey } from '@/lib/domain/identity';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

type ErrorCode = IdentityFieldsErrorCode | 'generic';

function errorText(code: ErrorCode): string {
  return code === 'generic' ? uk.errors.generic : uk.identity.errors[code];
}

/** Dictionary messages of the client-side validation (Requirement 7.9, design 6.2). */
function validationErrors(config: IdentityConfig): string[] {
  const parsed = IdentityConfigZ.safeParse(config);
  if (parsed.success) return [];
  const keys = new Set(parsed.error.issues.map((issue) => issue.message as IdentityConfigErrorKey));
  return [...keys].map((key) => uk.identity.errors[key.slice('identity.errors.'.length) as IdentityFieldsErrorCode]);
}

/** Select value of the "not set" option; the questions use their index, so any title is safe. */
const UNSET = 'unset';

type QuestionSelectProps = {
  label: string;
  /** Adds the muted "optional" suffix inside the label, so it is part of the accessible name. */
  optional?: boolean;
  value: string | null;
  options: readonly string[];
  disabled: boolean;
  invalid: boolean;
  describedBy: string;
  onChange: (value: string | null) => void;
};

function QuestionSelect({
  label,
  optional = false,
  value,
  options,
  disabled,
  invalid,
  describedBy,
  onChange,
}: QuestionSelectProps) {
  const id = useId();
  const index = value === null ? -1 : options.indexOf(value);
  // A stored title that is no longer among the options is still shown, and kept unless changed.
  const selectValue = value === null ? UNSET : index >= 0 ? String(index) : '';

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {optional ? (
          <>
            {' '}
            <span className="font-normal text-muted-foreground">{uk.formSettings.optional}</span>
          </>
        ) : null}
      </Label>
      <Select
        value={selectValue}
        disabled={disabled}
        onValueChange={(next) => onChange(next === UNSET ? null : (options[Number(next)] ?? null))}
      >
        <SelectTrigger
          id={id}
          className="w-full max-w-md"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
        >
          <SelectValue placeholder={value ?? undefined} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNSET}>{uk.formSettings.unset}</SelectItem>
          {options.map((option, i) => (
            <SelectItem key={option} value={String(i)}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type Dialog = { kind: 'save' | 'reset'; count: number };

type IdentityFieldsEditorProps = {
  formId: string;
  /** The stored Identity Fields; a missing patronymic question reads as unset. */
  config: IdentityConfig;
  /** Question titles to choose from, without the "not set" option (design 6.2). */
  options: readonly string[];
};

/**
 * The Identity Fields editor (design 6.2): name mode, the name questions (in split mode with the
 * optional patronymic), the Group question, client validation, and a confirmed save or reset
 * that re-matches every Submission of the Form.
 */
export function IdentityFieldsEditor({ formId, config: initial, options }: IdentityFieldsEditorProps) {
  const [config, setConfig] = useState<IdentityConfig>(initial);
  const [serverError, setServerError] = useState<ErrorCode | null>(null);
  // The last confirmation stays set while the dialog closes, so its text does not change.
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [open, setOpen] = useState(false);
  const [counting, setCounting] = useState<Dialog['kind'] | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();
  const legendId = useId();
  const saveRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);

  const errors = validationErrors(config);
  const busy = counting !== null || pending;

  function change(patch: Partial<IdentityConfig>) {
    setConfig((current) => ({ ...current, ...patch }));
    setServerError(null);
  }

  function fail(code: ErrorCode) {
    setServerError(code);
    toast.error(errorText(code));
  }

  async function openConfirmation(kind: Dialog['kind']) {
    if (kind === 'save' && errors.length > 0) return;
    setServerError(null);
    setCounting(kind);
    try {
      const result = await countFormSubmissionsAction(formId);
      if (result.ok) {
        setDialog({ kind, count: result.count });
        setOpen(true);
      } else fail(result.code);
    } catch {
      fail('generic');
    } finally {
      setCounting(null);
    }
  }

  function confirm() {
    if (dialog === null) return;
    const kind = dialog.kind;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof updateIdentityFieldsAction>>;
      try {
        result =
          kind === 'save' ? await updateIdentityFieldsAction(formId, config) : await resetIdentityFieldsAction(formId);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      setOpen(false);
      if (result.ok) toast.success(uk.common.saved);
      else fail(result.code);
    });
  }

  const messages = serverError === null ? errors : [...errors, errorText(serverError)];
  const invalid = errors.length > 0;

  return (
    <section aria-labelledby={`${legendId}-title`} className="flex flex-col gap-6">
      <h2 id={`${legendId}-title`} className="text-lg leading-tight font-semibold">
        {uk.formSettings.identityFields}
      </h2>

      <fieldset className="flex flex-col gap-3">
        <legend id={legendId} className="mb-3 text-sm font-medium">
          {uk.formSettings.nameMode.legend}
        </legend>
        <RadioGroup
          aria-labelledby={legendId}
          value={config.nameMode}
          disabled={busy}
          onValueChange={(value) => change({ nameMode: value as IdentityConfig['nameMode'] })}
        >
          {(['single', 'split'] as const).map((mode) => (
            <div key={mode} className="flex min-h-6 items-center gap-2 max-sm:min-h-11">
              <RadioGroupItem id={`${legendId}-${mode}`} value={mode} />
              <Label htmlFor={`${legendId}-${mode}`} className="min-h-6 font-normal max-sm:min-h-11 max-sm:flex-1">
                {uk.formSettings.nameMode[mode]}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>

      <div className="flex flex-col gap-4">
        {config.nameMode === 'single' ? (
          <QuestionSelect
            label={uk.formSettings.fullNameQuestion}
            value={config.fullNameQuestion}
            options={options}
            disabled={busy}
            invalid={invalid}
            describedBy={errorId}
            onChange={(fullNameQuestion) => change({ fullNameQuestion })}
          />
        ) : (
          <>
            <QuestionSelect
              label={uk.formSettings.surnameQuestion}
              value={config.surnameQuestion}
              options={options}
              disabled={busy}
              invalid={invalid}
              describedBy={errorId}
              onChange={(surnameQuestion) => change({ surnameQuestion })}
            />
            <QuestionSelect
              label={uk.formSettings.firstNameQuestion}
              value={config.firstNameQuestion}
              options={options}
              disabled={busy}
              invalid={invalid}
              describedBy={errorId}
              onChange={(firstNameQuestion) => change({ firstNameQuestion })}
            />
            <QuestionSelect
              label={uk.formSettings.patronymicQuestion}
              optional
              value={config.patronymicQuestion ?? null}
              options={options}
              disabled={busy}
              invalid={invalid}
              describedBy={errorId}
              onChange={(patronymicQuestion) => change({ patronymicQuestion })}
            />
          </>
        )}
        <QuestionSelect
          label={uk.formSettings.groupQuestion}
          value={config.groupQuestion}
          options={options}
          disabled={busy}
          invalid={invalid}
          describedBy={errorId}
          onChange={(groupQuestion) => change({ groupQuestion })}
        />
      </div>

      <div id={errorId} aria-live="polite" className="flex flex-col gap-1 text-sm text-destructive">
        {messages.map((message) => (
          <p key={message}>{message}</p>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          ref={saveRef}
          type="button"
          disabled={busy}
          aria-busy={counting === 'save'}
          onClick={() => openConfirmation('save')}
        >
          {counting === 'save' ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
          {uk.common.save}
        </Button>
        <Button
          ref={resetRef}
          type="button"
          variant="outline"
          disabled={busy}
          aria-busy={counting === 'reset'}
          onClick={() => openConfirmation('reset')}
        >
          {counting === 'reset' ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
          {uk.formSettings.reset}
        </Button>
      </div>

      <ConfirmDialog
        open={open && dialog !== null}
        onOpenChange={setOpen}
        title={uk.formSettings.confirm.title}
        description={dialog === null ? undefined : uk.formSettings.confirm.description(dialog.count, formatNumber(dialog.count))}
        actionLabel={dialog?.kind === 'reset' ? uk.formSettings.confirm.reset : uk.formSettings.confirm.save}
        pending={pending}
        onConfirm={confirm}
        returnFocusRef={dialog?.kind === 'reset' ? resetRef : saveRef}
      />
    </section>
  );
}

type RematchBannerProps = {
  formId: string;
  /** Unmatched Submissions with reason `identity_fields_unset` while all fields are now set. */
  unmatchedCount: number;
};

/**
 * The banner of design 6.1 I3: Identity Fields were detected after Submissions became Unmatched.
 * The re-match runs only after the Teacher confirms it (Requirement 10.6).
 */
export function RematchBanner({ formId, unmatchedCount }: RematchBannerProps) {
  const [count, setCount] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [counting, setCounting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const openerRef = useRef<HTMLButtonElement>(null);

  function fail() {
    setFailed(true);
    toast.error(uk.errors.generic);
  }

  async function openConfirmation() {
    setFailed(false);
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
        ok = (await rematchFormNowAction(formId)).ok;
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
        <p>{uk.formSettings.banner(unmatchedCount, formatNumber(unmatchedCount))}</p>
        <Button
          ref={openerRef}
          type="button"
          variant="outline"
          disabled={counting || pending}
          aria-busy={counting}
          onClick={openConfirmation}
        >
          {counting ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
          {uk.formSettings.rematch}
        </Button>
        <p aria-live="polite" className="text-sm text-destructive">
          {failed ? uk.errors.generic : null}
        </p>
      </AlertDescription>

      <ConfirmDialog
        open={open && count !== null}
        onOpenChange={setOpen}
        title={uk.formSettings.confirm.title}
        description={count === null ? undefined : uk.formSettings.confirm.description(count, formatNumber(count))}
        actionLabel={uk.formSettings.confirm.rematch}
        pending={pending}
        onConfirm={confirm}
        returnFocusRef={openerRef}
      />
    </Alert>
  );
}

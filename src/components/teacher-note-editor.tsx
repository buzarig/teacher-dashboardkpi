'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { Loader2Icon, NotebookPenIcon } from 'lucide-react';
import { toast } from 'sonner';
import { saveTeacherNoteAction, type SaveTeacherNoteActionResult } from '@/app/(app)/students/[studentId]/actions';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { uk } from '@/messages/uk';

type ErrorCode = Extract<SaveTeacherNoteActionResult, { ok: false }>['code'];

type TeacherNoteEditorProps = {
  studentId: string;
  body: string | null;
};

export function TeacherNoteEditor({ studentId, body: initial }: TeacherNoteEditorProps) {
  const [body, setBody] = useState(initial ?? '');
  const [savedBody, setSavedBody] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const headingId = useId();
  const fieldId = useId();
  const errorId = useId();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body;
    setError(null);
    setSavedBody(null);
    startTransition(async () => {
      let result: SaveTeacherNoteActionResult;
      try {
        result = await saveTeacherNoteAction(studentId, text);
      } catch {
        result = { ok: false, code: 'generic' };
      }
      if (result.ok) {
        setSavedBody(text);
        toast.success(uk.common.saved);
      } else {
        setError(result.code);
        toast.error(uk.errors[result.code]);
      }
    });
  }

  const saved = savedBody !== null && savedBody === body;

  return (
    <section aria-labelledby={headingId} className="panel flex flex-col gap-4">
      <h2 id={headingId} className="flex items-center gap-2 text-lg leading-tight font-semibold">
        <NotebookPenIcon aria-hidden="true" className="size-4" />
        <Label htmlFor={fieldId} className="text-lg leading-tight font-semibold">
          {uk.notes.title}
        </Label>
      </h2>
      <form onSubmit={save} className="flex flex-col gap-2">
        <Textarea
          id={fieldId}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-invalid={error !== null ? true : undefined}
          aria-describedby={errorId}
          className="min-h-24 wrap-anywhere"
        />
        <div id={errorId} aria-live="polite" className="text-sm text-destructive">
          {error !== null ? <p>{uk.errors[error]}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending} aria-busy={pending} className="max-sm:w-full">
            {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {uk.common.save}
          </Button>
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {saved ? uk.common.saved : null}
          </p>
        </div>
      </form>
    </section>
  );
}

import { jsonNoStore, unauthorized } from '@/lib/http';
import { log } from '@/lib/log';
import { ingestBatch } from '@/lib/services/sync';
import { isSyncAuthorized, readScriptVersion } from '@/lib/sync/syncAuth';
import { PostBodyZ, zodIssuePaths } from '@/lib/sync/syncContract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Stores one batch of Submissions for one Connected Form. Replies only after the commit. */
export async function POST(req: Request): Promise<Response> {
  const started = Date.now();
  let formId: string | undefined;
  let count: number | undefined;
  const done = (res: Response): Response => {
    log('sync.submissions', { formId, count, status: res.status, durationMs: Date.now() - started });
    return res;
  };

  // The secret is checked before anything touches the database.
  if (!isSyncAuthorized(req)) return done(unauthorized());

  try {
    const body: unknown = await req.json().catch(() => undefined);
    const parsed = PostBodyZ.safeParse(body);
    if (!parsed.success) {
      return done(jsonNoStore({ error: 'invalid_body', issues: zodIssuePaths(parsed.error) }, 400));
    }
    formId = parsed.data.formId;
    count = parsed.data.submissions.length;

    const result = await ingestBatch(parsed.data, readScriptVersion(req));
    if (result.status === 'unknown_form') return done(jsonNoStore({ error: 'unknown_form', formId }, 404));
    if (result.status === 'form_disconnected') {
      return done(jsonNoStore({ error: 'form_disconnected', formId }, 409));
    }
    return done(jsonNoStore(result.response));
  } catch {
    return done(jsonNoStore({ error: 'internal' }, 500));
  }
}

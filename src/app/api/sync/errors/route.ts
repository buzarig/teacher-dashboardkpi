import { jsonNoStore, unauthorized } from '@/lib/http';
import { log } from '@/lib/log';
import { recordSyncError } from '@/lib/services/sync';
import { isSyncAuthorized, readScriptVersion } from '@/lib/sync/syncAuth';
import { ErrorReportZ, zodIssuePaths } from '@/lib/sync/syncContract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Stores an error the Sync script reports for one Connected Form. */
export async function POST(req: Request): Promise<Response> {
  const started = Date.now();
  let formId: string | undefined;
  const done = (res: Response): Response => {
    log('sync.errors', { formId, status: res.status, durationMs: Date.now() - started });
    return res;
  };

  // The secret is checked before anything touches the database.
  if (!isSyncAuthorized(req)) return done(unauthorized());

  try {
    const body: unknown = await req.json().catch(() => undefined);
    const parsed = ErrorReportZ.safeParse(body);
    if (!parsed.success) {
      return done(jsonNoStore({ error: 'invalid_body', issues: zodIssuePaths(parsed.error) }, 400));
    }
    formId = parsed.data.formId;

    const result = await recordSyncError(parsed.data, readScriptVersion(req));
    if (result === 'unknown') return done(jsonNoStore({ error: 'unknown_form', formId }, 404));
    if (result === 'ignored') return done(jsonNoStore({ ok: true, ignored: true }));
    return done(jsonNoStore({ ok: true }));
  } catch {
    return done(jsonNoStore({ error: 'internal' }, 500));
  }
}

import { jsonNoStore, unauthorized } from '@/lib/http';
import { log } from '@/lib/log';
import { getSyncForms } from '@/lib/services/sync';
import { isSyncAuthorized, readScriptVersion } from '@/lib/sync/syncAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Connected Forms plus what is already stored for each (`?mode=full` lists every stored Submission). */
export async function GET(req: Request): Promise<Response> {
  const started = Date.now();
  const done = (res: Response): Response => {
    log('sync.forms', { status: res.status, durationMs: Date.now() - started });
    return res;
  };

  // The secret is checked before anything touches the database.
  if (!isSyncAuthorized(req)) return done(unauthorized());

  try {
    const mode = new URL(req.url).searchParams.get('mode') === 'full' ? 'full' : 'incremental';
    return done(jsonNoStore(await getSyncForms(mode, readScriptVersion(req))));
  } catch {
    return done(jsonNoStore({ error: 'internal' }, 500));
  }
}

// Sync health state for the navigation indicator (Requirement 5.2–5.5). Pure, no imports.

/** After this long without a successful Sync the indicator shows a warning (Requirement 5.5). */
export const SYNC_STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export type SyncHealthState = { kind: 'never' } | { kind: 'ok' } | { kind: 'stale' };

/** `never` without a recorded Sync, `stale` when more than 2 hours have passed, otherwise `ok`. */
export function syncHealthState(lastSuccessAt: Date | null, now: Date): SyncHealthState {
  if (lastSuccessAt === null) return { kind: 'never' };
  if (now.getTime() - lastSuccessAt.getTime() > SYNC_STALE_AFTER_MS) return { kind: 'stale' };
  return { kind: 'ok' };
}

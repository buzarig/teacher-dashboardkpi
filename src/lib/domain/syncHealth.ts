export const SYNC_STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export type SyncHealthState = { kind: 'never' } | { kind: 'ok' } | { kind: 'stale' };

export function syncHealthState(lastSuccessAt: Date | null, now: Date): SyncHealthState {
  if (lastSuccessAt === null) return { kind: 'never' };
  if (now.getTime() - lastSuccessAt.getTime() > SYNC_STALE_AFTER_MS) return { kind: 'stale' };
  return { kind: 'ok' };
}

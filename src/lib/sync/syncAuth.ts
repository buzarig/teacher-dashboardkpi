import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getSyncSecret } from '@/lib/env';

// Runs before any database access, so a request with a wrong secret never wakes the database.

const BEARER = /^Bearer (.+)$/;
const VERSION = /^\d{1,9}$/;

const sha256 = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

/**
 * True when the request carries `Authorization: Bearer <SYNC_SECRET>`. Both sides are hashed
 * to fixed-length digests and compared in constant time. Always false when SYNC_SECRET is
 * unset or empty, or when the header is missing or malformed.
 */
export function isSyncAuthorized(req: Request): boolean {
  const secret = getSyncSecret();
  if (secret === '') return false;
  const match = BEARER.exec(req.headers.get('authorization') ?? '');
  if (!match) return false;
  return timingSafeEqual(sha256(match[1]), sha256(secret));
}

/** The `X-Sync-Script-Version` header as a non-negative integer, or null when absent or invalid. */
export function readScriptVersion(req: Request): number | null {
  const value = req.headers.get('x-sync-script-version')?.trim();
  if (!value || !VERSION.test(value)) return null;
  return Number(value);
}

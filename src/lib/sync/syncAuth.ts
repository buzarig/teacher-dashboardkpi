import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getSyncSecret } from '@/lib/env';

const BEARER = /^Bearer (.+)$/;
const VERSION = /^\d{1,9}$/;

const sha256 = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

export function isSyncAuthorized(req: Request): boolean {
  const secret = getSyncSecret();
  if (secret === '') return false;
  const match = BEARER.exec(req.headers.get('authorization') ?? '');
  if (!match) return false;
  return timingSafeEqual(sha256(match[1]), sha256(secret));
}

export function readScriptVersion(req: Request): number | null {
  const value = req.headers.get('x-sync-script-version')?.trim();
  if (!value || !VERSION.test(value)) return null;
  return Number(value);
}

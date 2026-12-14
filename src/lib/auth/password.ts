import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getAdminPassword } from '@/lib/env';

const sha256 = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

/** True when ADMIN_PASSWORD is set and non-empty. Read on every call. */
export function isPasswordConfigured(): boolean {
  return getAdminPassword() !== '';
}

/**
 * Compares the input with the current ADMIN_PASSWORD in constant time. Both sides are hashed
 * to fixed-length digests first, so inputs of any length can be compared and the password
 * length does not leak. Always false when no password is configured.
 */
export function verifyPassword(input: string): boolean {
  const password = getAdminPassword();
  if (password === '') return false;
  return timingSafeEqual(sha256(input), sha256(password));
}

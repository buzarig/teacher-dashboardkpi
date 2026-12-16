import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getAdminPassword } from '@/lib/env';

const sha256 = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

export function isPasswordConfigured(): boolean {
  return getAdminPassword() !== '';
}

export function verifyPassword(input: string): boolean {
  const password = getAdminPassword();
  if (password === '') return false;
  return timingSafeEqual(sha256(input), sha256(password));
}

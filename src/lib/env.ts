import { z } from 'zod';

const optionalString = z.string().optional();

function read(name: string): string | undefined {
  return optionalString.parse(process.env[name]);
}

export function getDatabaseUrl(): string {
  const value = read('DATABASE_URL');
  if (!value) {
    throw new Error('DATABASE_URL is not set');
  }
  return value;
}

export function getAdminPassword(): string {
  return read('ADMIN_PASSWORD') ?? '';
}

export function getSyncSecret(): string {
  return read('SYNC_SECRET') ?? '';
}

export function isSyncSecretStrong(): boolean {
  return getSyncSecret().length >= 32;
}

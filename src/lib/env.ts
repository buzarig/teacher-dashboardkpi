export function getDatabaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) {
    throw new Error('DATABASE_URL is not set');
  }
  return value;
}

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD ?? '';
}

export function getSyncSecret(): string {
  return process.env.SYNC_SECRET ?? '';
}

export function isSyncSecretStrong(): boolean {
  return getSyncSecret().length >= 32;
}

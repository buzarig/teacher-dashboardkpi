import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireSession } from '@/lib/auth/dal';
import { getShellData } from '@/lib/services/queries';

export default async function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  await requireSession();
  const shell = await getShellData();

  return (
    <AppShell
      lastSuccessAt={shell.lastSuccessAt}
      unmatchedCount={shell.unmatchedCount}
      hasFormErrors={shell.hasFormErrors}
    >
      {children}
    </AppShell>
  );
}

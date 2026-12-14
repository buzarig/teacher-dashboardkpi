'use client';

import { useLayoutEffect } from 'react';
import { Button } from '@/components/ui/button';
import { DARK_QUERY, parseThemeChoice, resolveTheme, THEME_STORAGE_KEY } from '@/lib/theme';
import { uk } from '@/messages/uk';

import './globals.css';

/**
 * Applies the stored or operating-system theme. This page renders only on the client, so the
 * head script of the root layout never runs here (design 5.1). Blocked storage or a missing
 * matchMedia leaves the light theme.
 */
function useStoredTheme() {
  useLayoutEffect(() => {
    try {
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        // Blocked storage: follow the operating system.
      }
      const theme = resolveTheme(parseThemeChoice(stored), window.matchMedia(DARK_QUERY).matches);
      const root = document.documentElement;
      root.classList.toggle('dark', theme === 'dark');
      root.style.colorScheme = theme;
    } catch {
      // No matchMedia: keep the light theme.
    }
  }, []);
}

/**
 * Replaces the root layout when it fails (for example, when the database is unreachable),
 * so it renders its own html and body (design 16).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  useStoredTheme();
  return (
    <html lang="uk" suppressHydrationWarning>
      <body>
        <title>{uk.app.title}</title>
        <main
          role="alert"
          className="mx-auto flex w-full max-w-[1280px] flex-col items-start gap-4 px-4 py-12 lg:px-8"
        >
          <p>{uk.errors.generic}</p>
          <Button type="button" onClick={() => retry()}>
            {uk.common.retry}
          </Button>
        </main>
      </body>
    </html>
  );
}

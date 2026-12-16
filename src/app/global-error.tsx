'use client';

import { useLayoutEffect } from 'react';
import { Button } from '@/components/ui/button';
import { DARK_QUERY, parseThemeChoice, resolveTheme, THEME_STORAGE_KEY } from '@/lib/theme';
import { uk } from '@/messages/uk';

import './globals.css';

function useStoredTheme() {
  useLayoutEffect(() => {
    try {
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
      }
      const theme = resolveTheme(parseThemeChoice(stored), window.matchMedia(DARK_QUERY).matches);
      const root = document.documentElement;
      root.classList.toggle('dark', theme === 'dark');
      root.style.colorScheme = theme;
    } catch {
    }
  }, []);
}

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

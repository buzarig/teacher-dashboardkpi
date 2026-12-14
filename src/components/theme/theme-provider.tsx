'use client';

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { resolveTheme, type ResolvedTheme, type ThemeChoice } from '@/lib/theme';
import {
  applyResolvedTheme,
  getPrefersDark,
  getThemeChoice,
  setThemeChoice,
  subscribePrefersDark,
  subscribeThemeChoice,
} from '@/lib/theme-store';

type ThemeContextValue = {
  choice: ThemeChoice;
  /** Null until mounted, so nothing theme-dependent renders during hydration. */
  resolved: ResolvedTheme | null;
  setChoice: (choice: ThemeChoice) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const subscribeNothing = () => () => {};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const choice = useSyncExternalStore(subscribeThemeChoice, getThemeChoice, () => 'system' as const);
  const prefersDark = useSyncExternalStore(subscribePrefersDark, getPrefersDark, () => false);
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

  // Re-applies the class after a development remount resets the <html> attributes.
  // Reads the environment directly, never the server snapshot.
  useLayoutEffect(() => {
    applyResolvedTheme(resolveTheme(getThemeChoice(), getPrefersDark()));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      choice,
      resolved: mounted ? resolveTheme(choice, prefersDark) : null,
      setChoice: setThemeChoice,
    }),
    [choice, prefersDark, mounted],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}

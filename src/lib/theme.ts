// Theme choice shared by the head script, the theme store and the provider.
// Pure: no React and no DOM access at import time.

export const THEME_STORAGE_KEY = 'td-theme';
export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type ResolvedTheme = 'light' | 'dark';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Any stored value → a valid choice; unknown or missing → 'system' (Requirement 22.3). */
export function parseThemeChoice(value: unknown): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === value) ?? 'system';
}

/** System follows the operating system (Requirement 22.4). */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return prefersDark ? 'dark' : 'light';
  return choice;
}

/**
 * Inline script for <head>: sets the `dark` class on <html> before the first paint
 * (Requirement 22.8). Built from the constants above so the script and the app agree.
 * Blocked storage or a missing matchMedia never throws.
 */
export const THEME_SCRIPT =
  '(function(){try{var c=null;' +
  `try{c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}` +
  'if(c!=="light"&&c!=="dark")c="system";' +
  `var d=c==="dark"||(c==="system"&&window.matchMedia(${JSON.stringify(DARK_QUERY)}).matches);` +
  'document.documentElement.classList.toggle("dark",d)}catch(e){}})()';

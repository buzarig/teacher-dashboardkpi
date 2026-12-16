export const THEME_STORAGE_KEY = 'td-theme';
export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type ResolvedTheme = 'light' | 'dark';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export function parseThemeChoice(value: unknown): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === value) ?? 'system';
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return prefersDark ? 'dark' : 'light';
  return choice;
}

// Застосовуємо тему до першого показу сторінки
export const THEME_SCRIPT =
  '(function(){try{var c=null;' +
  `try{c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}` +
  'if(c!=="light"&&c!=="dark")c="system";' +
  `var d=c==="dark"||(c==="system"&&window.matchMedia(${JSON.stringify(DARK_QUERY)}).matches);` +
  'document.documentElement.classList.toggle("dark",d)}catch(e){}})()';

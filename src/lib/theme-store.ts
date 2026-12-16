import {
  DARK_QUERY,
  parseThemeChoice,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemeChoice,
} from '@/lib/theme';

let memoryChoice: ThemeChoice | null = null;

const choiceListeners = new Set<() => void>();

function readStoredChoice(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function getThemeChoice(): ThemeChoice {
  return memoryChoice ?? readStoredChoice();
}

function notifyChoice() {
  for (const listener of choiceListeners) listener();
}

export function setThemeChoice(choice: ThemeChoice): void {
  memoryChoice = choice;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
  }
  applyResolvedTheme(resolveTheme(choice, getPrefersDark()));
  notifyChoice();
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
  memoryChoice = parseThemeChoice(event.key === null ? null : event.newValue);
  applyResolvedTheme(resolveTheme(memoryChoice, getPrefersDark()));
  notifyChoice();
}

export function subscribeThemeChoice(listener: () => void): () => void {
  choiceListeners.add(listener);
  if (choiceListeners.size === 1) window.addEventListener('storage', onStorage);
  return () => {
    choiceListeners.delete(listener);
    if (choiceListeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

function darkQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(DARK_QUERY);
}

export function getPrefersDark(): boolean {
  return darkQuery()?.matches ?? false;
}

export function subscribePrefersDark(listener: () => void): () => void {
  const query = darkQuery();
  if (!query) return () => {};
  const onChange = () => {
    if (getThemeChoice() === 'system') applyResolvedTheme(resolveTheme('system', query.matches));
    listener();
  };
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function applyResolvedTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.setAttribute('data-theme-switching', '');
  root.classList.toggle('dark', theme === 'dark');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => root.removeAttribute('data-theme-switching'));
  });
}

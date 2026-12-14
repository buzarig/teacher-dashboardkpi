import {
  DARK_QUERY,
  parseThemeChoice,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemeChoice,
} from '@/lib/theme';

// Theme state outside React. The DOM is touched only inside functions, so the module
// can be imported on the server.

// The choice made in this page view; it wins over storage, so a blocked storage still
// keeps the choice until the next visit (Requirement 22.11).
let memoryChoice: ThemeChoice | null = null;

const choiceListeners = new Set<() => void>();

function readStoredChoice(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** Current choice: memory first, then storage. */
export function getThemeChoice(): ThemeChoice {
  return memoryChoice ?? readStoredChoice();
}

function notifyChoice() {
  for (const listener of choiceListeners) listener();
}

/** Writes memory, then storage (blocked storage → memory only), applies the class, notifies subscribers. */
export function setThemeChoice(choice: ThemeChoice): void {
  memoryChoice = choice;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage is blocked: the choice lasts for this page view only.
  }
  applyResolvedTheme(resolveTheme(choice, getPrefersDark()));
  notifyChoice();
}

// A choice made in another tab of the same browser.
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

/** Whether the operating system prefers a dark colour scheme; false without matchMedia. */
export function getPrefersDark(): boolean {
  return darkQuery()?.matches ?? false;
}

/** Follows operating system changes; with System chosen the class changes at once (Requirement 22.5). */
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

/**
 * Sets or removes the `dark` class on <html>. The change is wrapped in `data-theme-switching`
 * for two animation frames, so colour transitions do not play and the switch is immediate
 * (Requirement 22.6).
 */
export function applyResolvedTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.setAttribute('data-theme-switching', '');
  root.classList.toggle('dark', theme === 'dark');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => root.removeAttribute('data-theme-switching'));
  });
}

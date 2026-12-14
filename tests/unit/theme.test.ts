// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DARK_QUERY,
  parseThemeChoice,
  resolveTheme,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
} from '@/lib/theme';

// Theme choice: default System, OS following, persistence and blocked storage (Requirement 22).

type ChangeListener = () => void;

/** A matchMedia stub whose dark-scheme answer can be changed and announced. */
function stubMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<ChangeListener>();
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query === DARK_QUERY ? dark : false;
    },
    addEventListener: (_type: string, listener: ChangeListener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: ChangeListener) => listeners.delete(listener),
  }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMedia });
  return {
    setDark(value: boolean) {
      dark = value;
      for (const listener of listeners) listener();
    },
  };
}

function stubStorage(storage: Partial<Storage>) {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
}

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

function runThemeScript() {
  new Function(THEME_SCRIPT)();
}

function hasDarkClass() {
  return document.documentElement.classList.contains('dark');
}

const originalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');

beforeEach(() => {
  document.documentElement.className = '';
});

afterEach(() => {
  if (originalStorage) Object.defineProperty(window, 'localStorage', originalStorage);
  Reflect.deleteProperty(window, 'matchMedia');
  vi.restoreAllMocks();
});

describe('parseThemeChoice', () => {
  it('keeps the valid choices', () => {
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice('dark')).toBe('dark');
    expect(parseThemeChoice('system')).toBe('system');
  });

  it('falls back to system for unknown or missing values', () => {
    expect(parseThemeChoice('blue')).toBe('system');
    expect(parseThemeChoice('Dark')).toBe('system');
    expect(parseThemeChoice(null)).toBe('system');
    expect(parseThemeChoice(undefined)).toBe('system');
    expect(parseThemeChoice(1)).toBe('system');
  });
});

describe('resolveTheme', () => {
  it.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark'],
  ] as const)('%s with OS dark = %s → %s', (choice, prefersDark, expected) => {
    expect(resolveTheme(choice, prefersDark)).toBe(expected);
  });
});

describe('THEME_SCRIPT', () => {
  it('uses the storage key and the dark query', () => {
    expect(THEME_SCRIPT).toContain(JSON.stringify(THEME_STORAGE_KEY));
    expect(THEME_SCRIPT).toContain(JSON.stringify(DARK_QUERY));
  });

  it('sets the class for a stored dark choice', () => {
    stubMatchMedia(false);
    stubStorage(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }));
    runThemeScript();
    expect(hasDarkClass()).toBe(true);
  });

  it('sets no class for a stored light choice while the OS prefers dark', () => {
    stubMatchMedia(true);
    stubStorage(memoryStorage({ [THEME_STORAGE_KEY]: 'light' }));
    document.documentElement.classList.add('dark');
    runThemeScript();
    expect(hasDarkClass()).toBe(false);
  });

  it('follows the OS when nothing is stored', () => {
    stubMatchMedia(true);
    stubStorage(memoryStorage());
    runThemeScript();
    expect(hasDarkClass()).toBe(true);
  });

  it('falls back to system without throwing when storage is blocked', () => {
    stubMatchMedia(true);
    stubStorage({
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => runThemeScript()).not.toThrow();
    expect(hasDarkClass()).toBe(true);
  });
});

describe('theme store', () => {
  async function loadStore() {
    vi.resetModules();
    return import('@/lib/theme-store');
  }

  it('reads the stored choice and defaults to system', async () => {
    stubMatchMedia(false);
    stubStorage(memoryStorage());
    const store = await loadStore();
    expect(store.getThemeChoice()).toBe('system');

    stubStorage(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }));
    expect(store.getThemeChoice()).toBe('dark');
  });

  it('stores the choice, applies the class and notifies subscribers', async () => {
    stubMatchMedia(false);
    const storage = memoryStorage();
    stubStorage(storage);
    const store = await loadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribeThemeChoice(listener);

    store.setThemeChoice('dark');

    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(hasDarkClass()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('keeps the choice in memory and applies the class when storage writes are blocked', async () => {
    stubMatchMedia(false);
    stubStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
    });
    const store = await loadStore();

    expect(() => store.setThemeChoice('dark')).not.toThrow();
    expect(hasDarkClass()).toBe(true);
    expect(store.getThemeChoice()).toBe('dark');
  });

  it('marks the switch on <html> and clears it after two animation frames', async () => {
    stubMatchMedia(false);
    stubStorage(memoryStorage());
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const store = await loadStore();
    const root = document.documentElement;

    store.applyResolvedTheme('dark');
    expect(root.hasAttribute('data-theme-switching')).toBe(true);
    frames.shift()!(0);
    expect(root.hasAttribute('data-theme-switching')).toBe(true);
    frames.shift()!(0);
    expect(root.hasAttribute('data-theme-switching')).toBe(false);
  });

  it('applies an OS change at once while the choice is system', async () => {
    const media = stubMatchMedia(false);
    stubStorage(memoryStorage());
    const store = await loadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribePrefersDark(listener);

    media.setDark(true);
    expect(hasDarkClass()).toBe(true);
    expect(store.getPrefersDark()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    media.setDark(false);
    expect(hasDarkClass()).toBe(false);
    unsubscribe();
  });

  it('ignores an OS change while light or dark is chosen', async () => {
    const media = stubMatchMedia(false);
    stubStorage(memoryStorage());
    const store = await loadStore();
    store.setThemeChoice('light');
    const unsubscribe = store.subscribePrefersDark(() => {});

    media.setDark(true);
    expect(hasDarkClass()).toBe(false);
    unsubscribe();
  });

  it('reports no OS dark preference without matchMedia', async () => {
    stubStorage(memoryStorage());
    const store = await loadStore();
    expect(store.getPrefersDark()).toBe(false);
  });

  it('takes a choice made in another tab from the storage event', async () => {
    stubMatchMedia(false);
    stubStorage(memoryStorage());
    const store = await loadStore();
    store.setThemeChoice('light');
    const listener = vi.fn();
    const unsubscribe = store.subscribeThemeChoice(listener);

    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }));
    expect(store.getThemeChoice()).toBe('dark');
    expect(hasDarkClass()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'light' }));
    expect(store.getThemeChoice()).toBe('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

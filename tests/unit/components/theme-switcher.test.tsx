// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_QUERY, THEME_STORAGE_KEY } from '@/lib/theme';
import { uk } from '@/messages/uk';

// Theme switcher: three options, System by default, keyboard, persistence, OS following
// (Requirement 22.1, 22.3, 22.5–22.7, 22.10).

type ChangeListener = () => void;

/** A matchMedia stub whose dark-scheme answer can be changed and announced. */
function stubMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<ChangeListener>();
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query === DARK_QUERY ? dark : true;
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

function hasDarkClass() {
  return document.documentElement.classList.contains('dark');
}

/**
 * Renders the switcher from fresh modules, as on a new page load: the store keeps the
 * choice of a page view in module memory.
 */
async function renderSwitcher(orientation: 'horizontal' | 'vertical' = 'horizontal') {
  vi.resetModules();
  const rtl = await import('@testing-library/react');
  const { default: userEvent } = await import('@testing-library/user-event');
  const { ThemeProvider } = await import('@/components/theme/theme-provider');
  const { ThemeSwitcher } = await import('@/components/theme/theme-switcher');
  const { TooltipProvider } = await import('@/components/ui/tooltip');
  rendered.push(rtl.cleanup);
  rtl.render(
    <ThemeProvider>
      <TooltipProvider>
        <ThemeSwitcher orientation={orientation} />
      </TooltipProvider>
    </ThemeProvider>,
  );
  return { screen: rtl.screen, act: rtl.act, user: userEvent.setup() };
}

/**
 * Holds the arrow key down until the moved focus has selected the next item: the group
 * moves focus in a timeout and selects only while an arrow key is down, as in a browser.
 */
async function pressArrow(user: { keyboard: (keys: string) => Promise<void> }, key: string) {
  await user.keyboard(`{${key}>}`);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await user.keyboard(`{/${key}}`);
}

const rendered: (() => void)[] = [];
let storage: Storage;

beforeEach(() => {
  storage = memoryStorage();
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
  stubMatchMedia(false);
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  for (const cleanup of rendered.splice(0)) cleanup();
});

const radioNames = [uk.theme.light, uk.theme.dark, uk.theme.system];

describe('ThemeSwitcher', () => {
  it('is a named radio group with Light, Dark and System in that order', async () => {
    const { screen } = await renderSwitcher();
    const group = screen.getByRole('radiogroup', { name: uk.theme.label });
    const radios = screen.getAllByRole('radio');
    expect(radios.every((radio) => group.contains(radio))).toBe(true);
    expect(radios.map((radio) => radio.textContent)).toEqual(radioNames);
    radioNames.forEach((name, index) => expect(screen.getByRole('radio', { name })).toBe(radios[index]));
  });

  it('has System checked by default', async () => {
    const { screen } = await renderSwitcher();
    expect(screen.getByRole('radio', { name: uk.theme.system }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: uk.theme.light }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: uk.theme.dark }).getAttribute('aria-checked')).toBe('false');
  });

  it('applies and stores Dark on click and moves the checked state', async () => {
    const { screen, user } = await renderSwitcher();
    await user.click(screen.getByRole('radio', { name: uk.theme.dark }));
    expect(hasDarkClass()).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('radio', { name: uk.theme.dark }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: uk.theme.system }).getAttribute('aria-checked')).toBe('false');
  });

  it('changes the selection with the arrow keys', async () => {
    const { screen, user } = await renderSwitcher();
    await user.click(screen.getByRole('radio', { name: uk.theme.light }));
    expect(hasDarkClass()).toBe(false);

    await pressArrow(user, 'ArrowRight');
    const dark = screen.getByRole('radio', { name: uk.theme.dark });
    expect(document.activeElement).toBe(dark);
    expect(dark.getAttribute('aria-checked')).toBe('true');
    expect(hasDarkClass()).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await pressArrow(user, 'ArrowLeft');
    expect(screen.getByRole('radio', { name: uk.theme.light }).getAttribute('aria-checked')).toBe('true');
    expect(hasDarkClass()).toBe(false);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('restores the stored choice on a fresh render', async () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    const { screen } = await renderSwitcher();
    expect(screen.getByRole('radio', { name: uk.theme.dark }).getAttribute('aria-checked')).toBe('true');
    expect(hasDarkClass()).toBe(true);
  });

  it('follows an operating system change while System is selected', async () => {
    const media = stubMatchMedia(false);
    const { act } = await renderSwitcher();
    expect(hasDarkClass()).toBe(false);
    act(() => media.setDark(true));
    expect(hasDarkClass()).toBe(true);
    act(() => media.setDark(false));
    expect(hasDarkClass()).toBe(false);
  });

  it('exposes the same three named radios in the vertical orientation', async () => {
    const { screen } = await renderSwitcher('vertical');
    expect(screen.getByRole('radiogroup', { name: uk.theme.label })).toBeTruthy();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    radioNames.forEach((name, index) => expect(screen.getByRole('radio', { name })).toBe(radios[index]));
    expect(screen.getByRole('radio', { name: uk.theme.system }).getAttribute('aria-checked')).toBe('true');
  });
});

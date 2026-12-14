// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import GlobalError from '@/app/global-error';
import { DARK_QUERY, THEME_STORAGE_KEY } from '@/lib/theme';

// The global error page applies the stored or operating-system theme itself (Requirement 22.7).

function stubMatchMedia(dark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ media: query, matches: query === DARK_QUERY ? dark : true }),
  });
}

let root: Root | null = null;

/** Renders the page into the document, as Next.js does when the root layout fails. */
function renderGlobalError() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  root = createRoot(document);
  act(() => root?.render(<GlobalError error={new Error('failed')} retry={() => {}} />));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  window.localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = '';
});

describe('GlobalError theme', () => {
  it('applies the stored dark theme', () => {
    stubMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderGlobalError();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('follows a dark operating system when the choice is system', () => {
    stubMatchMedia(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    renderGlobalError();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('keeps the light theme for a stored light choice', () => {
    stubMatchMedia(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    renderGlobalError();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });
});

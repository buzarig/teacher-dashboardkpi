import { useSyncExternalStore } from 'react';

export type Breakpoint = 'narrow' | 'medium' | 'wide';

const MEDIUM_QUERY = '(min-width: 40rem)';
const WIDE_QUERY = '(min-width: 64rem)';

function queries(): [MediaQueryList, MediaQueryList] | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return [window.matchMedia(MEDIUM_QUERY), window.matchMedia(WIDE_QUERY)];
}

function subscribe(listener: () => void): () => void {
  const lists = queries();
  if (!lists) return () => {};
  lists.forEach((list) => list.addEventListener('change', listener));
  return () => lists.forEach((list) => list.removeEventListener('change', listener));
}

function getSnapshot(): Breakpoint {
  const lists = queries();
  if (!lists) return 'wide';
  const [medium, wide] = lists;
  if (wide.matches) return 'wide';
  return medium.matches ? 'medium' : 'narrow';
}

function getServerSnapshot(): Breakpoint | null {
  return null;
}

/**
 * The current layout width class (design 7.1): narrow below 640 px, medium up to 1023 px, wide from
 * 1024 px. `null` during server render and hydration; then the live value, updated without reload
 * when the width crosses a breakpoint. Without matchMedia it is 'wide'.
 */
export function useBreakpoint(): Breakpoint | null {
  return useSyncExternalStore<Breakpoint | null>(subscribe, getSnapshot, getServerSnapshot);
}

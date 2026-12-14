'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { pageVariants } from '@/lib/motion';

let hydrated = false;

/** Called once the app shell has mounted; later page changes play the entrance. */
export function markHydrated() {
  hydrated = true;
}

/** False on the server and on the first render after a hard load. */
export function hasHydrated() {
  return hydrated;
}

/**
 * Page content entrance on navigation. Keyed by the pathname only, so search-param changes
 * never remount the page. The first render after a hard load and reduced motion start in
 * the final state, so the content is visible without the animation. No exit animation.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();
  const entrance = hasHydrated() && !reducedMotion;

  return (
    <m.div key={pathname} initial={entrance ? 'hidden' : false} animate="shown" variants={pageVariants}>
      {children}
    </m.div>
  );
}

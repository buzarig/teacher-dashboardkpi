'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { pageVariants } from '@/lib/motion';

let hydrated = false;

export function markHydrated() {
  hydrated = true;
}

export function hasHydrated() {
  return hydrated;
}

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

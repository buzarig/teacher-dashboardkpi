'use client';

import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';
import { MOTION } from '@/lib/motion';

const loadFeatures = () => import('./motion-features').then((m) => m.default);

/**
 * Animation features load after hydration and never block the first render. Transform and
 * layout animations follow the operating system's reduced-motion setting.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={MOTION.transition.base}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

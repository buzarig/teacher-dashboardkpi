'use client';

import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';
import { MOTION } from '@/lib/motion';

const loadFeatures = () => import('./motion-features').then((m) => m.default);

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={MOTION.transition.base}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

import { useEffect, useState, type CSSProperties } from 'react';
import { MOTION } from '@/lib/motion';

/** The stagger ends this long after mount, when the last item has finished entering. */
const ACTIVE_MS = 500;

export type StaggerContainerProps = { 'data-stagger'?: '' };
export type StaggerItemProps = { 'data-stagger-item': ''; style: CSSProperties & { '--stagger-i': number } };

/**
 * First-render stagger (Requirement 23.4). `resetKey` changes (search, filter, sort) end it early so
 * it never replays. The animation itself is CSS (`[data-stagger] > [data-stagger-item]`); the items
 * keep their final layout box from the first frame, and without JavaScript the animation still
 * completes.
 */
export function useEntranceStagger(resetKey: unknown): {
  containerProps: StaggerContainerProps;
  itemProps: (index: number) => StaggerItemProps;
} {
  const [active, setActive] = useState(true);
  const [initialKey, setInitialKey] = useState(resetKey);

  if (!Object.is(resetKey, initialKey)) {
    setInitialKey(resetKey);
    setActive(false);
  }

  useEffect(() => {
    const timer = setTimeout(() => setActive(false), ACTIVE_MS);
    return () => clearTimeout(timer);
  }, []);

  return {
    containerProps: active ? { 'data-stagger': '' } : {},
    itemProps: (index) => ({
      'data-stagger-item': '',
      style: { '--stagger-i': Math.min(index, MOTION.stagger.maxIndex) },
    }),
  };
}

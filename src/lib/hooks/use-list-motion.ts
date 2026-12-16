import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { MOTION } from '@/lib/motion';

const ACTIVE_MS = 500;

export type StaggerContainerProps = { 'data-stagger'?: '' };
export type StaggerItemProps = { 'data-stagger-item': ''; style: CSSProperties & { '--stagger-i': number } };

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

export function useListMotion(order: string) {
  const container = useRef<HTMLDivElement>(null);
  const previous = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const root = container.current;
    if (!root || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
    // Анімуємо лише видимі рядки
    const rows = root.querySelectorAll<HTMLElement>('[data-item-key]');
    const next = new Map<string, number>();
    const moves: { element: HTMLElement; delta: number }[] = [];
    const top = root.getBoundingClientRect().top;
    for (const element of rows) {
      const key = element.dataset.itemKey!;
      const rect = element.getBoundingClientRect();
      if (!rect.height || rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const y = rect.top - top;
      next.set(key, y);
      const old = previous.current.get(key);
      if (previous.current.size && old !== y) {
        moves.push({ element, delta: old === undefined ? 12 : old - y });
      }
    }
    previous.current = next;
    const animations = moves.map(({ element, delta }, i) => {
      const offset = Math.max(-64, Math.min(64, delta));
      return element.animate(
        [
          { transform: `translateY(${offset}px)`, opacity: 0.25 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: 310, delay: Math.min(i, 8) * 12, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [order]);

  return container;
}

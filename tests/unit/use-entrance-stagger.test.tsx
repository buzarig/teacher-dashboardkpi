// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEntranceStagger } from '@/lib/hooks/use-entrance-stagger';
import { MOTION } from '@/lib/motion';

// Rows are staggered on the first render only: the stagger ends after 500 ms or at once when the
// list's reset key changes, so it never replays (Requirement 23.4).

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function List({ count, resetKey = null }: { count: number; resetKey?: unknown }) {
  const { containerProps, itemProps } = useEntranceStagger(resetKey);
  return (
    <ul {...containerProps} data-testid="list">
      {Array.from({ length: count }, (_, index) => (
        <li key={index} {...itemProps(index)} data-testid="item" />
      ))}
    </ul>
  );
}

const list = () => screen.getByTestId('list');
const items = () => screen.getAllByTestId('item');

describe('useEntranceStagger', () => {
  it('marks the container and every item on the first render', () => {
    render(<List count={3} />);
    expect(list().hasAttribute('data-stagger')).toBe(true);
    items().forEach((item, index) => {
      expect(item.hasAttribute('data-stagger-item')).toBe(true);
      expect(item.style.getPropertyValue('--stagger-i')).toBe(String(index));
    });
  });

  it('ends the stagger 500 ms after mount', () => {
    render(<List count={3} />);
    act(() => vi.advanceTimersByTime(499));
    expect(list().hasAttribute('data-stagger')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(list().hasAttribute('data-stagger')).toBe(false);
  });

  it('ends the stagger at once when the reset key changes', () => {
    const { rerender } = render(<List count={3} resetKey="a" />);
    expect(list().hasAttribute('data-stagger')).toBe(true);
    rerender(<List count={3} resetKey="b" />);
    expect(list().hasAttribute('data-stagger')).toBe(false);
  });

  it('keeps the stagger when the list re-renders with the same reset key', () => {
    const { rerender } = render(<List count={3} resetKey="a" />);
    rerender(<List count={4} resetKey="a" />);
    expect(list().hasAttribute('data-stagger')).toBe(true);
  });

  it('caps the item index at the last stagger step', () => {
    render(<List count={15} />);
    const indexes = items().map((item) => Number(item.style.getPropertyValue('--stagger-i')));
    expect(MOTION.stagger.maxIndex).toBe(11);
    expect(indexes.slice(0, 12)).toEqual(Array.from({ length: 12 }, (_, index) => index));
    expect(indexes.slice(12)).toEqual([11, 11, 11]);
  });
});

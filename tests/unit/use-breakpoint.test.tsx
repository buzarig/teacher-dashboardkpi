// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBreakpoint } from '@/lib/hooks/use-breakpoint';

// The layout width class follows the viewport live: narrow below 40rem, medium below 64rem, wide
// from 64rem (design 7.1, Requirement 25.6).

/** A matchMedia stub whose width can be changed and announced to the listeners. */
function stubWidth(initialPx: number) {
  let width = initialPx;
  const listeners = new Set<() => void>();
  const matches = (query: string) => {
    const rem = Number(/min-width:\s*([\d.]+)rem/.exec(query)?.[1]);
    return width >= rem * 16;
  };
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return matches(query);
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMedia });
  return {
    resize(px: number) {
      width = px;
      listeners.forEach((listener) => listener());
    },
  };
}

function Probe() {
  return <p data-testid="bp">{useBreakpoint() ?? 'null'}</p>;
}

const value = () => screen.getByTestId('bp').textContent;

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('useBreakpoint', () => {
  it('is narrow below 640 px', () => {
    stubWidth(360);
    render(<Probe />);
    expect(value()).toBe('narrow');
  });

  it('is medium from 640 px to 1023 px', () => {
    stubWidth(640);
    render(<Probe />);
    expect(value()).toBe('medium');
    cleanup();
    stubWidth(1023);
    render(<Probe />);
    expect(value()).toBe('medium');
  });

  it('is wide from 1024 px', () => {
    stubWidth(1024);
    render(<Probe />);
    expect(value()).toBe('wide');
  });

  it('updates on a change event without remounting', () => {
    const screenWidth = stubWidth(1440);
    render(<Probe />);
    expect(value()).toBe('wide');
    act(() => screenWidth.resize(800));
    expect(value()).toBe('medium');
    act(() => screenWidth.resize(360));
    expect(value()).toBe('narrow');
    act(() => screenWidth.resize(1024));
    expect(value()).toBe('wide');
  });

  it('is wide without matchMedia', () => {
    Reflect.deleteProperty(window, 'matchMedia');
    render(<Probe />);
    expect(value()).toBe('wide');
  });
});

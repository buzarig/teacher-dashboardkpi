import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MOTION } from '@/lib/motion';

// Motion timings: durations within 150–250 ms, exits never slower than entrances, small
// distances, a bounded list stagger, and CSS tokens that equal the TypeScript values
// (Requirement 23.1, 23.2, 23.4, 23.7).

const CSS = readFileSync(fileURLToPath(new URL('../../src/app/globals.css', import.meta.url)), 'utf8');

function cssDurationMs(name: string): number {
  const match = CSS.match(new RegExp(`--duration-${name}:\\s*(\\d+(?:\\.\\d+)?)ms;`));
  if (!match) throw new Error(`--duration-${name} is not defined`);
  return Number(match[1]);
}

const toMs = (seconds: number) => Math.round(seconds * 1000);

describe('motion tokens', () => {
  it('keeps every duration within 150–250 ms', () => {
    for (const seconds of Object.values(MOTION.duration)) {
      expect(toMs(seconds)).toBeGreaterThanOrEqual(150);
      expect(toMs(seconds)).toBeLessThanOrEqual(250);
    }
    for (const transition of Object.values(MOTION.transition)) {
      expect(toMs(transition.duration)).toBeGreaterThanOrEqual(150);
      expect(toMs(transition.duration)).toBeLessThanOrEqual(250);
    }
  });

  it('never makes an exit slower than its entrance', () => {
    // Dialogs enter with `base` and exit with `fast`; sheets enter with `slow` and exit with `base`.
    expect(toMs(MOTION.duration.fast)).toBe(150);
    expect(toMs(MOTION.duration.base)).toBe(200);
    expect(toMs(MOTION.duration.slow)).toBe(250);
    expect(MOTION.duration.fast).toBeLessThanOrEqual(MOTION.duration.base);
    expect(MOTION.duration.base).toBeLessThanOrEqual(MOTION.duration.slow);
  });

  it('moves the page content by at most 8 px', () => {
    expect(MOTION.distance.pageY).toBeLessThanOrEqual(8);
  });

  it('finishes the list stagger within 500 ms', () => {
    const lastEnd = MOTION.stagger.maxIndex * MOTION.stagger.stepMs + toMs(MOTION.duration.base);
    expect(lastEnd).toBeLessThanOrEqual(500);
  });

  it('defines the CSS duration tokens with the TypeScript values', () => {
    expect(cssDurationMs('fast')).toBe(toMs(MOTION.duration.fast));
    expect(cssDurationMs('base')).toBe(toMs(MOTION.duration.base));
    expect(cssDurationMs('slow')).toBe(toMs(MOTION.duration.slow));
  });

  it('runs the skeleton shimmer in a 1.6 s cycle', () => {
    expect(CSS).toMatch(/--animate-shimmer:\s*td-shimmer 1\.6s linear infinite;/);
  });

  it('uses the TypeScript stagger step in the CSS stagger delay', () => {
    const match = CSS.match(/animation-delay:\s*calc\(var\(--stagger-i, 0\) \* (\d+)ms\);/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(MOTION.stagger.stepMs);
  });
});

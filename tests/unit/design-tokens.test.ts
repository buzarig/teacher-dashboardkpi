import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The color tokens of the design specification must exist in the light and the dark theme,
// use cool surfaces, and keep cobalt navigation and primary actions consistent.

const CSS = readFileSync(fileURLToPath(new URL('../../src/app/globals.css', import.meta.url)), 'utf8');

const UI_TOKENS = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'border',
  'input',
  'ring',
  'overlay',
  'sidebar',
  'sidebar-foreground',
  'sidebar-primary',
  'sidebar-primary-foreground',
  'sidebar-accent',
  'sidebar-accent-foreground',
  'sidebar-border',
  'sidebar-ring',
];

const STATUS_TOKENS = [
  'destructive',
  'destructive-subtle',
  'warning',
  'warning-subtle',
  'success',
  'success-subtle',
];

const TOKENS = [...UI_TOKENS, ...STATUS_TOKENS];

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Returns the text between the `{` at `openIndex` and its matching `}`. */
function blockBody(css: string, openIndex: number): string {
  let depth = 0;
  for (let i = openIndex; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(openIndex + 1, i);
    }
  }
  throw new Error('Unbalanced braces in globals.css');
}

/** Finds the top-level rule whose selector matches `selector` and returns its custom properties. */
function declarations(css: string, selector: RegExp): Map<string, string> {
  const match = selector.exec(css);
  if (!match) throw new Error(`rule ${selector} not found`);
  const body = blockBody(css, match.index + match[0].length - 1);
  const result = new Map<string, string>();
  for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    result.set(name, value.trim());
  }
  return result;
}

interface Oklch {
  l: number;
  c: number;
  h: number;
}

function parseOklch(value: string): Oklch {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*[\d.]+%?\s*)?\)$/.exec(value);
  if (!match) throw new Error(`not a literal oklch() value: ${value}`);
  return { l: Number(match[1]), c: Number(match[2]), h: Number(match[3]) };
}

const css = stripComments(CSS);
const light = declarations(css, /^:root\s*\{/m);
const dark = declarations(css, /^\.dark\s*\{/m);

describe('design tokens in globals.css', () => {
  it.each(TOKENS)('--%s is defined in the light theme', (token) => {
    expect(light.get(token)).toBeTruthy();
  });

  it.each(TOKENS)('--%s is defined in the dark theme', (token) => {
    expect(dark.get(token)).toBeTruthy();
  });

  it('switches dark mode by a class on the root element, not by the media query', () => {
    expect(css).toContain('@custom-variant dark (&:where(.dark, .dark *));');
    expect(css).not.toMatch(/prefers-color-scheme/);
  });

  it('sets --radius to 0.625rem, within 0.625–0.75rem', () => {
    const radius = light.get('radius');
    expect(radius).toBe('0.625rem');
    const rem = Number.parseFloat(radius ?? '');
    expect(rem).toBeGreaterThanOrEqual(0.625);
    expect(rem).toBeLessThanOrEqual(0.75);
  });

  it.each(['light', 'dark'] as const)('every %s color token is a literal oklch() value', (theme) => {
    const tokens = theme === 'light' ? light : dark;
    for (const [name, value] of tokens) {
      if (name === 'radius') continue;
      expect(() => parseOklch(value), `--${name}`).not.toThrow();
    }
  });

  it.each(['light', 'dark'] as const)(
    'keeps %s surfaces low-chroma and matches sidebar colors to the main theme',
    (theme) => {
      const tokens = theme === 'light' ? light : dark;
      for (const name of ['background', 'card', 'popover', 'muted', 'sidebar']) {
        expect(parseOklch(tokens.get(name) ?? '').c).toBeLessThanOrEqual(0.05);
      }
      for (const name of ['accent', 'primary', 'ring', 'border']) {
        expect(tokens.get('sidebar-' + name)).toBe(tokens.get(name));
      }
    },
  );

  it('defines no chart tokens', () => {
    expect(css).not.toMatch(/--(?:color-)?chart-/);
  });

  it('uses a cobalt primary that brightens in dark mode', () => {
    const day = parseOklch(light.get('primary') ?? '');
    const night = parseOklch(dark.get('primary') ?? '');
    for (const color of [day, night]) {
      expect(color.h).toBeGreaterThanOrEqual(255);
      expect(color.h).toBeLessThanOrEqual(270);
      expect(color.c).toBeGreaterThan(0.1);
    }
    expect(night.l - day.l).toBeGreaterThan(0.25);
  });
});

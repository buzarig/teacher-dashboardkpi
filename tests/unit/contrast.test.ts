import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every text/background and control/background token pair of the design specification must
// meet its WCAG contrast minimum in the light and the dark theme. The ratios are recomputed
// from the OKLCH values in globals.css: OKLCH → OKLab → linear sRGB (clipped to the gamut)
// → sRGB → WCAG relative luminance.

const CSS = readFileSync(fileURLToPath(new URL('../../src/app/globals.css', import.meta.url)), 'utf8');

/** [foreground or boundary, background, minimum ratio] */
const PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ['foreground', 'background', 4.5],
  ['foreground', 'card', 4.5],
  ['foreground', 'popover', 4.5],
  ['foreground', 'muted', 4.5],
  ['accent-foreground', 'accent', 4.5],
  ['primary', 'accent', 4.5],
  ['sidebar-accent-foreground', 'sidebar-accent', 4.5],
  ['secondary-foreground', 'secondary', 4.5],
  ['foreground', 'sidebar', 4.5],
  ['foreground', 'sidebar-accent', 4.5],
  ['muted-foreground', 'background', 4.5],
  ['muted-foreground', 'card', 4.5],
  ['muted-foreground', 'popover', 4.5],
  ['muted-foreground', 'muted', 4.5],
  ['muted-foreground', 'accent', 4.5],
  ['muted-foreground', 'sidebar', 4.5],
  ['muted-foreground', 'sidebar-accent', 4.5],
  ['primary-foreground', 'primary', 4.5],
  ['background', 'foreground', 4.5],
  ['destructive', 'background', 4.5],
  ['destructive', 'card', 4.5],
  ['destructive', 'destructive-subtle', 4.5],
  ['destructive', 'popover', 4.5],
  ['warning', 'background', 4.5],
  ['warning', 'card', 4.5],
  ['warning', 'warning-subtle', 4.5],
  ['warning', 'sidebar', 4.5],
  ['warning', 'popover', 4.5],
  ['success', 'background', 4.5],
  ['success', 'card', 4.5],
  ['success', 'success-subtle', 4.5],
  ['success', 'popover', 4.5],
  ['input', 'background', 3],
  ['input', 'card', 3],
  ['input', 'popover', 3],
  ['input', 'muted', 3],
  ['input', 'sidebar', 3],
  ['ring', 'background', 3],
  ['ring', 'card', 3],
  ['ring', 'popover', 3],
  ['ring', 'sidebar', 3],
  ['ring', 'muted', 3],
  ['primary', 'background', 3],
  ['sidebar-primary', 'sidebar-accent', 3],
  ['sidebar-primary', 'sidebar', 3],
];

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

/** Relative luminance (WCAG 2.x) of an opaque `oklch(L C H)` value. */
function luminance(value: string): number {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(value);
  if (!match) throw new Error(`not an opaque oklch() value: ${value}`);
  const [l, c, h] = [Number(match[1]), Number(match[2]), Number(match[3])];

  // OKLCH → OKLab
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);

  // OKLab → linear sRGB
  const lms = [
    (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (l - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ];
  const linear = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ];

  // Gamut clip, encode to sRGB, then apply the WCAG relative luminance formula.
  const [r, g, bl] = linear.map((channel) => {
    const clipped = Math.min(1, Math.max(0, channel));
    const encoded = clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * clipped ** (1 / 2.4) - 0.055;
    return encoded <= 0.03928 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

const css = stripComments(CSS);
const themes = {
  light: declarations(css, /^:root\s*\{/m),
  dark: declarations(css, /^\.dark\s*\{/m),
};

describe('contrast helper', () => {
  it('computes 21:1 for white on black and 1:1 for equal colors', () => {
    expect(contrast('oklch(1 0 0)', 'oklch(0 0 0)')).toBeCloseTo(21, 2);
    expect(contrast('oklch(0.5 0 0)', 'oklch(0.5 0 0)')).toBeCloseTo(1, 5);
  });
});

describe.each(['light', 'dark'] as const)('token contrast in the %s theme', (theme) => {
  const tokens = themes[theme];

  it.each(PAIRS)('--%s on --%s is at least %s:1', (fg, bg, minimum) => {
    const foreground = tokens.get(fg);
    const background = tokens.get(bg);
    expect(foreground, `--${fg}`).toBeTruthy();
    expect(background, `--${bg}`).toBeTruthy();
    expect(contrast(foreground ?? '', background ?? '')).toBeGreaterThanOrEqual(minimum);
  });
});

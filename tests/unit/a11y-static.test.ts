import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A static scan of the components for the anti-patterns of the design guidelines (design 12.6, 12.7).

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(ROOT, 'src');

type SourceFile = { path: string; source: string };

function listTsxFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listTsxFiles(path));
    } else if (entry.name.endsWith('.tsx')) {
      files.push(path);
    }
  }
  return files;
}

const FILES: SourceFile[] = listTsxFiles(SRC).map((file) => ({
  path: relative(ROOT, file).split(sep).join('/'),
  source: readFileSync(file, 'utf8'),
}));

type Literal = { start: number; end: number; text: string };

/** The string and template literals of `source`, skipping comments. */
function stringLiterals(source: string): Literal[] {
  const literals: Literal[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      i = close === -1 ? source.length : close + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const start = i;
      i += 1;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') i += 1;
        // Plain string literals cannot span lines.
        if (source[i] === '\n' && ch !== '`') break;
        i += 1;
      }
      literals.push({ start, end: i, text: source.slice(start + 1, i) });
      i += 1;
      continue;
    }
    i += 1;
  }
  return literals;
}

/** The `[open, close]` positions of every `cn(…)` call, with string literals skipped. */
function cnCalls(source: string, literals: readonly Literal[]): [number, number][] {
  const insideLiteral = (pos: number) => literals.some((l) => pos >= l.start && pos <= l.end);
  const calls: [number, number][] = [];
  for (const match of source.matchAll(/\bcn\(/g)) {
    const open = match.index + match[0].length - 1;
    if (insideLiteral(open)) continue;
    let depth = 0;
    for (let pos = open; pos < source.length; pos++) {
      if (insideLiteral(pos)) continue;
      if (source[pos] === '(') depth += 1;
      if (source[pos] === ')') {
        depth -= 1;
        if (depth === 0) {
          calls.push([open, pos]);
          break;
        }
      }
    }
  }
  return calls;
}

const OUTLINE_NONE = /(^|[\s:])outline-none(?=\s|$)/;

/**
 * Class lists that remove the outline without a `focus-visible:` style. A class list is one
 * string literal, or all string literals of the `cn(…)` call it is part of.
 */
function outlineNoneWithoutFocusVisible(source: string): string[] {
  const literals = stringLiterals(source);
  const calls = cnCalls(source, literals);
  const offending: string[] = [];
  for (const literal of literals) {
    if (!OUTLINE_NONE.test(literal.text)) continue;
    const call = calls
      .filter(([open, close]) => literal.start > open && literal.end < close)
      .sort((a, b) => b[0] - a[0])[0];
    const classList = call
      ? literals
          .filter((l) => l.start > call[0] && l.end < call[1])
          .map((l) => l.text)
          .join(' ')
      : literal.text;
    if (!classList.includes('focus-visible:')) offending.push(literal.text);
  }
  return offending;
}

/**
 * Class lists that remove the outline with `outline-none` and draw the focus outline with
 * `focus-visible:outline-2` but do not set its style back: `outline-none` also sets the outline
 * style variable to `none`, so the focus outline would stay invisible.
 */
function outlineNoneHidingFocusOutline(source: string): string[] {
  const literals = stringLiterals(source);
  const calls = cnCalls(source, literals);
  const offending: string[] = [];
  for (const literal of literals) {
    if (!OUTLINE_NONE.test(literal.text)) continue;
    const call = calls
      .filter(([open, close]) => literal.start > open && literal.end < close)
      .sort((a, b) => b[0] - a[0])[0];
    const classes = (
      call
        ? literals
            .filter((l) => l.start > call[0] && l.end < call[1])
            .map((l) => l.text)
            .join(' ')
        : literal.text
    ).split(/\s+/);
    if (classes.includes('focus-visible:outline-2') && !classes.includes('focus-visible:outline-solid')) {
      offending.push(literal.text);
    }
  }
  return offending;
}

const HEX_COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;

// Tailwind palette colors, e.g. `bg-teal-700`, `hover:text-red-500/80`, `bg-black/50` or
// `text-white`.
const PALETTE_CLASS =
  /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border(?:-[trblxyse])?|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|accent|caret|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|black|white)(?:\/\d+)?(?![\w-])/g;

// Shadow classes, e.g. `shadow-lg` or `hover:shadow-md`, but not `transition-[color,box-shadow]`.
const SHADOW_CLASS = /(?<![\w-])(?:[\w-]+:)*shadow(?:-[\w/[\]]+)?(?![\w-])/g;

// Overlays are the only components that may cast a shadow (design 4.4).
const SHADOW_FILES = new Set(
  ['dialog', 'alert-dialog', 'sheet', 'popover', 'select', 'sonner'].map((name) => `src/components/ui/${name}.tsx`),
);

// Translucent focus rings and outlines; the focus indicator is a solid outline (design 4.3).
const TRANSLUCENT_FOCUS = /(?<![\w-])(?:[\w-]+:)*(?:ring-ring|outline-ring)\/50(?![\w-])/g;

// Classes that shorten text instead of wrapping it; full names are always shown complete (design 8).
const TRUNCATION_CLASS = /(?<![\w-])(?:[\w-]+:)*(?:truncate|line-clamp-[\w[\]]+|text-ellipsis|text-clip)(?![\w-])/g;

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}]/u;

const LABELLED_FIELD = /<(?:Input|Textarea|SelectTrigger)\b/;
const LABEL = /<Label\b|sr-only/;

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

describe('static accessibility scan helpers', () => {
  it('treats all literals of one cn() call as one class list', () => {
    const ok = "cn('outline-none border', 'focus-visible:ring-2', className)";
    const bad = "cn('outline-none border', className)";
    expect(outlineNoneWithoutFocusVisible(ok)).toEqual([]);
    expect(outlineNoneWithoutFocusVisible(bad)).toEqual(['outline-none border']);
    expect(outlineNoneWithoutFocusVisible('const a = "focus-visible:ring-2 focus-visible:outline-none";')).toEqual([]);
    expect(outlineNoneWithoutFocusVisible('// outline-none in a comment')).toEqual([]);
  });

  it('finds an outline-none class list whose focus outline keeps the none style', () => {
    const bad = "cn('outline-none', 'focus-visible:outline-2 focus-visible:outline-ring', className)";
    const ok = "cn('outline-none', 'focus-visible:outline-2 focus-visible:outline-solid', className)";
    expect(outlineNoneHidingFocusOutline(bad)).toEqual(['outline-none']);
    expect(outlineNoneHidingFocusOutline(ok)).toEqual([]);
    expect(outlineNoneHidingFocusOutline('const a = "focus-visible:outline-2 focus-visible:outline-ring";')).toEqual([]);
  });

  it('finds palette classes and hex colors but not semantic tokens', () => {
    expect('x bg-teal-700 hover:text-red-500/80 y'.match(PALETTE_CLASS)).toEqual([
      'bg-teal-700',
      'hover:text-red-500/80',
    ]);
    expect('bg-primary text-muted-foreground border-destructive/40'.match(PALETTE_CLASS)).toBeNull();
    expect('bg-black/50 text-white dark:bg-white fill-black'.match(PALETTE_CLASS)).toEqual([
      'bg-black/50',
      'text-white',
      'dark:bg-white',
      'fill-black',
    ]);
    expect('bg-blackboard text-white-space'.match(PALETTE_CLASS)).toBeNull();
    expect('bg-[#0F766E] color: #fff'.match(HEX_COLOR)).toEqual(['#0F766E', '#fff']);
    expect('href="#readme"'.match(HEX_COLOR)).toBeNull();
  });

  it('finds shadow classes but not shadow transitions', () => {
    expect('shadow shadow-lg hover:shadow-md shadow-[0_1px_2px] shadow-black/10'.match(SHADOW_CLASS)).toEqual([
      'shadow',
      'shadow-lg',
      'hover:shadow-md',
      'shadow-[0_1px_2px]',
      'shadow-black/10',
    ]);
    expect('transition-[color,box-shadow] drop-shadowless'.match(SHADOW_CLASS)).toBeNull();
  });

  it('finds translucent focus rings and outlines', () => {
    expect('focus-visible:ring-ring/50 outline-ring/50'.match(TRANSLUCENT_FOCUS)).toEqual([
      'focus-visible:ring-ring/50',
      'outline-ring/50',
    ]);
    expect('focus-visible:outline-ring focus:ring-ring ring-ring/500'.match(TRANSLUCENT_FOCUS)).toBeNull();
  });

  it('finds truncation classes but not wrapping classes', () => {
    expect('truncate sm:line-clamp-2 line-clamp-none text-ellipsis hover:text-clip'.match(TRUNCATION_CLASS)).toEqual([
      'truncate',
      'sm:line-clamp-2',
      'line-clamp-none',
      'text-ellipsis',
      'hover:text-clip',
    ]);
    expect('wrap-anywhere break-words text-pretty whitespace-normal'.match(TRUNCATION_CLASS)).toBeNull();
  });

  it('finds emoji', () => {
    expect(EMOJI.test('Готово ✅')).toBe(true);
    expect(EMOJI.test('Ґудзь Євгенія Їжакевич, Сімʼя · — «»')).toBe(false);
  });
});

describe('static accessibility scan of src/**/*.tsx', () => {
  it('finds component files to scan', () => {
    expect(FILES.length).toBeGreaterThan(0);
  });

  it('never removes the outline without a focus-visible style in the same class list', () => {
    const offending = FILES.flatMap(({ path, source }) =>
      outlineNoneWithoutFocusVisible(source).map((classes) => `${path}: ${classes}`),
    );
    expect(offending).toEqual([]);
  });

  it('keeps the focus outline visible where outline-none removes the default outline', () => {
    const offending = FILES.flatMap(({ path, source }) =>
      outlineNoneHidingFocusOutline(source).map((classes) => `${path}: ${classes}`),
    );
    expect(offending).toEqual([]);
  });

  it('uses no raw hex colors or Tailwind palette colors', () => {
    const offending = FILES.flatMap(({ path, source }) => [
      ...[...source.matchAll(HEX_COLOR)].map((m) => `${path}:${lineOf(source, m.index)}: ${m[0]}`),
      ...[...source.matchAll(PALETTE_CLASS)].map((m) => `${path}:${lineOf(source, m.index)}: ${m[0]}`),
    ]);
    expect(offending).toEqual([]);
  });

  it('casts shadows only from overlay components', () => {
    const offending = FILES.filter(({ path }) => !SHADOW_FILES.has(path)).flatMap(({ path, source }) =>
      [...source.matchAll(SHADOW_CLASS)].map((m) => `${path}:${lineOf(source, m.index)}: ${m[0]}`),
    );
    expect(offending).toEqual([]);
  });

  it('uses no translucent focus rings or outlines', () => {
    const offending = FILES.flatMap(({ path, source }) =>
      [...source.matchAll(TRANSLUCENT_FOCUS)].map((m) => `${path}:${lineOf(source, m.index)}: ${m[0]}`),
    );
    expect(offending).toEqual([]);
  });

  it('never truncates, clamps or clips text', () => {
    const offending = FILES.flatMap(({ path, source }) =>
      [...source.matchAll(TRUNCATION_CLASS)].map((m) => `${path}:${lineOf(source, m.index)}: ${m[0]}`),
    );
    expect(offending).toEqual([]);
  });

  it('contains no emoji', () => {
    const offending = FILES.flatMap(({ path, source }) =>
      source
        .split('\n')
        .flatMap((line, index) => (EMOJI.test(line) ? [`${path}:${index + 1}: ${line.trim()}`] : [])),
    );
    expect(offending).toEqual([]);
  });

  it('labels every Input, Textarea and SelectTrigger with a Label or a visually hidden label', () => {
    const offending = FILES.filter(({ source }) => LABELLED_FIELD.test(source) && !LABEL.test(source)).map(
      ({ path }) => path,
    );
    expect(offending).toEqual([]);
  });
});

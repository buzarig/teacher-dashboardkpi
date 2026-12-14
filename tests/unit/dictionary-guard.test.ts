import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every user-visible string lives in src/messages/uk.ts (Requirement 17.2).
// The two domain files hold matching data that is never rendered.

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(ROOT, 'src');

const EXEMPT = new Set(['src/messages/uk.ts', 'src/lib/domain/normalize.ts', 'src/lib/domain/detect.ts']);

const CYRILLIC = /[Ѐ-ӿ]/;

function listSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listSourceFiles(path));
    } else if (/\.tsx?$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

/**
 * Removes `//` and `/* *\/` comments while keeping string and template literals
 * intact. Newlines are preserved so line numbers stay correct.
 */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;

  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      // Plain string literals cannot span lines; resetting limits the damage of a misread quote.
      if (ch === quote || (ch === '\n' && quote !== '`')) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') {
          out += '\n';
        }
        i += 1;
      }
      i += 2;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
    }
    out += ch;
    i += 1;
  }

  return out;
}

describe('dictionary guard', () => {
  it('strips comments but keeps string literals', () => {
    const stripped = stripComments(
      ["const a = 'Текст'; // коментар", '/* блок', 'коментаря */ const b = `https://x`; // ще'].join('\n'),
    );
    expect(stripped).toContain('Текст');
    expect(stripped).toContain('`https://x`');
    expect(stripped).not.toContain('коментар');
    expect(stripped).not.toContain('блок');
    expect(stripped).not.toContain('ще');
    expect(stripped.split('\n')).toHaveLength(3);
  });

  it('finds no Cyrillic outside the dictionary and the exempt domain files', () => {
    const offending: string[] = [];

    for (const file of listSourceFiles(SRC)) {
      const path = relative(ROOT, file).split(sep).join('/');
      if (EXEMPT.has(path)) {
        continue;
      }
      const lines = stripComments(readFileSync(file, 'utf8')).split('\n');
      lines.forEach((line, index) => {
        if (CYRILLIC.test(line)) {
          offending.push(`${path}:${index + 1}: ${line.trim()}`);
        }
      });
    }

    expect(offending, `Move these strings to src/messages/uk.ts:\n${offending.join('\n')}`).toEqual([]);
  });
});

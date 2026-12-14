import type { AnswerValue } from '@/lib/db/schema';

// Comparison and display keys shared by the server, the client and tests.
// The Cyrillic characters below are matching data, never rendered.

/** Whitespace incl. NBSP and other Unicode spaces. */
const WS = /[\s  -   　]+/g;
/** Zero-width characters, removed entirely. */
const ZERO_WIDTH = /[​-‍⁠﻿]/g;
/** Apostrophe variants: ' ’ ʼ ‘ ` → canonical U+0027. */
const APOSTROPHES = /['’ʼ‘`]/g;
/** Hyphen and dash characters, incl. U+2011, U+2012, U+2015 and U+2212. */
const DASHES = /[-‐‑‒–—―−]/g;

/** Latin → Cyrillic look-alikes, applied after lower-casing (Group keys only). */
const LATIN_TO_CYRILLIC: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  i: 'і',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
};

export function collapseWhitespace(s: string): string {
  return s.normalize('NFC').replace(ZERO_WIDTH, '').replace(WS, ' ').trim();
}

/** Display form of a typed name or Group name. */
export function displayText(s: string): string {
  return collapseWhitespace(s);
}

/** Full-name comparison key; no look-alike mapping. */
export function normalizeName(s: string): string {
  return collapseWhitespace(s).replace(APOSTROPHES, "'").toLocaleLowerCase('uk').replace(/ё/g, 'е');
}

/** Group comparison key. */
export function normalizeGroup(s: string): string {
  return s
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .toLocaleLowerCase('uk')
    .replace(/\s+/gu, '')
    .replace(DASHES, '')
    .replace(/[a-z]/g, (ch) => LATIN_TO_CYRILLIC[ch] ?? ch);
}

/** Question-title key used only by Identity Field auto-detection. */
export function normalizeTitle(s: string): string {
  return collapseWhitespace(s)
    .replace(APOSTROPHES, "'")
    .toLocaleLowerCase('uk')
    .replace(/ё/g, 'е')
    .replace(/(?<=\p{L})\.(?=\p{L})/gu, '')
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

/** Text of an Answer for identity purposes: arrays joined by a space. */
export function answerText(a: AnswerValue): string {
  return Array.isArray(a) ? a.join(' ') : a;
}

/** Text of an Answer for display and export: arrays joined by "; ". */
export function answerDisplay(a: AnswerValue): string {
  return Array.isArray(a) ? a.join('; ') : a;
}

/**
 * Make titles unique in order: the first occurrence is unchanged, later ones get
 * " (2)", " (3)", …. A candidate that already exists literally is skipped.
 */
export function dedupeTitles(titles: readonly string[]): string[] {
  const taken = new Set<string>(titles);
  const seen = new Set<string>();
  const nextSuffix = new Map<string, number>();
  const result: string[] = [];
  for (const title of titles) {
    if (!seen.has(title)) {
      seen.add(title);
      result.push(title);
      continue;
    }
    let n = nextSuffix.get(title) ?? 2;
    let candidate = `${title} (${n})`;
    while (taken.has(candidate)) {
      n += 1;
      candidate = `${title} (${n})`;
    }
    taken.add(candidate);
    nextSuffix.set(title, n + 1);
    result.push(candidate);
  }
  return result;
}

/** Shared collator for Ukrainian sorting in application code. */
export const ukCollator = new Intl.Collator('uk', { sensitivity: 'base', numeric: true });

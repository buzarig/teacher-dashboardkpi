import type { Answer, AnswerValue } from '@/lib/db/schema';

const WS = /\s+/gu;
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/gu;
const APOSTROPHES = /['’ʼ‘`]/g;
const DASHES = /[-‐‑‒–—―−]/g;

// Латиницю замінюємо лише в назвах груп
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

export function displayText(s: string): string {
  return collapseWhitespace(s);
}

export function normalizeName(s: string): string {
  return collapseWhitespace(s).replace(APOSTROPHES, "'").toLocaleLowerCase('uk').replace(/ё/g, 'е');
}

export function normalizeGroup(s: string): string {
  return s
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .toLocaleLowerCase('uk')
    .replace(/\s+/gu, '')
    .replace(DASHES, '')
    .replace(/[a-z]/g, (ch) => LATIN_TO_CYRILLIC[ch] ?? ch);
}

export function normalizeTitle(s: string): string {
  return normalizeName(s)
    .replace(/(?<=\p{L})\.(?=\p{L})/gu, '')
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

export function answerText(a: AnswerValue): string {
  return Array.isArray(a) ? a.join(' ') : a;
}

export function answerDisplay(a: AnswerValue): string {
  return Array.isArray(a) ? a.join('; ') : a;
}

export function dedupeTitles(titles: readonly string[]): string[] {
  // Не займаємо назви, які вже є у формі
  const taken = new Set(titles);
  const nextNumber = new Map<string, number>();

  return titles.map((title) => {
    let number = nextNumber.get(title) ?? 1;
    if (number === 1) {
      nextNumber.set(title, 2);
      return title;
    }

    while (taken.has(`${title} (${number})`)) number++;
    const uniqueTitle = `${title} (${number})`;
    nextNumber.set(title, number + 1);
    taken.add(uniqueTitle);
    return uniqueTitle;
  });
}

export const ukCollator = new Intl.Collator('uk', { sensitivity: 'base', numeric: true });

export function titlesInFirstAppearanceOrder(
  subs: readonly { submittedAt: Date; answers: readonly Answer[] }[],
): string[] {
  const ordered = [...subs].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  const titles = new Set<string>();
  for (const sub of ordered) {
    for (const answer of sub.answers) titles.add(answer.q);
  }
  return [...titles];
}

export function identityFieldOptions(
  currentQuestions: readonly string[],
  storedTitlesInOrder: readonly string[],
): string[] {
  return [...new Set([...currentQuestions, ...storedTitlesInOrder])];
}

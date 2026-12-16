import { collapseWhitespace } from '@/lib/domain/normalize';
import { uk } from '@/messages/uk';

const MAX_LENGTH = 31;
const FORBIDDEN = /[[\]:*?/\\]/g;
const EDGE_APOSTROPHES = /^['\s]+|['\s]+$/gu;

export function sanitizeSheetName(raw: string): string {
  const name = collapseWhitespace(raw.replace(FORBIDDEN, '-')).replace(EDGE_APOSTROPHES, '');
  return name === '' ? uk.export.sheetFallback : name;
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function isUsed(name: string, used: Set<string>): boolean {
  const key = name.toLocaleLowerCase('uk');
  for (const u of used) {
    if (u.toLocaleLowerCase('uk') === key) return true;
  }
  return false;
}

export function makeSheetName(parts: { group: string; formTitle?: string }, used: Set<string>): string {
  const base = sanitizeSheetName(parts.formTitle ? `${parts.group} · ${parts.formTitle}` : parts.group);
  let name = truncate(base, MAX_LENGTH);
  for (let n = 2; isUsed(name, used); n++) {
    const suffix = ` (${n})`;
    name = `${truncate(base, MAX_LENGTH - suffix.length)}${suffix}`;
  }
  used.add(name);
  return name;
}

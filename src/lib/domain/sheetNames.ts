import { collapseWhitespace } from '@/lib/domain/normalize';
import { uk } from '@/messages/uk';

/** Excel's sheet-name length limit. */
const MAX_LENGTH = 31;
/** Characters Excel does not allow in a sheet name. */
const FORBIDDEN = /[[\]:*?/\\]/g;
const EDGE_APOSTROPHES = /^'+|'+$/g;

/** Pure. Makes `raw` a valid Excel sheet name, apart from its length. */
export function sanitizeSheetName(raw: string): string {
  const name = collapseWhitespace(raw.replace(FORBIDDEN, '-')).replace(EDGE_APOSTROPHES, '').trim();
  return name === '' ? uk.export.sheetFallback : name;
}

/** Cuts `s` to at most `max` UTF-16 units, ending with `…` when cut, without splitting a surrogate pair. */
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

/**
 * Pure apart from adding the result to `used`. A sheet name within Excel's limits that
 * is unique in the workbook (compared case-insensitively, as Excel does).
 */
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

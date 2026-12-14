import { normalizeTitle } from '@/lib/domain/normalize';

// Identity Field auto-detection from question titles.
// The Cyrillic keywords below are matching data, never rendered.

export type IdentityConfig = {
  nameMode: 'single' | 'split';
  fullNameQuestion: string | null;
  surnameQuestion: string | null;
  firstNameQuestion: string | null;
  /** Split mode only; shown in the full name, never compared. Absent = unset, so older configs stay valid. */
  patronymicQuestion?: string | null;
  groupQuestion: string | null;
};

/** What the database returns and the settings schema outputs: every field present. */
export type StoredIdentityConfig = Required<IdentityConfig>;

export type DetectionResult = {
  name:
    | { mode: 'single'; question: string; partial: boolean }
    | { mode: 'split'; surname: string; firstName: string; patronymic: string | null }
    | null;
  group: string | null;
};

type Keywords = { tokens: readonly string[]; phrases: readonly string[] };

/** Keywords in normalized form (see normalizeTitle): lower case, apostrophes unified, punctuation removed. */
const FULL_NAME: Keywords = {
  tokens: ['піб', 'пиб', 'фіо', 'фио'],
  phrases: [
    "ім'я та прізвище",
    "прізвище та ім'я",
    "ім'я і прізвище",
    "прізвище і ім'я",
    // Also covers "прізвище, ім'я": the comma is removed by normalization.
    "прізвище ім'я",
    "ім'я прізвище",
    "повне ім'я",
    'имя и фамилия',
    'фамилия и имя',
    'фамилия имя',
    'имя фамилия',
    'полное имя',
    'full name',
  ],
};

const SURNAME: Keywords = {
  tokens: ['прізвище', 'призвище', 'фамілія', 'фамилия', 'surname'],
  phrases: ['last name'],
};

/** "name" alone is deliberately not a first-name keyword. */
const FIRST_NAME: Keywords = {
  tokens: ["ім'я", 'імя', 'имя'],
  phrases: ['first name'],
};

/** A title containing one of these is never a first-name match ("по-батькові" normalizes to "по батькові"). */
const PATRONYMIC: Keywords = {
  tokens: ['отчество', 'patronymic'],
  phrases: ['по батькові'],
};

const GROUP_TOKEN_PREFIX = 'груп';
const GROUP_TOKEN = 'group';

const TOKEN = /[\p{L}\p{N}']+/gu;

type Flags = {
  title: string;
  isFull: boolean;
  isSurname: boolean;
  isFirst: boolean;
  isPatronymic: boolean;
  isGroup: boolean;
};

function matches(normalized: string, tokens: readonly string[], keywords: Keywords): boolean {
  return (
    keywords.tokens.some((keyword) => tokens.includes(keyword)) ||
    keywords.phrases.some((phrase) => normalized.includes(phrase))
  );
}

function flagTitle(title: string): Flags {
  const normalized = normalizeTitle(title);
  const tokens = normalized.match(TOKEN) ?? [];
  const hasPatronymicKeyword = matches(normalized, tokens, PATRONYMIC);
  const isFull = matches(normalized, tokens, FULL_NAME);
  const isSurname = matches(normalized, tokens, SURNAME);
  return {
    title,
    isFull,
    isSurname,
    isFirst: !hasPatronymicKeyword && matches(normalized, tokens, FIRST_NAME),
    isPatronymic: hasPatronymicKeyword && !isFull && !isSurname,
    isGroup: tokens.some((token) => token.startsWith(GROUP_TOKEN_PREFIX) || token === GROUP_TOKEN),
  };
}

function detectName(flags: readonly Flags[]): DetectionResult['name'] {
  const single = flags.find((f) => f.isFull || (f.isSurname && f.isFirst));
  if (single) return { mode: 'single', question: single.title, partial: false };

  const surname = flags.find((f) => f.isSurname);
  const firstName = flags.find((f) => f.isFirst && f.title !== surname?.title);
  if (surname && firstName) {
    const patronymic = flags.find((f) => f.isPatronymic && f.title !== surname.title && f.title !== firstName.title);
    return {
      mode: 'split',
      surname: surname.title,
      firstName: firstName.title,
      patronymic: patronymic?.title ?? null,
    };
  }

  const only = surname ?? firstName;
  if (only) return { mode: 'single', question: only.title, partial: true };

  return null;
}

function nameQuestions(name: DetectionResult['name']): string[] {
  if (name === null) return [];
  if (name.mode === 'single') return [name.question];
  return name.patronymic === null ? [name.surname, name.firstName] : [name.surname, name.firstName, name.patronymic];
}

/** A title with a patronymic keyword that is neither a full-name nor a surname match. */
export function isPatronymicMatch(title: string): boolean {
  return flagTitle(title).isPatronymic;
}

/**
 * Guesses the full-name and Group questions from question titles in Form order.
 * In split mode the patronymic question is guessed too; single mode never gets one.
 * Titles in `exclude` are dropped before any role is considered, so they are never
 * used for the name or the Group. A title used by the name, or matching the
 * patronymic, is never used for the Group.
 */
export function detectIdentityFields(
  questionTitles: readonly string[],
  exclude: ReadonlySet<string> = new Set<string>(),
): DetectionResult {
  const flags = questionTitles.filter((title) => !exclude.has(title)).map(flagTitle);

  const name = detectName(flags);
  const used = nameQuestions(name);
  const group = flags.find((f) => f.isGroup && !f.isPatronymic && !used.includes(f.title));

  return { name, group: group?.title ?? null };
}

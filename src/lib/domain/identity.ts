import { z } from 'zod';
import type { Answer } from '@/lib/db/schema';
import { isPatronymicMatch, type IdentityConfig, type StoredIdentityConfig } from '@/lib/domain/detect';
import { answerText, displayText, normalizeGroup, normalizeName } from '@/lib/domain/normalize';
import type { Messages } from '@/messages/uk';

export type IdentityRead =
  | {
      ok: true;
      /** Identity key: normalizeName(baseNameDisplay). Never includes a split-mode patronymic. */
      nameKey: string;
      /** Single: the typed full name. Split: "surname first-name" as typed (trimmed, collapsed). */
      baseNameDisplay: string;
      /** The Submission's full name: base + " " + patronymic when present, else base. */
      fullNameDisplay: string;
      /** Split mode with a set patronymic question and a non-empty Answer; otherwise null. */
      patronymicDisplay: string | null;
      groupDisplay: string;
      groupKey: string;
    }
  | { ok: false; reason: 'identity_fields_unset' | 'identity_answer_empty' };

/** Text of the Answer to `question`; a question missing from the Submission counts as an empty Answer. */
function answerFor(answers: readonly Answer[], question: string): string {
  const answer = answers.find((a) => a.q === question);
  return answer === undefined ? '' : answerText(answer.a);
}

/**
 * Pure. Builds the full name and the comparison keys of one Submission; never touches the DB.
 * A patronymic setting is ignored in single mode. In split mode an empty or missing patronymic
 * Answer only leaves the patronymic out of the full name; it never makes the Submission Unmatched.
 */
export function readIdentity(answers: readonly Answer[], cfg: IdentityConfig): IdentityRead {
  const { nameMode, fullNameQuestion, surnameQuestion, firstNameQuestion, groupQuestion } = cfg;
  const patronymicQuestion = cfg.patronymicQuestion ?? null;
  const unset: IdentityRead = { ok: false, reason: 'identity_fields_unset' };
  if (groupQuestion === null) return unset;

  let baseNameDisplay: string;
  let patronymicDisplay: string | null = null;
  if (nameMode === 'single') {
    if (fullNameQuestion === null) return unset;
    baseNameDisplay = displayText(answerFor(answers, fullNameQuestion));
  } else {
    if (surnameQuestion === null || firstNameQuestion === null) return unset;
    const surname = answerFor(answers, surnameQuestion);
    const first = answerFor(answers, firstNameQuestion);
    if (normalizeName(surname) === '' || normalizeName(first) === '') {
      return { ok: false, reason: 'identity_answer_empty' };
    }
    baseNameDisplay = displayText(surname) + ' ' + displayText(first);
    if (patronymicQuestion !== null) {
      const patronymic = displayText(answerFor(answers, patronymicQuestion));
      patronymicDisplay = normalizeName(patronymic) === '' ? null : patronymic;
    }
  }

  const fullNameDisplay = patronymicDisplay !== null ? baseNameDisplay + ' ' + patronymicDisplay : baseNameDisplay;
  const nameKey = normalizeName(baseNameDisplay);
  if (nameKey === '') return { ok: false, reason: 'identity_answer_empty' };

  const groupAnswer = answerFor(answers, groupQuestion);
  const groupKey = normalizeGroup(groupAnswer);
  if (groupKey === '') return { ok: false, reason: 'identity_answer_empty' };

  return {
    ok: true,
    nameKey,
    baseNameDisplay,
    fullNameDisplay,
    patronymicDisplay,
    groupDisplay: displayText(groupAnswer),
    groupKey,
  };
}

/** Issue messages of IdentityConfigZ are keys into the dictionary (`uk.identity.errors`). */
export type IdentityConfigErrorKey = `identity.errors.${keyof Messages['identity']['errors']}`;

const SPLIT_INCOMPLETE: IdentityConfigErrorKey = 'identity.errors.splitIncomplete';
const PATRONYMIC_WITHOUT_NAME: IdentityConfigErrorKey = 'identity.errors.patronymicWithoutName';
const DUPLICATE_ROLE: IdentityConfigErrorKey = 'identity.errors.duplicateRole';

/**
 * Question fields that belong to the chosen name mode; the others are nulled on output.
 * The patronymic belongs to split mode only, and a missing one becomes null.
 */
function forMode(cfg: IdentityConfig): StoredIdentityConfig {
  const stored: StoredIdentityConfig = { ...cfg, patronymicQuestion: cfg.patronymicQuestion ?? null };
  return stored.nameMode === 'single'
    ? { ...stored, surnameQuestion: null, firstNameQuestion: null, patronymicQuestion: null }
    : { ...stored, fullNameQuestion: null };
}

/** Teacher-chosen Identity Fields, validated the same way on the client and the server. */
export const IdentityConfigZ = z
  .object({
    nameMode: z.enum(['single', 'split']),
    fullNameQuestion: z.string().nullable(),
    surnameQuestion: z.string().nullable(),
    firstNameQuestion: z.string().nullable(),
    // Absent means unset, so callers that do not know the patronymic keep working.
    patronymicQuestion: z.string().nullable().default(null),
    groupQuestion: z.string().nullable(),
  })
  .superRefine((value, ctx) => {
    const cfg = forMode(value);

    if (cfg.nameMode === 'split' && (cfg.surnameQuestion === null) !== (cfg.firstNameQuestion === null)) {
      ctx.addIssue({ code: 'custom', message: SPLIT_INCOMPLETE });
    }

    if (
      cfg.nameMode === 'split' &&
      cfg.patronymicQuestion !== null &&
      (cfg.surnameQuestion === null || cfg.firstNameQuestion === null)
    ) {
      ctx.addIssue({ code: 'custom', message: PATRONYMIC_WITHOUT_NAME });
    }

    const chosen = [
      cfg.fullNameQuestion,
      cfg.surnameQuestion,
      cfg.firstNameQuestion,
      cfg.patronymicQuestion,
      cfg.groupQuestion,
    ].filter((q): q is string => q !== null);
    if (new Set(chosen).size !== chosen.length) {
      ctx.addIssue({ code: 'custom', message: DUPLICATE_ROLE });
    }
  })
  .transform((value): StoredIdentityConfig => forMode(value));

export type FormWarning = 'nameMissing' | 'groupMissing' | 'namePartial' | 'questionGone';

/** Warnings of a Form, derived from its stored Identity Fields (dictionary keys under `forms.warnings`). */
export function deriveFormWarnings({
  config,
  currentQuestions,
  nameDetectedPartial,
}: {
  config: IdentityConfig;
  currentQuestions: readonly string[];
  nameDetectedPartial: boolean;
}): FormWarning[] {
  const cfg = forMode(config);
  const nameQuestions =
    cfg.nameMode === 'single' ? [cfg.fullNameQuestion] : [cfg.surnameQuestion, cfg.firstNameQuestion];
  // The optional patronymic (split mode only) counts for questionGone but never for nameMissing.
  const configured = [...nameQuestions, cfg.patronymicQuestion, cfg.groupQuestion].filter(
    (q): q is string => q !== null,
  );

  const warnings: FormWarning[] = [];
  if (nameQuestions.some((q) => q === null)) warnings.push('nameMissing');
  if (cfg.groupQuestion === null) warnings.push('groupMissing');
  if (nameDetectedPartial) warnings.push('namePartial');
  if (configured.some((q) => !currentQuestions.includes(q))) warnings.push('questionGone');
  return warnings;
}

/**
 * First current question (Form order) that is a patronymic match and holds no Identity Field role,
 * when the Form is split with surname and first name set and no patronymic; otherwise null.
 */
export function findUnusedPatronymicQuestion(
  cfg: StoredIdentityConfig,
  currentQuestions: readonly string[],
): string | null {
  if (
    cfg.nameMode !== 'split' ||
    cfg.surnameQuestion === null ||
    cfg.firstNameQuestion === null ||
    cfg.patronymicQuestion !== null
  ) {
    return null;
  }
  const roles = [cfg.fullNameQuestion, cfg.surnameQuestion, cfg.firstNameQuestion, cfg.groupQuestion];
  return currentQuestions.find((q) => isPatronymicMatch(q) && !roles.includes(q)) ?? null;
}

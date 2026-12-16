import { z } from 'zod';
import type { Answer } from '@/lib/db/schema';
import { isPatronymicMatch, type IdentityConfig, type StoredIdentityConfig } from '@/lib/domain/detect';
import { answerText, displayText, normalizeGroup, normalizeName } from '@/lib/domain/normalize';
import type { Messages } from '@/messages/uk';

export type IdentityRead =
  | {
      ok: true;
      nameKey: string;
      baseNameDisplay: string;
      fullNameDisplay: string;
      patronymicDisplay: string | null;
      groupDisplay: string;
      groupKey: string;
    }
  | { ok: false; reason: 'identity_fields_unset' | 'identity_answer_empty' };

function answerFor(answers: readonly Answer[], question: string): string {
  const answer = answers.find((item) => item.q === question);
  return answer ? displayText(answerText(answer.a)) : '';
}

export function readIdentity(answers: readonly Answer[], config: IdentityConfig): IdentityRead {
  const unset: IdentityRead = { ok: false, reason: 'identity_fields_unset' };
  const empty: IdentityRead = { ok: false, reason: 'identity_answer_empty' };
  if (config.groupQuestion === null) return unset;

  let baseNameDisplay: string;
  let patronymicDisplay: string | null = null;

  if (config.nameMode === 'single') {
    if (config.fullNameQuestion === null) return unset;
    baseNameDisplay = answerFor(answers, config.fullNameQuestion);
  } else {
    const { surnameQuestion, firstNameQuestion, patronymicQuestion } = config;
    if (surnameQuestion === null || firstNameQuestion === null) return unset;
    const surname = answerFor(answers, surnameQuestion);
    const firstName = answerFor(answers, firstNameQuestion);
    if (!surname || !firstName) return empty;
    baseNameDisplay = `${surname} ${firstName}`;
    if (patronymicQuestion != null) {
      patronymicDisplay = answerFor(answers, patronymicQuestion) || null;
    }
  }

  // По батькові не впливає на пошук студента
  const nameKey = normalizeName(baseNameDisplay);
  const groupDisplay = answerFor(answers, config.groupQuestion);
  const groupKey = normalizeGroup(groupDisplay);
  if (!nameKey || !groupKey) return empty;

  return {
    ok: true,
    nameKey,
    baseNameDisplay,
    fullNameDisplay: patronymicDisplay ? `${baseNameDisplay} ${patronymicDisplay}` : baseNameDisplay,
    patronymicDisplay,
    groupDisplay,
    groupKey,
  };
}

export type IdentityConfigErrorKey = `identity.errors.${keyof Messages['identity']['errors']}`;

const SPLIT_INCOMPLETE: IdentityConfigErrorKey = 'identity.errors.splitIncomplete';
const PATRONYMIC_WITHOUT_NAME: IdentityConfigErrorKey = 'identity.errors.patronymicWithoutName';
const DUPLICATE_ROLE: IdentityConfigErrorKey = 'identity.errors.duplicateRole';

function forMode(cfg: IdentityConfig): StoredIdentityConfig {
  const stored: StoredIdentityConfig = { ...cfg, patronymicQuestion: cfg.patronymicQuestion ?? null };
  return stored.nameMode === 'single'
    ? { ...stored, surnameQuestion: null, firstNameQuestion: null, patronymicQuestion: null }
    : { ...stored, fullNameQuestion: null };
}

export const IdentityConfigZ = z
  .object({
    nameMode: z.enum(['single', 'split']),
    fullNameQuestion: z.string().nullable(),
    surnameQuestion: z.string().nullable(),
    firstNameQuestion: z.string().nullable(),
    patronymicQuestion: z.string().nullable().default(null),
    groupQuestion: z.string().nullable(),
  })
  .transform(forMode)
  .superRefine((cfg, ctx) => {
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
  });

export type FormWarning = 'nameMissing' | 'groupMissing' | 'namePartial' | 'questionGone';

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

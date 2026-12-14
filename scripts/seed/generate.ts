// Deterministic generation of the seed Submissions. Pure: the same data always gives the same output.
import type { Answer } from '@/lib/db/schema';
import { Q, type SeedData } from './data';

export const SEED = 20261201;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Small deterministic PRNG; returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SeedSubmission = { responseId: string; submittedAt: Date; answers: Answer[] };

type Draft = {
  fullName: string | null;
  group: string | null;
  week: number;
  /** Number used in the repository link. */
  author: number;
  submittedAt: number;
};

/**
 * Builds the seed Submissions in submission order: one per base identity (two or three for the
 * repeat Students), the typo variants and the Unmatched ones. Some Group Answers use a typed
 * variant of the Group name, never the first Answer of a Group, so each Group keeps its
 * canonical display name. `responseId = 'seed:' + n`.
 */
export function generateSeedSubmissions(data: SeedData): SeedSubmission[] {
  const rand = mulberry32(SEED);
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  const start = Date.parse(data.start);

  /** A daytime moment, Monday to Friday, of the given week. */
  const timeInWeek = (week: number) =>
    start + (week - 1) * 7 * DAY_MS + int(0, 4) * DAY_MS + int(0, 12 * 60 - 1) * 60_000 + int(0, 59_999);

  /** `count` different weeks, in ascending order. */
  const distinctWeeks = (count: number) => {
    const weeks = new Set<number>();
    while (weeks.size < count) weeks.add(int(1, data.weeks));
    return [...weeks].sort((a, b) => a - b);
  };

  const drafts: Draft[] = [];
  const add = (fullName: string | null, group: string | null, week: number, author: number) =>
    drafts.push({ fullName, group, week, author, submittedAt: timeInWeek(week) });

  const repeat = new Set(data.repeatStudents);
  data.students.forEach((student, index) => {
    const count = repeat.has(index) ? int(2, 3) : 1;
    for (const week of distinctWeeks(count)) add(student.fullName, student.group, week, index + 1);
  });

  for (const pair of data.typoPairs) {
    const index = data.students.findIndex(
      (s) => s.fullName === pair.base.fullName && s.group === pair.base.group,
    );
    add(pair.variant, pair.base.group, int(1, data.weeks), index + 1);
  }

  data.unmatched.forEach((u, i) => add(u.fullName, u.group, int(1, data.weeks), data.students.length + i + 1));

  // Stable sort: equal timestamps keep their draft order.
  drafts.sort((a, b) => a.submittedAt - b.submittedAt);

  // Every fourth Answer of a Group after the first three uses one of its typed variants in turn.
  const seenPerGroup = new Map<string, number>();
  const typedGroup = (group: string) => {
    const k = seenPerGroup.get(group) ?? 0;
    seenPerGroup.set(group, k + 1);
    const variants = data.groupVariants[group] ?? [];
    if (variants.length === 0 || k % 4 !== 3) return group;
    return variants[Math.floor(k / 4) % variants.length];
  };

  return drafts.map((draft, i) => {
    const late = draft.week >= data.lateFromWeek;
    const questions = late ? data.questionsLate : data.questionsEarly;
    const group = draft.group === null ? null : typedGroup(draft.group);

    const answers: Answer[] = [];
    for (const q of questions) {
      switch (q) {
        case Q.fullName:
          // An unanswered question is not part of the Submission.
          if (draft.fullName !== null) answers.push({ q, a: draft.fullName });
          break;
        case Q.group:
          if (group !== null) answers.push({ q, a: group });
          break;
        case Q.labNumber:
          answers.push({ q, a: String(draft.week) });
          break;
        case Q.repository:
          answers.push({
            q,
            a: `https://github.com/demo-student-${String(draft.author).padStart(2, '0')}/lab-${draft.week}`,
          });
          break;
        case Q.wentWell:
          answers.push({ q, a: pick(data.wentWell) });
          break;
        case Q.difficult:
          answers.push({ q, a: pick(data.difficult) });
          break;
        case Q.tools: {
          const chosen = new Set<string>();
          const count = int(1, 3);
          while (chosen.size < count) chosen.add(pick(data.tools));
          answers.push({ q, a: data.tools.filter((t) => chosen.has(t)) });
          break;
        }
      }
    }

    return { responseId: `seed:${i + 1}`, submittedAt: new Date(draft.submittedAt), answers };
  });
}

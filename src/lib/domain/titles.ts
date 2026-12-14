import type { Answer } from '@/lib/db/schema';

/**
 * All question titles of a Form's stored Submissions, in order of first appearance
 * (Submissions ordered by submittedAt, then Answers by array index).
 */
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

/**
 * Identity Field options: the current questions in Form order, then any other title
 * from stored Submissions in first-appearance order, without duplicates.
 */
export function identityFieldOptions(
  currentQuestions: readonly string[],
  storedTitlesInOrder: readonly string[],
): string[] {
  return [...new Set([...currentQuestions, ...storedTitlesInOrder])];
}

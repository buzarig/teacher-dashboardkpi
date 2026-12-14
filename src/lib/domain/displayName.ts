import type { Answer } from '@/lib/db/schema';
import type { StoredIdentityConfig } from '@/lib/domain/detect';
import { readIdentity } from '@/lib/domain/identity';

/** The Student whose displayed full name is picked: its Group, identity key and base full name. */
export type DisplayNameStudent = { groupId: string; nameKey: string; baseFullName: string };

/** One Submission of the Student, with the current Identity Fields of its Form. */
export type DisplayNameCandidate = {
  id: string;
  submittedAt: Date;
  receivedAt: Date;
  answers: readonly Answer[];
  /** The Form's current Identity Fields. */
  cfg: StoredIdentityConfig;
};

/** Most recent first: submittedAt desc, then receivedAt desc, then id desc. */
function mostRecentFirst(a: DisplayNameCandidate, b: DisplayNameCandidate): number {
  const bySubmitted = b.submittedAt.getTime() - a.submittedAt.getTime();
  if (bySubmitted !== 0) return bySubmitted;
  const byReceived = b.receivedAt.getTime() - a.receivedAt.getTime();
  if (byReceived !== 0) return byReceived;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * Pure. The displayed full name of a Student: the "surname first-name patronymic" (as typed) of
 * the most recent qualifying candidate with a non-empty patronymic, otherwise the base full name.
 * A candidate qualifies when its Form is split with a set patronymic question, its identity is
 * readable, its identity key equals the Student's, and its Group key resolves to the Student's
 * Group. So Submissions that reach the Student through a Student Alias, a Merge or a manual
 * assignment under another name never supply the name, and single-mode Submissions never do.
 * Surname, first name and patronymic all come from the same Submission.
 */
export function pickDisplayName(
  student: DisplayNameStudent,
  candidates: readonly DisplayNameCandidate[],
  groupIdOf: (groupKey: string) => string | null,
): string {
  for (const candidate of [...candidates].sort(mostRecentFirst)) {
    const { cfg } = candidate;
    if (cfg.nameMode !== 'split' || cfg.patronymicQuestion === null) continue;
    const read = readIdentity(candidate.answers, cfg);
    if (!read.ok || read.patronymicDisplay === null) continue;
    if (read.nameKey !== student.nameKey || groupIdOf(read.groupKey) !== student.groupId) continue;
    return read.fullNameDisplay;
  }
  return student.baseFullName;
}

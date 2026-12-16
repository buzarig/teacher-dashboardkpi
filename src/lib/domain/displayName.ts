import type { Answer } from '@/lib/db/schema';
import type { StoredIdentityConfig } from '@/lib/domain/detect';
import { readIdentity } from '@/lib/domain/identity';

export type DisplayNameStudent = { groupId: string; nameKey: string; baseFullName: string };

export type DisplayNameCandidate = {
  id: string;
  submittedAt: Date;
  receivedAt: Date;
  answers: readonly Answer[];
  cfg: StoredIdentityConfig;
};

function mostRecentFirst(a: DisplayNameCandidate, b: DisplayNameCandidate): number {
  const bySubmitted = b.submittedAt.getTime() - a.submittedAt.getTime();
  if (bySubmitted !== 0) return bySubmitted;
  const byReceived = b.receivedAt.getTime() - a.receivedAt.getTime();
  if (byReceived !== 0) return byReceived;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function pickDisplayName(
  student: DisplayNameStudent,
  candidates: readonly DisplayNameCandidate[],
  groupIdOf: (groupKey: string) => string | null,
): string {
  // Шукаємо по батькові в останніх відповідях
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

import { normalizeName, ukCollator } from '@/lib/domain/normalize';

/** One row of the Student list (Requirement 12.1). Only matched Submissions are counted. */
export type StudentListRow = {
  id: string;
  fullName: string;
  groupId: string;
  groupName: string;
  submissionCount: number;
  latestSubmittedAt: Date | null;
};

export type StudentListFilter = {
  /** Search text; empty matches every Student. */
  q: string;
  /** Group ID; null or empty matches every Group. */
  groupId: string | null;
};

/**
 * Search by normalized full name AND the selected Group (Requirements 12.2, 12.3).
 * Returns the matching rows in their original order.
 */
export function filterStudents<T extends Pick<StudentListRow, 'fullName' | 'groupId'>>(
  rows: readonly T[],
  { q, groupId }: StudentListFilter,
): T[] {
  const needle = normalizeName(q);
  return rows.filter(
    (row) => (!groupId || row.groupId === groupId) && normalizeName(row.fullName).includes(needle),
  );
}

/** Ukrainian alphabetical order (Requirement 12.4). */
export function compareUkText(a: string, b: string): number {
  return ukCollator.compare(a, b);
}

/** Group name in Ukrainian order, then full name (Requirement 12.4). */
export function compareGroupThenName(
  a: Pick<StudentListRow, 'groupName' | 'fullName'>,
  b: Pick<StudentListRow, 'groupName' | 'fullName'>,
): number {
  return compareUkText(a.groupName, b.groupName) || compareUkText(a.fullName, b.fullName);
}

/** Ascending by time; null (no Submission) sorts after every timestamp. */
export function compareTimestampNullsLast(a: Date | null, b: Date | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}

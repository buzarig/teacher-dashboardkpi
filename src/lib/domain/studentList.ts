import { normalizeName, ukCollator } from '@/lib/domain/normalize';

export type StudentListRow = {
  id: string;
  fullName: string;
  groupId: string;
  groupName: string;
  submissionCount: number;
  latestSubmittedAt: Date | null;
};

export type StudentListFilter = {
  q: string;
  groupId: string | null;
};

export function filterStudents<T extends Pick<StudentListRow, 'fullName' | 'groupId'>>(
  rows: readonly T[],
  { q, groupId }: StudentListFilter,
): T[] {
  const search = normalizeName(q);
  return rows.filter((student) => {
    if (groupId && student.groupId !== groupId) return false;
    return !search || normalizeName(student.fullName).includes(search);
  });
}

export function compareUkText(a: string, b: string): number {
  return ukCollator.compare(a, b);
}

export function compareGroupThenName(
  a: Pick<StudentListRow, 'groupName' | 'fullName'>,
  b: Pick<StudentListRow, 'groupName' | 'fullName'>,
): number {
  return compareUkText(a.groupName, b.groupName) || compareUkText(a.fullName, b.fullName);
}

export function compareTimestampNullsLast(a: Date | null, b: Date | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}

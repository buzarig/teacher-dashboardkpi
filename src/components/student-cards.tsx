'use client';

import { useMemo } from 'react';
import { StudentAvatar } from '@/components/student-avatar';
import Link from 'next/link';
import type { SortingState } from '@tanstack/react-table';
import {
  compareGroupThenName,
  compareTimestampNullsLast,
  compareUkText,
  type StudentListRow,
} from '@/lib/domain/studentList';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { StaggerContainerProps, StaggerItemProps } from '@/lib/hooks/use-entrance-stagger';
import { uk } from '@/messages/uk';

type Comparator = (a: StudentListRow, b: StudentListRow) => number;

/** The table's comparators by column ID (design 7.3), so cards and table sort alike. */
const COMPARATORS: Record<string, Comparator> = {
  fullName: (a, b) => compareUkText(a.fullName, b.fullName),
  groupName: compareGroupThenName,
  latestSubmittedAt: (a, b) => compareTimestampNullsLast(a.latestSubmittedAt, b.latestSubmittedAt),
};

/**
 * Orders the rows as the table does for the same sorting: each entry in turn, a descending entry
 * reversed, Students without a Submission last in both directions, ties in the given order.
 */
function sortStudents(rows: readonly StudentListRow[], sorting: SortingState): StudentListRow[] {
  return [...rows].sort((a, b) => {
    for (const { id, desc } of sorting) {
      const compare = COMPARATORS[id];
      if (!compare) continue;
      const result = compare(a, b);
      if (result === 0) continue;
      const missing = id === 'latestSubmittedAt' && (a.latestSubmittedAt === null || b.latestSubmittedAt === null);
      return desc && !missing ? -result : result;
    }
    return 0;
  });
}

type StudentCardsProps = {
  students: StudentListRow[];
  sorting: SortingState;
  /** First-render stagger of the cards (`useEntranceStagger`). */
  stagger: {
    containerProps: StaggerContainerProps;
    itemProps: (index: number) => StaggerItemProps;
  };
};

/** The Student list on narrow screens (Requirement 26.1): each card is one link to the Dossier. */
export function StudentCards({ students, sorting, stagger }: StudentCardsProps) {
  const sorted = useMemo(() => sortStudents(students, sorting), [students, sorting]);

  return (
    <ul aria-label={uk.students.listLabel} {...stagger.containerProps} className="flex flex-col gap-3">
      {sorted.map((student, index) => (
        <li
          key={student.id}
          data-item-key={student.id}
          {...stagger.itemProps(index)}
          className="relative flex flex-col gap-1 rounded-lg border bg-card p-4 pl-16 transition-colors hover:bg-accent has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring"
        >
          <div className="absolute top-4 left-4"><StudentAvatar name={student.fullName} /></div>
          {/* The link covers the whole card, so the card is one target named by the full name. */}
          <Link
            href={`/students/${student.id}`}
            className="font-medium wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none"
          >
            {student.fullName}
          </Link>
          <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
            <span className="wrap-anywhere">{student.groupName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {uk.students.submissions(student.submissionCount, formatNumber(student.submissionCount))}
            </span>
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {student.latestSubmittedAt === null
              ? uk.students.card.none
              : uk.students.card.latest(formatDateTime(student.latestSubmittedAt))}
          </p>
        </li>
      ))}
    </ul>
  );
}

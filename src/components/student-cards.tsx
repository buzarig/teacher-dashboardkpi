'use client';

import { useId, useMemo } from 'react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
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
import type { StaggerContainerProps, StaggerItemProps } from '@/lib/hooks/use-list-motion';
import { uk } from '@/messages/uk';

type Comparator = (a: StudentListRow, b: StudentListRow) => number;

const COMPARATORS: Record<string, Comparator> = {
  fullName: (a, b) => compareUkText(a.fullName, b.fullName),
  groupName: compareGroupThenName,
  latestSubmittedAt: (a, b) => compareTimestampNullsLast(a.latestSubmittedAt, b.latestSubmittedAt),
};

function sortStudents(rows: readonly StudentListRow[], sorting: SortingState): StudentListRow[] {
  return [...rows].sort((a, b) => {
    for (const { id, desc } of sorting) {
      const compare = COMPARATORS[id];
      if (!compare) continue;
      const result = compare(a, b);
      if (result === 0) continue;
      // Студенти без подань завжди в кінці
      const missing =
        id === 'latestSubmittedAt' && (a.latestSubmittedAt === null || b.latestSubmittedAt === null);
      return desc && !missing ? -result : result;
    }
    return 0;
  });
}

type StudentCardsProps = {
  students: StudentListRow[];
  sorting: SortingState;
  stagger: {
    containerProps: StaggerContainerProps;
    itemProps: (index: number) => StaggerItemProps;
  };
};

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
          <div className="absolute top-4 left-4">
            <StudentAvatar name={student.fullName} />
          </div>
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

const SORT_OPTIONS = {
  fullNameAsc: { id: 'fullName', desc: false },
  fullNameDesc: { id: 'fullName', desc: true },
  groupAsc: { id: 'groupName', desc: false },
  groupDesc: { id: 'groupName', desc: true },
  latestDesc: { id: 'latestSubmittedAt', desc: true },
  latestAsc: { id: 'latestSubmittedAt', desc: false },
} as const;

type SortOption = keyof typeof SORT_OPTIONS;

const OPTIONS = Object.keys(SORT_OPTIONS) as SortOption[];

function optionOf(sorting: SortingState): SortOption | '' {
  if (sorting.length !== 1) return '';
  const { id, desc } = sorting[0]!;
  return OPTIONS.find((option) => SORT_OPTIONS[option].id === id && SORT_OPTIONS[option].desc === desc) ?? '';
}

type StudentSortSelectProps = {
  sorting: SortingState;
  onSortingChange: (sorting: SortingState) => void;
  className?: string;
};

export function StudentSortSelect({ sorting, onSortingChange, className }: StudentSortSelectProps) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col', className)}>
      <Label htmlFor={id} className="sr-only">
        {uk.students.sort.label}
      </Label>
      <Select
        value={optionOf(sorting)}
        onValueChange={(value) => onSortingChange([{ ...SORT_OPTIONS[value as SortOption] }])}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPTIONS.map((option) => (
            <SelectItem key={option} value={option}>
              {uk.students.sort[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

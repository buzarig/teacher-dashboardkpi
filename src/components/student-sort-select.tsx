'use client';

import { useId } from 'react';
import type { SortingState } from '@tanstack/react-table';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { uk } from '@/messages/uk';

/** The six sort options of the card layout, in display order, and the table sorting each one sets. */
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

/** The option that equals `sorting`; '' when the table holds no sorting or one of several columns. */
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

/** Sort control of the Student cards (Requirement 12.4): the same three sorts as the table's headers. */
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

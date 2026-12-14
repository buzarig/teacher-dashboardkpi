'use client';

import { useMemo, useState } from 'react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { normalizeName, ukCollator } from '@/lib/domain/normalize';
import type { StudentListRow } from '@/lib/domain/studentList';
import { uk } from '@/messages/uk';

export type PickerStudent = Pick<StudentListRow, 'id' | 'fullName' | 'groupName'>;

type StudentPickerProps = {
  /** Every Student, from all Groups. */
  students: readonly PickerStudent[];
  onSelect: (student: PickerStudent) => void;
  /** A Student that must not be offered, e.g. the current one. */
  excludeId?: string;
};

function compareStudents(a: PickerStudent, b: PickerStudent): number {
  return ukCollator.compare(a.fullName, b.fullName) || ukCollator.compare(a.groupName, b.groupName);
}

/**
 * Searchable Student list across all Groups, for use inside a dialog or popover. The search
 * matches the normalized full name, so case and apostrophe variants find the same Student.
 * Arrow keys move through the results and Enter selects.
 */
export function StudentPicker({ students, onSelect, excludeId }: StudentPickerProps) {
  const [query, setQuery] = useState('');

  const sorted = useMemo(
    () => students.filter((student) => student.id !== excludeId).sort(compareStudents),
    [students, excludeId],
  );
  const needle = normalizeName(query);
  const results = sorted.filter((student) => normalizeName(student.fullName).includes(needle));

  return (
    <Command shouldFilter={false} label={uk.picker.searchLabel} className="rounded-lg border">
      <CommandInput value={query} onValueChange={setQuery} placeholder={uk.picker.searchPlaceholder} />
      <CommandList>
        <CommandEmpty>{uk.picker.empty}</CommandEmpty>
        <CommandGroup>
          {results.map((student) => (
            <CommandItem
              key={student.id}
              value={student.id}
              onSelect={() => onSelect(student)}
              className="items-start"
            >
              <span className="wrap-anywhere">
                {student.fullName}
                <span className="text-muted-foreground">
                  {' · '}
                  {student.groupName}
                </span>
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

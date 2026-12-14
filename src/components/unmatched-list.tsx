'use client';

import type { PickerStudent } from '@/components/student-picker';
import { UnmatchedItem } from '@/components/unmatched-item';
import { useEntranceStagger } from '@/lib/hooks/use-entrance-stagger';
import type { UnmatchedSubmission } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

type UnmatchedListProps = {
  submissions: readonly UnmatchedSubmission[];
  /** Every Student, from all Groups, for the picker. */
  students: readonly PickerStudent[];
};

/** The Unmatched Submissions, newest first, staggered on first render (Requirement 23.4). */
export function UnmatchedList({ submissions, students }: UnmatchedListProps) {
  const { containerProps, itemProps } = useEntranceStagger(null);

  return (
    <ul {...containerProps} aria-label={uk.unmatched.list} className="flex flex-col gap-4">
      {submissions.map((submission, index) => (
        <UnmatchedItem key={submission.id} submission={submission} students={students} itemProps={itemProps(index)} />
      ))}
    </ul>
  );
}

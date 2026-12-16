'use client';

import type { PickerStudent } from '@/components/student-picker';
import { UnmatchedItem } from '@/components/unmatched-item';
import { useEntranceStagger } from '@/lib/hooks/use-list-motion';
import type { UnmatchedSubmission } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

type UnmatchedListProps = {
  submissions: readonly UnmatchedSubmission[];
  students: readonly PickerStudent[];
};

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

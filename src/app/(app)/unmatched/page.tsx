import { InboxIcon } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { UnmatchedList } from '@/components/unmatched-list';
import { requireSession } from '@/lib/auth/dal';
import { formatNumber } from '@/lib/format';
import { listStudentsForList } from '@/lib/services/queries';
import { listUnmatched } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

/** The Unmatched Submissions, newest first, each with both ways to assign it (design 10.3 `/unmatched`, 12.8). */
export default async function UnmatchedPage() {
  await requireSession();
  const [unmatched, students] = await Promise.all([listUnmatched(), listStudentsForList()]);
  const pickerStudents = students.map(({ id, fullName, groupName }) => ({ id, fullName, groupName }));

  return (
    <>
      <PageHeader title={<span className="tabular-nums">{uk.unmatched.title(formatNumber(unmatched.length))}</span>} />
      {unmatched.length === 0 ? (
        <EmptyState icon={InboxIcon} text={uk.unmatched.empty} />
      ) : (
        <UnmatchedList submissions={unmatched} students={pickerStudents} />
      )}
    </>
  );
}

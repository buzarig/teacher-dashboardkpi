import { InboxIcon } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/page-layout';
import { UnmatchedList } from '@/components/unmatched-list';
import { requireSession } from '@/lib/auth/dal';
import { formatNumber } from '@/lib/format';
import { listStudentsForList } from '@/lib/services/queries';
import { listUnmatched } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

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

import { DownloadIcon } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { StudentsTable } from '@/components/students-table';
import { Button } from '@/components/ui/button';
import { requireSession } from '@/lib/auth/dal';
import { listGroupsForFilter, listStudentsForList } from '@/lib/services/queries';
import { uk } from '@/messages/uk';

/** The Student list (design 10.3 `/students`, 12.8). The export always covers every Group. */
export default async function StudentsPage() {
  await requireSession();
  const [students, groups] = await Promise.all([listStudentsForList(), listGroupsForFilter()]);

  return (
    <>
      <PageHeader
        title={uk.students.title}
        actions={
          <Button asChild>
            <a href="/api/export" download>
              <DownloadIcon aria-hidden="true" />
              {uk.students.export}
            </a>
          </Button>
        }
      />
      <StudentsTable students={students} groups={groups} />
    </>
  );
}

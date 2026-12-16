import { FilesIcon, LayersIcon, UsersIcon } from 'lucide-react';
import { StudentsTable } from '@/components/students-table';
import { requireSession } from '@/lib/auth/dal';
import { PaperArt } from '@/components/paper-art';
import { RollingNumber } from '@/components/rolling-number';
import { listGroupsForFilter, listStudentsForList } from '@/lib/services/queries';
import { uk } from '@/messages/uk';

export default async function StudentsPage() {
  await requireSession();
  const [students, groups] = await Promise.all([listStudentsForList(), listGroupsForFilter()]);
  const submissions = students.reduce((sum, student) => sum + student.submissionCount, 0);
  const metrics = [
    { icon: UsersIcon, value: students.length, label: uk.students.total },
    { icon: LayersIcon, value: groups.length, label: uk.students.groups },
    { icon: FilesIcon, value: submissions, label: uk.students.columns.submissions },
  ];

  return (
    <>
      <section className="overview">
        <h1>{uk.students.title}</h1>
        <dl className="metrics">
          {metrics.map(({ icon: Icon, value, label }, index) => (
            <div key={label} className="stat" data-paper={index}>
              <dt><Icon aria-hidden="true" size={16} />{label}</dt>
              <dd><RollingNumber value={value} /><PaperArt variant={index} /></dd>
            </div>
          ))}
        </dl>
      </section>
      <StudentsTable students={students} groups={groups} />
    </>
  );
}

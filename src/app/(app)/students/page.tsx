import { FilesIcon, LayersIcon, UsersIcon } from 'lucide-react';
import { StudentsTable } from '@/components/students-table';
import { requireSession } from '@/lib/auth/dal';
import { PaperArt } from '@/components/paper-art';
import { formatNumber } from '@/lib/format';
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
              <dt>
                <Icon aria-hidden="true" size={16} />
                {label}
              </dt>
              <dd>
                <RollingNumber value={value} />
                <PaperArt variant={index} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <StudentsTable students={students} groups={groups} />
    </>
  );
}

function RollingNumber({ value }: { value: number }) {
  const formatted = formatNumber(value);
  return (
    <span className="number">
      <span className="sr-only">{formatted}</span>
      <span aria-hidden="true" className="digits" key={value}>
        {Array.from(formatted, (char, i) => (
          <span key={i} className="digit">
            <span style={{ animationDelay: `${i * 65}ms` }}>
              {/\d/.test(char) && (
                <>
                  <b>{(Number(char) + 8) % 10}</b>
                  <b>{(Number(char) + 9) % 10}</b>
                </>
              )}
              <b>{char}</b>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

import { StudentAvatar } from '@/components/student-avatar';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeftIcon, FileTextIcon } from 'lucide-react';
import { DossierFormSection } from '@/components/dossier-form-section';
import { EmptyState } from '@/components/empty-state';
import { MergeDialog } from '@/components/merge-dialog';
import { TeacherNoteEditor } from '@/components/teacher-note-editor';
import { requireSession } from '@/lib/auth/dal';
import { formatNumber } from '@/lib/format';
import { getDossier, listStudentsForList } from '@/lib/services/queries';
import { uk } from '@/messages/uk';

/**
 * The Dossier (design 10.3 `/students/[id]`, 12.8): the Student's header, the Teacher Note and
 * one read-only section per Form. Nothing here edits, deletes or hides a Submission (Requirement 13.5).
 */
export default async function DossierPage({ params }: { params: Promise<{ studentId: string }> }) {
  await requireSession();
  const { studentId } = await params;
  const [dossier, students] = await Promise.all([getDossier(studentId), listStudentsForList()]);
  if (dossier === null) notFound();
  const pickerStudents = students.map(({ id, fullName, groupName }) => ({ id, fullName, groupName }));

  const { student, groupName, aliases, teacherNote, sections } = dossier;
  const submissionCount = sections.reduce((sum, section) => sum + section.submissions.length, 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Link
          href="/students"
          className="inline-flex min-h-6 w-fit items-center gap-1 rounded-sm text-sm max-sm:min-h-11 text-primary underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
          {uk.dossier.back}
        </Link>
        <div className="profile flex flex-wrap items-center gap-4">
          <StudentAvatar name={student.fullName} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-pretty wrap-anywhere lg:text-3xl">{student.fullName}</h1>
            <p className="flex flex-wrap gap-x-2 gap-y-1 text-sm wrap-anywhere text-muted-foreground">
              <span>{uk.dossier.group(groupName)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {uk.dossier.submissions(submissionCount, formatNumber(submissionCount))}
              </span>
              {aliases.length > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="wrap-anywhere">
                    {uk.dossier.formerSpellings(
                      aliases.map((alias) => uk.dossier.alias(alias.name, alias.groupName)),
                    )}
                  </span>
                </>
              ) : null}
            </p>
          </div>
          <MergeDialog studentId={student.id} students={pickerStudents} />
        </div>
      </div>

      <TeacherNoteEditor studentId={student.id} body={teacherNote} />

      {sections.length === 0 ? (
        <EmptyState icon={FileTextIcon} text={uk.dossier.noSubmissions} />
      ) : (
        <div className="flex flex-col gap-6">
          {sections.map((section) => (
            <DossierFormSection key={section.formId} section={section} />
          ))}
        </div>
      )}
    </div>
  );
}

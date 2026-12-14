import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { uk } from '@/messages/uk';

/** Shown when the Student does not exist, for example after a Merge removed it (design 10.6). */
export default function StudentNotFound() {
  return (
    <div className="flex flex-col items-start gap-4 py-12">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight lg:text-3xl">{uk.dossier.notFound}</h1>
      <Button asChild variant="outline">
        <Link href="/students">{uk.common.toStudents}</Link>
      </Button>
    </div>
  );
}

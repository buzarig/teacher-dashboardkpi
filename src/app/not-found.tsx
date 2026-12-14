import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { uk } from '@/messages/uk';

/** Unknown URLs outside the app screens: the same message and link as the app's not-found page. */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col items-start gap-4 px-4 py-12 lg:px-8">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight lg:text-3xl">{uk.common.notFound}</h1>
      <Button asChild variant="outline">
        <Link href="/students">{uk.common.toStudents}</Link>
      </Button>
    </main>
  );
}

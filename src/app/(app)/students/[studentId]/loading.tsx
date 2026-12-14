import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const SECTIONS = 2;
const ANSWERS = 4;

/** Loading state of the Dossier: a skeleton header, the Teacher Note and two section cards (design 7.3). */
export default function DossierLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <span className="sr-only">{uk.common.loading}</span>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-24 max-sm:h-11" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex w-96 max-w-full min-w-0 flex-col gap-2">
            <Skeleton className="h-8 w-72 max-w-full lg:h-9" />
            <Skeleton className="h-5 w-full" />
          </div>
          <Skeleton className="h-9 w-36 max-sm:h-11 max-sm:w-full" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full max-w-[75ch]" />
        {/* The top margin stands for the empty error line between the field and the button. */}
        <Skeleton className="mt-2 h-9 w-24 max-sm:h-11 max-sm:w-full" />
      </div>
      <div className="flex flex-col gap-6">
        {Array.from({ length: SECTIONS }, (_, i) => (
          <div key={i} className="flex flex-col gap-4 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <Skeleton className="h-6 w-64 max-w-full" />
              <Skeleton className="h-5 w-36" />
            </div>
            {Array.from({ length: ANSWERS }, (_, j) => (
              <Skeleton key={j} className="h-5 w-full max-w-2xl" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const ROWS = 10;
const CARDS = 5;

/**
 * Loading state of the Student list: the same boxes as the loaded page at each breakpoint
 * (design 7.3), a table skeleton from `sm` and card skeletons below it.
 */
export default function StudentsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 lg:mb-8">
        <Skeleton className="h-8 w-40 lg:h-9" />
        <Skeleton className="h-9 w-36 max-sm:h-11 max-sm:w-full" />
      </div>
      <div className="flex flex-col gap-4">
        {/* Narrow: two 44 px rows (search; Group and sort selects) inside the filter bar. */}
        <div className="flex flex-wrap items-end gap-3 max-sm:-mx-4 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2 max-sm:border-b max-sm:px-4 max-sm:py-2">
          <Skeleton className="h-9 w-full max-w-sm max-sm:col-span-2 max-sm:h-11 max-sm:max-w-none" />
          <div className="flex min-w-0 flex-col gap-2">
            <Skeleton className="h-3.5 w-12 max-sm:hidden" />
            <Skeleton className="h-9 w-56 max-w-full max-sm:h-11 max-sm:w-full" />
          </div>
          <Skeleton className="h-11 w-full sm:hidden" />
        </div>
        <Skeleton className="h-5 w-24" />
        <div className="flex flex-col max-sm:hidden">
          <Skeleton className="h-10 w-full rounded-none" />
          {Array.from({ length: ROWS }, (_, i) => (
            <div key={i} className="flex h-10 items-center border-b px-2">
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:hidden">
          {Array.from({ length: CARDS }, (_, i) => (
            <div key={i} className="flex flex-col gap-1 rounded-lg border p-4">
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

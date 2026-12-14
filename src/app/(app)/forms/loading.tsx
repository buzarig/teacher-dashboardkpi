import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const ROWS = 3;

/** Loading state of the Forms screen: the connect field and Form cards with their actions (design 7.3). */
export default function FormsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="mb-6 h-8 w-32 lg:mb-8 lg:h-9" />
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-72 max-w-full" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-9 w-full max-sm:h-11 sm:flex-1" />
            <Skeleton className="h-9 w-32 max-sm:h-11 max-sm:w-full" />
          </div>
          {/* The top margin stands for the empty error line above the help text. */}
          <Skeleton className="mt-2 h-10 w-full max-w-[75ch]" />
        </div>
        <div className="flex flex-col gap-3">
          {Array.from({ length: ROWS }, (_, i) => (
            <div
              key={i}
              className="flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex w-96 max-w-full min-w-0 flex-col gap-2">
                <Skeleton className="h-6 w-64 max-w-full" />
                <Skeleton className="h-5 w-full" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-9 w-28 max-sm:h-11 max-sm:w-full" />
                <Skeleton className="h-9 w-32 max-sm:h-11 max-sm:w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

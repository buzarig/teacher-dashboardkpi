import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const ITEMS = 2;
const ANSWERS = 3;

/** Loading state of the Unmatched screen: item cards with their Answers and actions (design 7.3). */
export default function UnmatchedLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="mb-6 h-8 w-72 max-w-full lg:mb-8 lg:h-9" />
      <div className="flex flex-col gap-4">
        {Array.from({ length: ITEMS }, (_, i) => (
          <div key={i} className="flex flex-col gap-4 rounded-lg border px-4 py-4">
            <div className="flex flex-col gap-1">
              <Skeleton className="h-6 w-80 max-w-full" />
              <Skeleton className="h-5 w-64 max-w-full" />
            </div>
            <div className="flex flex-col gap-3">
              {Array.from({ length: ANSWERS }, (_, j) => (
                <Skeleton key={j} className="h-6 w-full max-w-2xl" />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-9 w-48 max-sm:h-11 max-sm:w-full" />
              <Skeleton className="h-9 w-56 max-sm:h-11 max-sm:w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

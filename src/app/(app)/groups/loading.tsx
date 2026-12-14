import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const ROWS = 6;
const CARDS = 4;

/**
 * Loading state of the Groups screen: the same boxes as the loaded page at each breakpoint
 * (design 7.3), a table skeleton from `sm` and card skeletons with both actions below it.
 */
export default function GroupsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="mb-6 h-8 w-32 lg:mb-8 lg:h-9" />
      <div className="flex flex-col max-sm:hidden">
        <Skeleton className="h-10 w-full rounded-none" />
        {Array.from({ length: ROWS }, (_, i) => (
          <div key={i} className="flex h-12 items-center border-b px-2">
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:hidden">
        {Array.from({ length: CARDS }, (_, i) => (
          <div key={i} className="flex flex-col gap-1 rounded-lg border p-4">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-5 w-1/3" />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

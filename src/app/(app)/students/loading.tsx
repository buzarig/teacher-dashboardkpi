import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

export default function StudentsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="h-8 w-40 lg:h-11" />
      <div className="metrics mb-6">
        {[0, 1, 2].map(i => <Skeleton key={i} className="h-21 rounded-xl sm:h-30" />)}
      </div>
      <div className="panel max-sm:hidden">
        <Skeleton className="mb-5 h-11 w-full sm:w-2/3" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-3 border-t">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="h-4 w-2/3 sm:w-1/3" />
            <Skeleton className="ml-auto hidden h-4 w-1/5 sm:block" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:hidden">
        <Skeleton className="h-24 w-full" />
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}
      </div>
    </div>
  );
}

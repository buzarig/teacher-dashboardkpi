import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

const MODES = 2;
const SELECTS = 2;
const QUESTIONS = 4;

/** Loading state of the Form settings page: the Identity Fields editor and the question list (design 7.3). */
export default function FormSettingsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="mb-6 h-8 w-64 max-w-full lg:mb-8 lg:h-9" />
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-6">
          <Skeleton className="h-6 w-48" />
          <div className="flex flex-col gap-3">
            <Skeleton className="mb-3 h-5 w-40" />
            {/* Radio rows are 44 px targets on narrow screens. */}
            <div className="grid gap-3">
              {Array.from({ length: MODES }, (_, i) => (
                <Skeleton key={i} className="h-4 w-56 max-w-full max-sm:h-11" />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-4">
            {Array.from({ length: SELECTS }, (_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-9 w-full max-w-md max-sm:h-11" />
              </div>
            ))}
          </div>
          {/* The top margin stands for the empty error area; both buttons keep their widths on narrow screens. */}
          <div className="mt-6 flex flex-wrap gap-2">
            <Skeleton className="h-9 w-24 max-sm:h-11" />
            <Skeleton className="h-9 w-56 max-w-full max-sm:h-11" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-40" />
          <div className="flex flex-col gap-1">
            {Array.from({ length: QUESTIONS }, (_, i) => (
              <Skeleton key={i} className="h-5 w-80 max-w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

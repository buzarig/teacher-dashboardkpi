import { Skeleton } from '@/components/ui/skeleton';
import { uk } from '@/messages/uk';

export default function GroupsLoading() {
  return (
    <div aria-busy="true">
      <span className="sr-only">{uk.common.loading}</span>
      <Skeleton className="mb-6 h-8 w-32 lg:h-11" />
      <div className="group-grid">
        {[0, 1, 2].map(i => <Skeleton key={i} className="h-48 rounded-xl sm:h-56" />)}
      </div>
    </div>
  );
}

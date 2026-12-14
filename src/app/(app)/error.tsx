'use client';

import { Button } from '@/components/ui/button';
import { uk } from '@/messages/uk';

/** Error state of the app screens (design 10.6): a general message and a retry button. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 py-12">
      <p>{uk.errors.generic}</p>
      <Button type="button" onClick={() => retry()}>
        {uk.common.retry}
      </Button>
    </div>
  );
}

'use client';

import { Button } from '@/components/ui/button';
import { uk } from '@/messages/uk';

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

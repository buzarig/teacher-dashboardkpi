'use client';

import { useEffect, useState } from 'react';
import { CircleAlertIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { README_ANCHORS, readmeAnchorUrl } from '@/config';
import { syncHealthState } from '@/lib/domain/syncHealth';
import { formatDateTime, formatRelativeSince } from '@/lib/format';
import { cn } from '@/lib/utils';
import { uk } from '@/messages/uk';

const RECOMPUTE_MS = 30_000;

const linkClass =
  'inline-flex min-h-6 w-fit max-sm:min-h-11 items-center rounded-sm text-primary underline underline-offset-4 transition-colors hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * Sync health in the navigation footer (design 10.3, Requirement 5.2–5.5). `compact` is the icon
 * button with a popover for the icon rail (design 7.2, Requirement 25.4).
 */
export function SyncHealth({
  lastSuccessAt,
  variant = 'full',
}: {
  lastSuccessAt: Date | null;
  variant?: 'full' | 'compact';
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), RECOMPUTE_MS);
    return () => clearInterval(id);
  }, []);

  const state = syncHealthState(lastSuccessAt, now);

  if (variant === 'compact') return <CompactSyncHealth lastSuccessAt={lastSuccessAt} now={now} />;

  if (lastSuccessAt === null || state.kind === 'never') {
    return (
      <div className="flex flex-col gap-1 text-[0.8125rem] leading-snug">
        <p aria-live="polite" className="text-muted-foreground">
          {uk.sync.never}
        </p>
        <a href={readmeAnchorUrl(README_ANCHORS.installScript)} className={linkClass}>
          {uk.sync.howToInstall}
        </a>
      </div>
    );
  }

  const stale = state.kind === 'stale';
  const Icon = stale ? TriangleAlertIcon : RefreshCwIcon;

  return (
    <div className="flex flex-col gap-1 text-[0.8125rem] leading-snug">
      <div className={cn('flex items-start gap-2', stale ? 'text-warning' : 'text-muted-foreground')}>
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div aria-live="polite" className="flex flex-col gap-0.5">
          {stale ? <p className="font-medium">{uk.sync.stale}</p> : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="cursor-default rounded-sm text-left max-sm:min-h-11 tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {/* The client clock may differ slightly from the server render. */}
                <time dateTime={lastSuccessAt.toISOString()} suppressHydrationWarning>
                  {uk.sync.lastSync(formatRelativeSince(now, lastSuccessAt))}
                </time>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="max-w-64">
              <p className="font-medium tabular-nums">{formatDateTime(lastSuccessAt)}</p>
              <p>{uk.sync.normalHint}</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
      {stale ? (
        <a href={readmeAnchorUrl(README_ANCHORS.noSync)} className={cn(linkClass, 'ml-6')}>
          {uk.sync.whatToDo}
        </a>
      ) : null}
    </div>
  );
}

/** 44 × 44 icon button named by the current status; the popover holds the full panel. */
function CompactSyncHealth({ lastSuccessAt, now }: { lastSuccessAt: Date | null; now: Date }) {
  const state = syncHealthState(lastSuccessAt, now);
  const never = lastSuccessAt === null || state.kind === 'never';
  const stale = state.kind === 'stale';
  const relative = lastSuccessAt === null ? '' : formatRelativeSince(now, lastSuccessAt);
  const status = never ? uk.sync.never : stale ? uk.sync.stale : uk.sync.lastSync(relative);
  const Icon = never ? CircleAlertIcon : stale ? TriangleAlertIcon : RefreshCwIcon;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-11">
          <Icon aria-hidden="true" className={cn('size-4', stale && 'text-warning')} />
          <span className="sr-only">{status}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent side="right" aria-label={uk.nav.syncStatus} className="w-64">
        {never ? (
          <div className="flex flex-col gap-1 text-[0.8125rem] leading-snug">
            <p className="text-muted-foreground">{uk.sync.never}</p>
            <a href={readmeAnchorUrl(README_ANCHORS.installScript)} className={linkClass}>
              {uk.sync.howToInstall}
            </a>
          </div>
        ) : (
          <div className="flex flex-col gap-1 text-[0.8125rem] leading-snug">
            <div className={cn('flex items-start gap-2', stale ? 'text-warning' : 'text-muted-foreground')}>
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <div className="flex flex-col gap-0.5">
                {stale ? <p className="font-medium">{uk.sync.stale}</p> : null}
                <p className="tabular-nums">
                  <time dateTime={lastSuccessAt.toISOString()} suppressHydrationWarning>
                    {uk.sync.lastSync(relative)}
                  </time>
                </p>
                <p className="font-medium tabular-nums">{formatDateTime(lastSuccessAt)}</p>
              </div>
            </div>
            {stale ? (
              <a href={readmeAnchorUrl(README_ANCHORS.noSync)} className={cn(linkClass, 'ml-6')}>
                {uk.sync.whatToDo}
              </a>
            ) : null}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

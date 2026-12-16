'use client';

import { MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from 'lucide-react';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { useTheme } from '@/components/theme/theme-provider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { parseThemeChoice, type ThemeChoice } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { uk } from '@/messages/uk';

const OPTIONS: { value: ThemeChoice; icon: LucideIcon; label: string }[] = [
  { value: 'light', icon: SunIcon, label: uk.theme.light },
  { value: 'dark', icon: MoonIcon, label: uk.theme.dark },
  { value: 'system', icon: MonitorIcon, label: uk.theme.system },
];

const segmentClass =
  'flex items-center justify-center rounded-md border border-transparent outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=checked]:border-input data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=unchecked]:text-muted-foreground data-[state=unchecked]:hover:bg-accent';

/**
 * Light / Dark / System choice as a single-choice group (design 5.4, Requirement 22.1, 22.10).
 * Horizontal: segmented control with icon above label. Vertical: icon segments for the rail,
 * the label visually hidden and shown in a tooltip.
 */
export function ThemeSwitcher({ orientation }: { orientation: 'horizontal' | 'vertical' }) {
  const { choice, setChoice } = useTheme();

  function changeTheme(value: string) {
    const next = parseThemeChoice(value);
    if (typeof document.startViewTransition !== 'function' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setChoice(next);
      return;
    }
    document.startViewTransition(() => setChoice(next));
  }

  return (
    <RadioGroupPrimitive.Root
      aria-label={uk.theme.label}
      value={choice}
      onValueChange={changeTheme}
      className={cn(
        'rounded-md bg-muted p-0.5',
        orientation === 'horizontal' ? 'grid grid-cols-3 gap-0.5' : 'flex w-fit flex-col gap-0.5',
      )}
    >
      {OPTIONS.map(({ value, icon: Icon, label }) =>
        orientation === 'horizontal' ? (
          <RadioGroupPrimitive.Item
            key={value}
            value={value}
            className={cn(segmentClass, 'min-h-10 flex-col gap-1 px-1 py-1 text-xs max-sm:min-h-11')}
          >
            <Icon aria-hidden="true" className="size-4" />
            <span>{label}</span>
          </RadioGroupPrimitive.Item>
        ) : (
          <Tooltip key={value}>
            <TooltipTrigger asChild>
              <RadioGroupPrimitive.Item value={value} className={cn(segmentClass, 'size-11')}>
                <Icon aria-hidden="true" className="size-4" />
                <span className="sr-only">{label}</span>
              </RadioGroupPrimitive.Item>
            </TooltipTrigger>
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        ),
      )}
    </RadioGroupPrimitive.Root>
  );
}

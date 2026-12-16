'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import * as m from 'motion/react-m';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { MOTION } from '@/lib/motion';
import { cn } from '@/lib/utils';

type NavLinkProps = {
  href: string;
  icon: LucideIcon;
  label: string;
  labelSuffix?: string;
  children?: ReactNode;
  variant?: 'aside' | 'sheet';
  tooltip?: boolean;
  onNavigate?: () => void;
};

export function NavLink({
  href,
  icon: Icon,
  label,
  labelSuffix,
  children,
  variant = 'aside',
  tooltip,
  onNavigate,
}: NavLinkProps) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(href + '/');
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const rail = variant === 'aside';

  const link = (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={cn(
        'relative flex min-h-12 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        rail && 'sm:max-lg:size-11 sm:max-lg:justify-center sm:max-lg:p-0',
        variant === 'sheet' && 'min-h-11',
        active && 'font-semibold text-sidebar-accent-foreground',
      )}
    >
      {active ? (
        <m.span
          layoutId="nav-active"
          layoutDependency={pathname}
          transition={MOTION.transition.layout}
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-sidebar-accent"
        >
          <span className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-sidebar-primary" />
        </m.span>
      ) : null}
      <Icon aria-hidden="true" className="relative z-10 size-5 shrink-0" />
      <span className={cn('relative z-10 flex-1', rail && 'sm:max-lg:sr-only')}>
        {label}
        {labelSuffix ? <span className="sr-only">{labelSuffix}</span> : null}
      </span>
      {children ? (
        <span
          className={cn(
            'relative z-10 flex items-center',
            rail && 'sm:max-lg:absolute sm:max-lg:top-0.5 sm:max-lg:right-0.5',
          )}
        >
          {children}
        </span>
      ) : null}
    </Link>
  );

  if (!rail || tooltip === undefined) return link;

  return (
    <Tooltip open={tooltip && tooltipOpen} onOpenChange={setTooltipOpen}>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  FileTextIcon,
  InboxIcon,
  LogOutIcon,
  MenuIcon,
  UsersIcon,
  LayersIcon,
  BookOpenIcon,
} from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { usePathname } from 'next/navigation';
import { logout } from '@/app/login/actions';
import { MotionProvider } from '@/components/motion/motion-provider';
import { markHydrated, PageTransition } from '@/components/motion/page-transition';
import { NavLink } from '@/components/nav-link';
import { SyncHealth } from '@/components/sync-health';
import { ThemeSwitcher } from '@/components/theme/theme-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatNumber } from '@/lib/format';
import { useBreakpoint } from '@/lib/hooks/use-breakpoint';
import { cn } from '@/lib/utils';
import { uk } from '@/messages/uk';

type AppShellProps = {
  lastSuccessAt: Date | null;
  unmatchedCount: number;
  hasFormErrors: boolean;
  children: ReactNode;
};

type NavigationProps = Omit<AppShellProps, 'children' | 'lastSuccessAt'> & {
  variant: 'aside' | 'sheet';
  /** Label tooltips on the rail items. */
  tooltips?: boolean;
  onNavigate?: (href: string) => void;
};

function Navigation({ unmatchedCount, hasFormErrors, variant, tooltips = false, onNavigate }: NavigationProps) {
  const itemProps = (href: string) => ({
    href,
    variant,
    tooltip: tooltips,
    onNavigate: onNavigate ? () => onNavigate(href) : undefined,
  });

  return (
    <nav aria-label={uk.nav.main} className="flex-1 overflow-y-auto px-3 py-2 sm:max-lg:px-2">
      <p className="mb-3 px-3 text-[11px] font-semibold tracking-widest text-muted-foreground uppercase sm:max-lg:hidden">{uk.nav.menu}</p>
      <ul className={cn('flex flex-col gap-1', variant === 'aside' && 'sm:max-lg:items-center')}>
        <li>
          <NavLink {...itemProps('/students')} icon={UsersIcon} label={uk.nav.students} />
        </li>
        <li>
          <NavLink {...itemProps('/groups')} icon={LayersIcon} label={uk.nav.groups} />
        </li>
        <li>
          <NavLink {...itemProps('/forms')} icon={FileTextIcon} label={uk.nav.forms}>
            {hasFormErrors ? (
              <>
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-destructive" />
                <span className="sr-only">{uk.nav.formErrors}</span>
              </>
            ) : null}
          </NavLink>
        </li>
        <li>
          <NavLink
            {...itemProps('/unmatched')}
            icon={InboxIcon}
            label={uk.nav.unmatched}
            labelSuffix={
              unmatchedCount > 0 ? uk.nav.unmatchedCount(unmatchedCount, formatNumber(unmatchedCount)) : undefined
            }
          >
            {unmatchedCount > 0 ? (
              <Badge aria-hidden="true" className="tabular-nums sm:max-lg:px-1.5">
                {formatNumber(unmatchedCount)}
              </Badge>
            ) : null}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}

/** Footer of the wide sidebar and the narrow menu. */
function ShellFooter({ lastSuccessAt, className }: { lastSuccessAt: Date | null; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-5 px-4 py-5', className)}>
      <SyncHealth lastSuccessAt={lastSuccessAt} variant="full" />
      <ThemeSwitcher orientation="horizontal" />
      <form action={logout}>
        <Button type="submit" variant="ghost" className="w-full justify-start px-3">
          <LogOutIcon aria-hidden="true" />
          {uk.nav.logout}
        </Button>
      </form>
    </div>
  );
}

/** Footer of the icon rail: every action of the sidebar footer as 44 × 44 controls. */
function RailFooter({ lastSuccessAt }: { lastSuccessAt: Date | null }) {
  return (
    <div className="hidden flex-col items-center gap-2 border-t border-sidebar-border py-3 sm:max-lg:flex">
      <SyncHealth lastSuccessAt={lastSuccessAt} variant="compact" />
      <ThemeSwitcher orientation="vertical" />
      <form action={logout}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="submit" variant="ghost" size="icon" aria-label={uk.nav.logout} className="size-11">
              <LogOutIcon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">{uk.nav.logout}</TooltipContent>
        </Tooltip>
      </form>
    </div>
  );
}

/**
 * Authenticated layout (design 7.2): a full sidebar on wide screens, an icon rail on medium
 * screens and a top bar with a navigation menu on narrow screens.
 */
export function AppShell({ lastSuccessAt, unmatchedCount, hasFormErrors, children }: AppShellProps) {
  const breakpoint = useBreakpoint();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  // The menu closed because a link was followed: focus goes to the page, not back to the menu button.
  const [closedByNavigation, setClosedByNavigation] = useState(false);
  const navigatingRef = useRef(false);
  const focusMainOnCloseRef = useRef(false);
  const mainRef = useRef<HTMLElement>(null);

  // The menu exists only on narrow screens: it closes when the width reaches the rail or the sidebar.
  if (menuOpen && (breakpoint === 'medium' || breakpoint === 'wide')) setMenuOpen(false);

  useEffect(() => {
    markHydrated();
  }, []);

  useEffect(() => {
    if (!navigatingRef.current) return;
    navigatingRef.current = false;
    mainRef.current?.focus();
  }, [pathname]);

  useEffect(() => {
    if (menuOpen || !focusMainOnCloseRef.current) return;
    focusMainOnCloseRef.current = false;
    mainRef.current?.focus();
  }, [menuOpen]);

  function handleMenuOpenChange(open: boolean) {
    if (open) setClosedByNavigation(false);
    setMenuOpen(open);
  }

  function handleMenuNavigate(href: string) {
    if (href === pathname) focusMainOnCloseRef.current = true;
    else navigatingRef.current = true;
    setClosedByNavigation(true);
    setMenuOpen(false);
  }

  return (
    <MotionProvider>
      <div className="min-h-svh sm:pl-16 lg:pl-64">
        <aside className="fixed inset-y-0 left-0 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground sm:flex sm:w-16 sm:max-lg:overflow-y-auto lg:w-64">
          <div className="mx-auto mt-5 mb-3 hidden sm:max-lg:block">
            <span className="brand"><BookOpenIcon aria-hidden="true" /></span>
          </div>
          <p className="flex items-center gap-3 px-6 py-8 text-lg leading-tight font-bold tracking-tight text-foreground sm:max-lg:sr-only">
            <span className="brand"><BookOpenIcon aria-hidden="true" /></span>
            {uk.app.title}
          </p>
          <LayoutGroup id="nav-aside">
            <Navigation
              unmatchedCount={unmatchedCount}
              hasFormErrors={hasFormErrors}
              variant="aside"
              tooltips={breakpoint === 'medium'}
            />
          </LayoutGroup>
          {breakpoint === null || breakpoint === 'wide' ? (
            <ShellFooter lastSuccessAt={lastSuccessAt} className="max-lg:hidden" />
          ) : null}
          {breakpoint === null || breakpoint === 'medium' ? <RailFooter lastSuccessAt={lastSuccessAt} /> : null}
        </aside>

        <header className="mobile-head sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background px-2 sm:hidden">
          <Sheet open={menuOpen} onOpenChange={handleMenuOpenChange} returnFocus={!closedByNavigation}>
            <Tooltip>
              <TooltipTrigger asChild>
                <SheetTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" aria-label={uk.nav.openMenu} className="size-11">
                    <MenuIcon aria-hidden="true" className="size-5" />
                  </Button>
                </SheetTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom">{uk.nav.openMenu}</TooltipContent>
            </Tooltip>
            <SheetContent
              side="left"
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                if (closedByNavigation) event.preventDefault();
              }}
              className="w-[min(20rem,85vw)] gap-0 bg-sidebar p-0 text-sidebar-foreground"
            >
              <SheetHeader className="px-5 pt-5 pb-3">
                <SheetTitle>{uk.app.title}</SheetTitle>
              </SheetHeader>
              <LayoutGroup id="nav-sheet">
                <Navigation
                  unmatchedCount={unmatchedCount}
                  hasFormErrors={hasFormErrors}
                  variant="sheet"
                  onNavigate={handleMenuNavigate}
                />
              </LayoutGroup>
              <ShellFooter lastSuccessAt={lastSuccessAt} />
            </SheetContent>
          </Sheet>
          <p className="flex items-center gap-2 text-base font-semibold"><span className="brand"><BookOpenIcon aria-hidden="true" /></span>{uk.app.title}</p>
        </header>

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1280px] min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8"
        >
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </MotionProvider>
  );
}

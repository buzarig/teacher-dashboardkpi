// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LayoutGroup } from 'motion/react';
import { FileTextIcon, UsersIcon } from 'lucide-react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MotionProvider } from '@/components/motion/motion-provider';
import { markHydrated, PageTransition } from '@/components/motion/page-transition';
import { NavLink } from '@/components/nav-link';
import { useEntranceStagger } from '@/lib/hooks/use-entrance-stagger';

// With reduced motion requested, content is shown and usable at once (Requirement 34.5).

const navigation = vi.hoisted(() => ({ pathname: '/students' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

beforeAll(() => {
  // Reduced motion is requested and the viewport is wide. The library asks for
  // `(prefers-reduced-motion)`; CSS uses `(prefers-reduced-motion: reduce)`.
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    matches: query.startsWith('(prefers-reduced-motion') || query.includes('min-width'),
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMedia });
});

afterEach(() => {
  cleanup();
  navigation.pathname = '/students';
});

/**
 * No element from the target up to the container starts transparent: a hidden start state
 * renders as an opacity near 0 (motion writes 0.001), so only full opacity is accepted.
 */
function expectNotHidden(element: HTMLElement) {
  for (let node: HTMLElement | null = element; node && node !== document.body; node = node.parentElement) {
    expect(['', '1']).toContain(node.style.opacity);
  }
}

function renderPage(onClick: () => void) {
  return (
    <MotionProvider>
      <PageTransition>
        <button type="button" onClick={onClick}>
          action
        </button>
      </PageTransition>
    </MotionProvider>
  );
}

function StaggeredList({ count, onClick }: { count: number; onClick: (index: number) => void }) {
  const { containerProps, itemProps } = useEntranceStagger(null);
  return (
    <ul {...containerProps}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} {...itemProps(index)}>
          <button type="button" onClick={() => onClick(index)}>
            {`item ${index}`}
          </button>
        </li>
      ))}
    </ul>
  );
}

describe('reduced motion', () => {
  it('shows the page content on the first and on a later mount, and it is clickable at once', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(renderPage(onClick));
    expectNotHidden(screen.getByRole('button', { name: 'action' }));

    // A later page: the app has hydrated and the pathname changed, so the content remounts.
    markHydrated();
    navigation.pathname = '/groups';
    rerender(renderPage(onClick));
    const button = screen.getByRole('button', { name: 'action' });
    expectNotHidden(button);

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders the active navigation indicator and keeps the link clickable', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn((event?: { preventDefault: () => void }) => event?.preventDefault());
    render(
      <MotionProvider>
        <LayoutGroup id="nav-aside">
          <NavLink href="/students" icon={UsersIcon} label="students" onNavigate={onNavigate} />
          <NavLink href="/forms" icon={FileTextIcon} label="forms" />
        </LayoutGroup>
      </MotionProvider>,
    );

    const active = screen.getByRole('link', { name: 'students' });
    expect(active.getAttribute('aria-current')).toBe('page');
    const bar = active.querySelector('span.bg-sidebar-primary');
    expect(bar).not.toBeNull();
    expect(bar!.parentElement!.className).toContain('bg-sidebar-accent');
    expectNotHidden(bar as HTMLElement);
    expect(screen.getByRole('link', { name: 'forms' }).querySelector('span.bg-sidebar-primary')).toBeNull();

    await user.click(active);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('renders every item of a staggered list, visible and clickable', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<StaggeredList count={3} onClick={onClick} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(3);
    buttons.forEach((button) => expectNotHidden(button));

    await user.click(buttons[2]!);
    expect(onClick).toHaveBeenCalledWith(2);
  });
});

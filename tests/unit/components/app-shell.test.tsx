// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/app-shell';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Breakpoint } from '@/lib/hooks/use-breakpoint';
import { uk } from '@/messages/uk';

const view = vi.hoisted(() => ({ pathname: '/students', breakpoint: 'wide' as Breakpoint | null }));

vi.mock('@/app/login/actions', () => ({ logout: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => view.pathname }));
vi.mock('@/lib/hooks/use-breakpoint', () => ({ useBreakpoint: () => view.breakpoint }));

// Tooltips measure their trigger; jsdom has no ResizeObserver.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  view.pathname = '/students';
  view.breakpoint = 'wide';
});

function shell(props: { unmatchedCount: number; hasFormErrors: boolean; lastSuccessAt?: Date | null }) {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <AppShell lastSuccessAt={new Date()} {...props}>
          <p>content</p>
        </AppShell>
      </TooltipProvider>
    </ThemeProvider>
  );
}

function renderShell(props: { unmatchedCount: number; hasFormErrors: boolean; lastSuccessAt?: Date | null }) {
  return render(shell(props));
}

const unmatchedLink = () => screen.getByRole('link', { name: new RegExp(`^${uk.nav.unmatched}`) });
const formsLink = () => screen.getByRole('link', { name: new RegExp(`^${uk.nav.forms}`) });

describe('AppShell', () => {
  it('hides the Unmatched badge at 0', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    expect(unmatchedLink().textContent).toBe(uk.nav.unmatched);
    expect(unmatchedLink().querySelector('[data-slot="badge"]')).toBeNull();
  });

  it('shows the Unmatched badge at 2', () => {
    renderShell({ unmatchedCount: 2, hasFormErrors: false });
    const badge = unmatchedLink().querySelector('[data-slot="badge"]');
    expect(badge?.textContent).toBe('2');
  });

  it('shows the Forms error dot with a visually hidden label', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: true });
    const label = screen.getByText(uk.nav.formErrors);
    expect(label.className).toContain('sr-only');
    expect(formsLink().contains(label)).toBe(true);
    expect(formsLink().querySelector('span[aria-hidden="true"].rounded-full')).not.toBeNull();
  });

  it('has no Forms error indicator without errors', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    expect(screen.queryByText(uk.nav.formErrors)).toBeNull();
    expect(formsLink().textContent).toBe(uk.nav.forms);
  });

  it('marks the current section and renders the logout button', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const students = screen.getByRole('link', { name: uk.nav.students });
    expect(students.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: uk.nav.groups }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('button', { name: uk.nav.logout }).getAttribute('type')).toBe('submit');
  });

  it('hides the navigation icons from assistive technology', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const svgs = screen.getByRole('navigation', { name: uk.nav.main }).querySelectorAll('svg');
    expect(svgs.length).toBe(4);
    svgs.forEach((svg) => expect(svg.getAttribute('aria-hidden')).toBe('true'));
  });

  it('shows the theme switcher in the footer between Sync health and logout', () => {
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const switcher = screen.getByRole('radiogroup', { name: uk.theme.label });
    const logout = screen.getByRole('button', { name: uk.nav.logout });
    const syncTime = switcher.closest('aside')?.querySelector('time');
    expect(syncTime).toBeTruthy();
    expect(syncTime!.compareDocumentPosition(switcher) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(switcher.compareDocumentPosition(logout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent)).toEqual([
      uk.theme.light,
      uk.theme.dark,
      uk.theme.system,
    ]);
  });
});

const LABELS = [uk.nav.students, uk.nav.groups, uk.nav.forms, uk.nav.unmatched];

describe('AppShell on medium screens (icon rail)', () => {
  it('names every rail link with its label', () => {
    view.breakpoint = 'medium';
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const nav = screen.getByRole('navigation', { name: uk.nav.main });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(LABELS.length);
    LABELS.forEach((label) => expect(within(nav).getByRole('link', { name: label })).toBeTruthy());
  });

  it('shows the label in a tooltip when a rail link gets focus', async () => {
    view.breakpoint = 'medium';
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    act(() => screen.getByRole('link', { name: uk.nav.groups }).focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe(uk.nav.groups);
  });

  it('names the Unmatched link with its count and hides the badge from assistive technology', () => {
    view.breakpoint = 'medium';
    renderShell({ unmatchedCount: 2, hasFormErrors: false });
    const link = screen.getByRole('link', { name: 'Нерозпізнані подання, 2' });
    expect(link.querySelector('[data-slot="badge"]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('has the vertical theme switcher, the compact Sync button and the logout button in the rail', () => {
    view.breakpoint = 'medium';
    renderShell({ unmatchedCount: 0, hasFormErrors: false, lastSuccessAt: null });
    expect(screen.getByRole('radiogroup', { name: uk.theme.label })).toBeTruthy();
    [uk.theme.light, uk.theme.dark, uk.theme.system].forEach((label) => {
      const radio = screen.getByRole('radio', { name: label });
      expect(radio.querySelector('.sr-only')?.textContent).toBe(label);
    });
    expect(screen.getByRole('button', { name: uk.sync.never }).getAttribute('aria-haspopup')).toBe('dialog');
    const logout = screen.getByRole('button', { name: uk.nav.logout });
    expect(logout.getAttribute('type')).toBe('submit');
    expect(logout.textContent).toBe('');
  });
});

describe('AppShell on narrow screens (top bar and menu)', () => {
  // The links are followed by the mocked router only; jsdom must not try a document navigation.
  const stopDocumentNavigation = (event: MouseEvent) => event.preventDefault();
  beforeEach(() => document.addEventListener('click', stopDocumentNavigation));
  afterEach(() => document.removeEventListener('click', stopDocumentNavigation));

  function openMenu() {
    fireEvent.click(screen.getByRole('button', { name: uk.nav.openMenu }));
    return screen.getByRole('dialog');
  }

  it('opens a menu with every navigation item, Sync health, the theme switcher and logout', () => {
    view.breakpoint = 'narrow';
    renderShell({ unmatchedCount: 2, hasFormErrors: true });
    const menuButton = screen.getByRole('button', { name: uk.nav.openMenu });
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
    const menu = openMenu();
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    expect(within(menu).getByRole('link', { name: uk.nav.students })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: uk.nav.groups })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: new RegExp(`^${uk.nav.forms}`) })).toBeTruthy();
    expect(within(menu).getByText(uk.nav.formErrors)).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Нерозпізнані подання, 2' })).toBeTruthy();
    expect(menu.querySelector('time')).not.toBeNull();
    expect(within(menu).getByRole('radiogroup', { name: uk.theme.label })).toBeTruthy();
    expect(within(menu).getByRole('button', { name: uk.nav.logout })).toBeTruthy();
  });

  it('closes the menu and focuses the main content after following a link', () => {
    view.breakpoint = 'narrow';
    const { rerender } = renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const menu = openMenu();
    fireEvent.click(within(menu).getByRole('link', { name: uk.nav.groups }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(document.getElementById('main-content'));
    view.pathname = '/groups';
    rerender(shell({ unmatchedCount: 0, hasFormErrors: false }));
    expect(document.activeElement).toBe(document.getElementById('main-content'));
  });

  it('closes the menu and focuses the main content at once when the current page is chosen', () => {
    view.breakpoint = 'narrow';
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const menu = openMenu();
    fireEvent.click(within(menu).getByRole('link', { name: uk.nav.students }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('main-content'));
  });
});

describe('AppShell current page in every layout', () => {
  it.each(['wide', 'medium', 'narrow'] as const)('marks the active link on %s screens', (breakpoint) => {
    view.breakpoint = breakpoint;
    view.pathname = '/groups';
    renderShell({ unmatchedCount: 0, hasFormErrors: false });
    const scope = breakpoint === 'narrow' ? openMenuIn() : screen.getByRole('navigation', { name: uk.nav.main });
    expect(within(scope).getByRole('link', { name: uk.nav.groups }).getAttribute('aria-current')).toBe('page');
    expect(within(scope).getByRole('link', { name: uk.nav.students }).getAttribute('aria-current')).toBeNull();
  });

  function openMenuIn() {
    fireEvent.click(screen.getByRole('button', { name: uk.nav.openMenu }));
    return screen.getByRole('dialog');
  }
});

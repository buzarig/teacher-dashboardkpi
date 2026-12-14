// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncHealth } from '@/components/sync-health';
import { TooltipProvider } from '@/components/ui/tooltip';
import { formatDateTime } from '@/lib/format';
import { uk } from '@/messages/uk';

const NOW = new Date('2026-12-02T12:05:00Z');
const MINUTE = 60_000;
const REPO = 'https://github.com/buzarig/teacher-dashboard#';

// The tooltip measures its trigger; jsdom has no ResizeObserver.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAt(minutesAgo: number | null) {
  const lastSuccessAt = minutesAgo === null ? null : new Date(NOW.getTime() - minutesAgo * MINUTE);
  render(
    <TooltipProvider>
      <SyncHealth lastSuccessAt={lastSuccessAt} />
    </TooltipProvider>,
  );
  return lastSuccessAt;
}

describe('SyncHealth', () => {
  it('shows the never-run message and the install link', () => {
    renderAt(null);
    expect(screen.getByText(uk.sync.never)).toBeTruthy();
    const link = screen.getByRole('link', { name: uk.sync.howToInstall });
    expect(link.getAttribute('href')).toBe(`${REPO}vstanovlennya-skryptu`);
  });

  it('shows the relative time 3 minutes after the last Sync', () => {
    renderAt(3);
    expect(screen.getByRole('button', { name: 'Остання синхронізація: 3 хв тому' })).toBeTruthy();
    expect(screen.queryByText(uk.sync.stale)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows «1 год тому» at 60 minutes', () => {
    renderAt(60);
    expect(screen.getByRole('button', { name: 'Остання синхронізація: 1 год тому' })).toBeTruthy();
  });

  it('shows the stale warning and the troubleshooting link after 2 h 1 min', () => {
    renderAt(121);
    expect(screen.getByText(uk.sync.stale)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Остання синхронізація: 2 год тому' })).toBeTruthy();
    const link = screen.getByRole('link', { name: uk.sync.whatToDo });
    expect(link.getAttribute('href')).toBe(`${REPO}nemaye-synkhronizatsiyi`);
  });

  it('puts the text in a polite live region', () => {
    renderAt(3);
    const button = screen.getByRole('button');
    expect(button.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('wraps the text in a <time> with the ISO timestamp', () => {
    const lastSuccessAt = renderAt(3)!;
    const time = screen.getByRole('button').querySelector('time');
    expect(time?.getAttribute('dateTime')).toBe(lastSuccessAt.toISOString());
  });

  it('is keyboard-focusable and shows the exact Kyiv time on focus', async () => {
    const lastSuccessAt = renderAt(3)!;
    const button = screen.getByRole('button');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.tabIndex).toBe(0);

    await act(async () => {
      button.focus();
    });

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain(formatDateTime(lastSuccessAt));
    expect(tooltip.textContent).toContain('14:02');
    expect(tooltip.textContent).toContain(uk.sync.normalHint);
  });

  it('recomputes the relative time every 30 s', () => {
    renderAt(0);
    expect(screen.getByRole('button', { name: 'Остання синхронізація: щойно' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: 'Остання синхронізація: 1 хв тому' })).toBeTruthy();
  });
});

function renderCompactAt(minutesAgo: number | null) {
  const lastSuccessAt = minutesAgo === null ? null : new Date(NOW.getTime() - minutesAgo * MINUTE);
  render(
    <TooltipProvider>
      <SyncHealth lastSuccessAt={lastSuccessAt} variant="compact" />
    </TooltipProvider>,
  );
  return lastSuccessAt;
}

async function openCompact(name: string) {
  const button = screen.getByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
  return screen.findByRole('dialog', { name: uk.nav.syncStatus });
}

describe('SyncHealth compact', () => {
  it('names the button by the relative time when Sync is recent', () => {
    renderCompactAt(3);
    const button = screen.getByRole('button', { name: 'Остання синхронізація: 3 хв тому' });
    expect(button.className).toContain('size-11');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names the button by the stale warning after 2 h 1 min', () => {
    renderCompactAt(121);
    expect(screen.getByRole('button', { name: uk.sync.stale })).toBeTruthy();
  });

  it('names the button by the never-run message', () => {
    renderCompactAt(null);
    expect(screen.getByRole('button', { name: uk.sync.never })).toBeTruthy();
  });

  it('opens a popover with the relative and the exact Kyiv time', async () => {
    const lastSuccessAt = renderCompactAt(3)!;
    const panel = await openCompact('Остання синхронізація: 3 хв тому');
    expect(panel.textContent).toContain('Остання синхронізація: 3 хв тому');
    expect(panel.textContent).toContain(formatDateTime(lastSuccessAt));
    expect(panel.textContent).toContain('14:02');
    expect(panel.querySelector('a')).toBeNull();
  });

  it('opens a popover with the stale warning and the troubleshooting link', async () => {
    const lastSuccessAt = renderCompactAt(121)!;
    const panel = await openCompact(uk.sync.stale);
    expect(panel.textContent).toContain(uk.sync.stale);
    expect(panel.textContent).toContain(formatDateTime(lastSuccessAt));
    const link = screen.getByRole('link', { name: uk.sync.whatToDo });
    expect(panel.contains(link)).toBe(true);
    expect(link.getAttribute('href')).toBe(`${REPO}nemaye-synkhronizatsiyi`);
  });

  it('opens a popover with the never-run message and the install link', async () => {
    renderCompactAt(null);
    const panel = await openCompact(uk.sync.never);
    expect(panel.textContent).toContain(uk.sync.never);
    const link = screen.getByRole('link', { name: uk.sync.howToInstall });
    expect(panel.contains(link)).toBe(true);
    expect(link.getAttribute('href')).toBe(`${REPO}vstanovlennya-skryptu`);
  });
});

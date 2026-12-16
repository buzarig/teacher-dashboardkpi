// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GroupsList } from '@/components/groups/groups-list';
import type { Breakpoint } from '@/lib/hooks/use-breakpoint';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

// The Group list: the table on medium and wide screens, cards with both actions on narrow ones
// (Requirements 26.2, 26.8).

const breakpoint = vi.hoisted(() => ({ value: 'wide' as Breakpoint | null }));
vi.mock('@/lib/hooks/use-breakpoint', () => ({ useBreakpoint: () => breakpoint.value }));

vi.mock('@/app/(app)/groups/actions', () => ({
  renameGroupAction: vi.fn(),
  previewGroupMergeAction: vi.fn(),
  mergeGroupsAction: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => {
  // Pointer capture and scrolling used by the select popup are missing in jsdom.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  breakpoint.value = 'wide';
});

const LONG_NAME = 'Комп’ютерні науки та інформаційні технології, група 21-Б (вечірня форма)';

const GROUPS = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'ІТ-21', studentCount: 21, formerNames: ['IT 21', 'ИТ-21'] },
  { id: '00000000-0000-4000-8000-000000000002', name: 'КН-31', studentCount: 0, formerNames: [] },
  { id: '00000000-0000-4000-8000-000000000003', name: LONG_NAME, studentCount: 1, formerNames: [] },
];
const GROUP_REFS = GROUPS.map(({ id, name }) => ({ id, name }));

function renderList() {
  return render(<GroupsList groups={GROUPS} groupRefs={GROUP_REFS} />);
}

describe('GroupsList on wide screens', () => {
  it('renders the named table region with the existing columns and no cards', async () => {
    renderList();
    await userEvent.click(screen.getByRole('button', { name: uk.groups.table }));

    const region = screen.getByRole('region', { name: uk.groups.list });
    const table = within(region).getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual([
      uk.groups.columns.name,
      uk.groups.columns.students,
      uk.groups.columns.formerNames,
      uk.groups.columns.actions,
    ]);

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(GROUPS.length);
    const first = within(rows[0]!).getAllByRole('cell');
    expect(first[0]!.textContent).toBe('ІТ-21');
    expect(first[1]!.textContent).toBe(formatNumber(21));
    expect(first[2]!.textContent).toBe('IT 21, ИТ-21');
    expect(within(rows[0]!).getByRole('button', { name: uk.groups.rename.open })).toBeTruthy();
    expect(within(rows[0]!).getByRole('button', { name: uk.groups.merge.open })).toBeTruthy();

    expect(screen.queryByRole('list')).toBeNull();
  });

  it('starts with cards and can switch layouts while the breakpoint is unknown', async () => {
    breakpoint.value = null;
    renderList();

    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: uk.groups.table }));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('list', { name: uk.groups.list })).toBeTruthy();
  });
});

describe('GroupsList on narrow screens', () => {
  it('shows each Group as a card with its name, count and former names, without a table', () => {
    breakpoint.value = 'narrow';
    renderList();

    expect(screen.queryByRole('table')).toBeNull();
    const items = within(screen.getByRole('list', { name: uk.groups.list })).getAllByRole('listitem');
    expect(items).toHaveLength(GROUPS.length);

    const [it21, kn31, long] = items;
    expect(within(it21!).getByText('ІТ-21')).toBeTruthy();
    expect(within(it21!).getByText(uk.groups.cardStudents(21, formatNumber(21)))).toBeTruthy();
    expect(within(it21!).getByText(uk.groups.cardFormerNames('IT 21, ИТ-21'))).toBeTruthy();

    expect(within(kn31!).getByText(uk.groups.cardStudents(0, formatNumber(0)))).toBeTruthy();
    expect(within(kn31!).queryByText(uk.groups.cardFormerNames(''), { exact: false })).toBeNull();

    // The complete name, never shortened.
    expect(within(long!).getByText(LONG_NAME)).toBeTruthy();
    expect(within(long!).getByText(uk.groups.cardStudents(1, formatNumber(1)))).toBeTruthy();

    for (const group of GROUPS) {
      const link = screen.getByRole('link', { name: uk.groups.openStudents(group.name) });
      expect(link.getAttribute('href')).toBe(`/students?group=${group.id}`);
    }
  });

  it('opens the rename dialog from a card with the keyboard', async () => {
    breakpoint.value = 'narrow';
    const user = userEvent.setup();
    renderList();

    const card = within(screen.getByRole('list', { name: uk.groups.list })).getAllByRole('listitem')[0]!;
    const rename = within(card).getByRole('button', { name: uk.groups.rename.open });
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(rename);
    await user.keyboard('{Enter}');

    expect(screen.getByRole('dialog', { name: uk.groups.rename.title('ІТ-21') })).toBeTruthy();
  });

  it('opens the Group Merge dialog from a card with the keyboard', async () => {
    breakpoint.value = 'narrow';
    const user = userEvent.setup();
    renderList();

    const card = within(screen.getByRole('list', { name: uk.groups.list })).getAllByRole('listitem')[0]!;
    const merge = within(card).getByRole('button', { name: uk.groups.merge.open });
    await user.tab();
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(merge);
    await user.keyboard('{Enter}');

    expect(screen.getByRole('dialog', { name: uk.groups.merge.title('ІТ-21') })).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createColumnHelper } from '@tanstack/react-table';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SortingState } from '@tanstack/react-table';
import { DataTable, type DataTableFeatures } from '@/components/data-table';
import type { StudentListRow } from '@/lib/domain/studentList';

const pushMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));

afterEach(() => {
  cleanup();
  pushMock.mockReset();
});

const helper = createColumnHelper<DataTableFeatures, StudentListRow>();
const columns = helper.columns([
  helper.accessor('fullName', { header: 'Name', sortFn: 'ukText' }),
  helper.accessor('groupName', { header: 'Group', sortFn: 'groupThenName' }),
  helper.accessor('latestSubmittedAt', {
    header: 'Latest',
    sortFn: 'timestamp',
    cell: (info) => info.getValue()?.toISOString() ?? '',
  }),
]);

const data: StudentListRow[] = [
  {
    id: 's1',
    fullName: 'Яковенко Ольга',
    groupId: 'g1',
    groupName: 'ІТ-21',
    submissionCount: 1,
    latestSubmittedAt: new Date('2026-11-01T08:00:00Z'),
  },
  {
    id: 's2',
    fullName: 'Бондар Іван',
    groupId: 'g2',
    groupName: 'КН-31',
    submissionCount: 0,
    latestSubmittedAt: null,
  },
  {
    id: 's3',
    fullName: 'Єрмак Ліна',
    groupId: 'g1',
    groupName: 'ІТ-21',
    submissionCount: 2,
    latestSubmittedAt: new Date('2026-12-01T08:00:00Z'),
  },
];

function renderTable() {
  render(
    <DataTable
      columns={columns}
      data={data}
      initialSorting={[{ id: 'fullName', desc: false }]}
      getRowHref={(row) => `/students/${row.id}`}
    />,
  );
}

/** First cell text of every body row, in display order. */
function names(): string[] {
  const [, body] = screen.getAllByRole('rowgroup');
  return within(body)
    .getAllByRole('row')
    .map((row) => within(row).getAllByRole('cell')[0].textContent ?? '');
}

const headerCell = (name: string) => screen.getByRole('columnheader', { name });

describe('DataTable', () => {
  it('applies the initial sorting in uk order and marks the column', () => {
    renderTable();
    expect(names()).toEqual(['Бондар Іван', 'Єрмак Ліна', 'Яковенко Ольга']);
    expect(headerCell('Name').getAttribute('aria-sort')).toBe('ascending');
    expect(headerCell('Group').getAttribute('aria-sort')).toBe('none');
  });

  it('renders sortable headers as buttons inside the header cells', () => {
    renderTable();
    for (const name of ['Name', 'Group', 'Latest']) {
      expect(within(headerCell(name)).getByRole('button', { name })).toBeTruthy();
    }
  });

  it('toggles the sort and aria-sort when a header is clicked', async () => {
    const user = userEvent.setup();
    renderTable();

    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(headerCell('Name').getAttribute('aria-sort')).toBe('descending');
    expect(names()).toEqual(['Яковенко Ольга', 'Єрмак Ліна', 'Бондар Іван']);

    await user.click(screen.getByRole('button', { name: 'Group' }));
    expect(headerCell('Name').getAttribute('aria-sort')).toBe('none');
    expect(headerCell('Group').getAttribute('aria-sort')).toBe('ascending');
    expect(names()).toEqual(['Єрмак Ліна', 'Яковенко Ольга', 'Бондар Іван']);
  });

  it('sorts the timestamp column ascending with no Submission last', async () => {
    const user = userEvent.setup();
    renderTable();

    // Non-text columns start descending; a second click sorts ascending.
    await user.click(screen.getByRole('button', { name: 'Latest' }));
    expect(headerCell('Latest').getAttribute('aria-sort')).toBe('descending');
    await user.click(screen.getByRole('button', { name: 'Latest' }));
    expect(headerCell('Latest').getAttribute('aria-sort')).toBe('ascending');
    expect(names()).toEqual(['Яковенко Ольга', 'Єрмак Ліна', 'Бондар Іван']);
  });

  it('navigates to the row when Enter is pressed on a focused row', async () => {
    const user = userEvent.setup();
    renderTable();
    const [, body] = screen.getAllByRole('rowgroup');
    const firstRow = within(body).getAllByRole('row')[0];
    expect(firstRow.getAttribute('tabindex')).toBe('0');

    firstRow.focus();
    await user.keyboard('{Enter}');
    expect(pushMock).toHaveBeenCalledExactlyOnceWith('/students/s2');
  });

  it('navigates to the row when it is clicked', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByText('Єрмак Ліна'));
    expect(pushMock).toHaveBeenCalledExactlyOnceWith('/students/s3');
  });

  it('renders the order of a controlled sorting and reports header clicks to its owner', async () => {
    const user = userEvent.setup();
    const onSortingChange = vi.fn<(sorting: SortingState) => void>();
    const { rerender } = render(
      <DataTable
        columns={columns}
        data={data}
        sorting={[{ id: 'fullName', desc: true }]}
        onSortingChange={onSortingChange}
        getRowHref={(row) => `/students/${row.id}`}
      />,
    );
    expect(names()).toEqual(['Яковенко Ольга', 'Єрмак Ліна', 'Бондар Іван']);
    expect(headerCell('Name').getAttribute('aria-sort')).toBe('descending');

    await user.click(screen.getByRole('button', { name: 'Group' }));
    expect(onSortingChange).toHaveBeenCalledExactlyOnceWith([{ id: 'groupName', desc: false }]);
    // The owner has not applied the change yet, so the order stays.
    expect(names()).toEqual(['Яковенко Ольга', 'Єрмак Ліна', 'Бондар Іван']);

    rerender(
      <DataTable
        columns={columns}
        data={data}
        sorting={[{ id: 'groupName', desc: false }]}
        onSortingChange={onSortingChange}
        getRowHref={(row) => `/students/${row.id}`}
      />,
    );
    expect(names()).toEqual(['Єрмак Ліна', 'Яковенко Ольга', 'Бондар Іван']);
    expect(headerCell('Group').getAttribute('aria-sort')).toBe('ascending');
  });
});

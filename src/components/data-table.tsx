'use client';

import type { KeyboardEvent, MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  type ColumnDef,
  type RowData,
  type SortFn,
  type SortingState,
  type TableFeatures,
  type Updater,
  createSortedRowModel,
  functionalUpdate,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  compareGroupThenName,
  compareTimestampNullsLast,
  compareUkText,
} from '@/lib/domain/studentList';
import type { StaggerContainerProps, StaggerItemProps } from '@/lib/hooks/use-entrance-stagger';

type AnyRowSortFn = SortFn<TableFeatures, RowData>;

/** Ukrainian collation on the column's text value. */
const ukText: AnyRowSortFn = (a, b, colId) =>
  compareUkText(a.getValue<string>(colId), b.getValue<string>(colId));

/** Ukrainian collation on the Group column, then on the `fullName` column. */
const groupThenName: AnyRowSortFn = (a, b, colId) =>
  compareGroupThenName(
    { groupName: a.getValue<string>(colId), fullName: a.getValue<string>('fullName') },
    { groupName: b.getValue<string>(colId), fullName: b.getValue<string>('fullName') },
  );

/** Numeric on epoch ms; a null timestamp sorts after every value. */
const timestamp: AnyRowSortFn = (a, b, colId) =>
  compareTimestampNullsLast(a.getValue<Date | null>(colId), b.getValue<Date | null>(colId));

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { ukText, groupThenName, timestamp },
});

export type DataTableFeatures = typeof features;

type DataTableProps<TData extends RowData> = {
  // Columns carry different value types; the table library types such arrays the same way.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<DataTableFeatures, TData, any>[];
  data: TData[];
  /** Sorting of an uncontrolled table; ignored when `sorting` is given. */
  initialSorting?: SortingState;
  /** Sorting of a controlled table; the owner keeps it in step through `onSortingChange`. */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  getRowHref: (row: TData) => string;
  /** Accessible name of the table's scrollable region. */
  label?: string;
  /** First-render stagger of the body rows (`useEntranceStagger`). */
  stagger?: {
    containerProps: StaggerContainerProps;
    itemProps: (index: number) => StaggerItemProps;
  };
};

const sortIcons = { asc: ArrowUpIcon, desc: ArrowDownIcon } as const;
const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

/** Sortable table whose rows open a page (design 10.4). Filtering happens before `data`. */
export function DataTable<TData extends RowData>({
  columns,
  data,
  initialSorting,
  sorting,
  onSortingChange,
  getRowHref,
  label,
  stagger,
}: DataTableProps<TData>) {
  const router = useRouter();
  const table = useTable({
    features,
    columns,
    data,
    initialState: { sorting: initialSorting ?? [] },
    ...(sorting !== undefined && {
      state: { sorting },
      onSortingChange: (updater: Updater<SortingState>) =>
        onSortingChange?.(functionalUpdate(updater, sorting)),
    }),
  });

  function onRowClick(event: MouseEvent<HTMLTableRowElement>, href: string) {
    // A link inside the row navigates on its own.
    if ((event.target as HTMLElement).closest('a')) return;
    router.push(href);
  }

  function onRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, href: string) {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
    event.preventDefault();
    router.push(href);
  }

  // The Table primitive wraps the table in an `overflow-x-auto` container.
  return (
    <Table label={label}>
      <TableHeader>
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id} className="bg-muted hover:bg-muted">
            {headerGroup.headers.map((header) => {
              if (header.isPlaceholder) return <TableHead key={header.id} />;
              const content = <table.FlexRender header={header} />;
              if (!header.column.getCanSort()) {
                return <TableHead key={header.id}>{content}</TableHead>;
              }
              const sorted = header.column.getIsSorted();
              const SortIcon = sorted ? sortIcons[sorted] : ArrowUpDownIcon;
              return (
                <TableHead key={header.id} aria-sort={sorted ? ariaSort[sorted] : 'none'}>
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    className="-mx-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {content}
                    <SortIcon
                      aria-hidden="true"
                      className={sorted ? 'size-4' : 'size-4 text-muted-foreground'}
                    />
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody {...stagger?.containerProps}>
        {table.getRowModel().rows.map((row, index) => {
          const href = getRowHref(row.original);
          return (
            <TableRow
              key={href}
              data-item-key={href}
              {...stagger?.itemProps(index)}
              tabIndex={0}
              onClick={(event) => onRowClick(event, href)}
              onKeyDown={(event) => onRowKeyDown(event, href)}
              className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              {row.getAllCells().map((cell) => (
                <TableCell key={cell.id}>
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

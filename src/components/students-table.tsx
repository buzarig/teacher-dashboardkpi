'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createColumnHelper, type SortingState } from '@tanstack/react-table';
import { SearchIcon, SearchXIcon, UsersIcon } from 'lucide-react';
import { DataTable, type DataTableFeatures } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { StudentCards } from '@/components/student-cards';
import { StudentSortSelect } from '@/components/student-sort-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { filterStudents, type StudentListRow } from '@/lib/domain/studentList';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useBreakpoint } from '@/lib/hooks/use-breakpoint';
import { useEntranceStagger } from '@/lib/hooks/use-entrance-stagger';
import { uk } from '@/messages/uk';

/** Delay before the search and Group filter are written to the URL (design 10.4). */
const URL_UPDATE_DELAY_MS = 200;

/** Select value of «Усі групи»; Group IDs are UUIDs, so it never collides. */
const ALL_GROUPS = 'all';

/** Full name in Ukrainian alphabetical order (Requirement 12.4). */
const DEFAULT_SORTING: SortingState = [{ id: 'fullName', desc: false }];

const helper = createColumnHelper<DataTableFeatures, StudentListRow>();

const columns = helper.columns([
  helper.accessor('fullName', {
    header: uk.students.columns.fullName,
    sortFn: 'ukText',
    cell: ({ row }) => {
      const student = row.original;
      // Names wrap instead of being cut, breaking inside a word only when it alone is too wide.
      return (
        <div className="flex flex-col gap-0.5 whitespace-normal">
          <Link
            href={`/students/${student.id}`}
            className="rounded-sm font-medium wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {student.fullName}
          </Link>
        </div>
      );
    },
  }),
  helper.accessor('groupName', {
    header: uk.students.columns.group,
    sortFn: 'groupThenName',
  }),
  helper.accessor('submissionCount', {
    header: uk.students.columns.submissions,
    enableSorting: false,
    cell: (info) => <span className="tabular-nums">{formatNumber(info.getValue())}</span>,
  }),
  // No Submission → undefined, so such Students stay last in both directions.
  helper.accessor((row) => row.latestSubmittedAt ?? undefined, {
    id: 'latestSubmittedAt',
    header: uk.students.columns.latestSubmission,
    sortFn: 'timestamp',
    sortUndefined: 'last',
    cell: (info) => {
      const value = info.getValue();
      if (value === undefined) return <span className="text-muted-foreground">—</span>;
      return (
        <time dateTime={value.toISOString()} className="tabular-nums">
          {formatDateTime(value)}
        </time>
      );
    },
  }),
]);

const getRowHref = (row: StudentListRow) => `/students/${row.id}`;

type StudentsTableProps = {
  students: StudentListRow[];
  groups: { id: string; name: string }[];
};

/**
 * The Student list (design 10.3 `/students`, 7.3): search, Group filter and sorting, shown as the
 * sortable table on medium and wide screens and as cards with a sort select on narrow ones. The
 * state lives here, so it survives a breakpoint change.
 */
export function StudentsTable({ students, groups }: StudentsTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchId = useId();
  const groupId = useId();

  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [group, setGroup] = useState(() => searchParams.get('group') ?? '');
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORTING);
  const breakpoint = useBreakpoint();
  const stagger = useEntranceStagger(JSON.stringify([q, group, sorting]));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /** Writes the filter to the URL so it survives opening a Dossier and coming back. */
  function update(next: { q: string; group: string }) {
    setQ(next.q);
    setGroup(next.group);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const params = new URLSearchParams();
      if (next.q) params.set('q', next.q);
      if (next.group) params.set('group', next.group);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }, URL_UPDATE_DELAY_MS);
  }

  const filtered = useMemo(
    () => filterStudents(students, { q, groupId: group || null }),
    [students, q, group],
  );

  if (students.length === 0) {
    return (
      <EmptyState
        icon={UsersIcon}
        text={uk.students.empty.noStudents}
        link={{ href: '/forms', label: uk.students.empty.connectForm }}
      />
    );
  }

  // While the breakpoint is unknown (server render, hydration) both layouts render and CSS shows one.
  const showTable = breakpoint !== 'narrow';
  const showCards = breakpoint === null || breakpoint === 'narrow';

  return (
    <div className="flex flex-col gap-4">
      {/* On narrow screens the filter bar sticks below the top bar while the cards scroll. */}
      <div
        data-sticky-filter
        className="flex flex-wrap items-end gap-3 max-sm:sticky max-sm:top-14 max-sm:z-30 max-sm:-mx-4 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2 max-sm:border-b max-sm:bg-background max-sm:px-4 max-sm:py-2"
      >
        <div className="relative w-full max-w-sm max-sm:col-span-2 max-sm:max-w-none">
          <Label htmlFor={searchId} className="sr-only">
            {uk.students.searchLabel}
          </Label>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            value={q}
            placeholder={uk.students.searchPlaceholder}
            onChange={(event) => update({ q: event.target.value, group })}
            className="pl-9"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={groupId} className="max-sm:sr-only">
            {uk.students.groupLabel}
          </Label>
          <Select
            value={group || ALL_GROUPS}
            onValueChange={(value) => update({ q, group: value === ALL_GROUPS ? '' : value })}
          >
            <SelectTrigger id={groupId} className="w-56 max-w-full max-sm:w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_GROUPS}>{uk.students.allGroups}</SelectItem>
              {groups.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {breakpoint !== 'medium' && breakpoint !== 'wide' ? (
          <StudentSortSelect sorting={sorting} onSortingChange={setSorting} className="sm:hidden" />
        ) : null}
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
        {uk.students.count(filtered.length, formatNumber(filtered.length))}
      </p>
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
          <SearchXIcon aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="text-muted-foreground">{uk.students.empty.noResults}</p>
          <Button type="button" variant="outline" onClick={() => update({ q: '', group: '' })}>
            {uk.students.empty.resetFilters}
          </Button>
        </div>
      ) : (
        <>
          {showTable ? (
            <div className="max-sm:hidden">
              <DataTable
                columns={columns}
                data={filtered}
                sorting={sorting}
                onSortingChange={setSorting}
                getRowHref={getRowHref}
                label={uk.students.listLabel}
                stagger={stagger}
              />
            </div>
          ) : null}
          {showCards ? (
            <div className="sm:hidden">
              <StudentCards students={filtered} sorting={sorting} stagger={stagger} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

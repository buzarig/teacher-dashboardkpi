'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRightIcon, LayoutGridIcon, ListIcon, UsersIcon } from 'lucide-react';
import { PaperArt } from '@/components/paper-art';
import { PageHeader } from '@/components/page-header';
import { GroupMergeDialog } from '@/components/groups/group-merge-dialog';
import { RenameGroupDialog } from '@/components/groups/rename-group-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber } from '@/lib/format';
import { useBreakpoint } from '@/lib/hooks/use-breakpoint';
import { useEntranceStagger } from '@/lib/hooks/use-entrance-stagger';
import type { GroupRef, GroupWithCount } from '@/lib/services/groups';
import { uk } from '@/messages/uk';

/** The Group list has no search, filter or sort, so the stagger is never ended early. */
const STAGGER_RESET_KEY = 'groups';

type GroupsListProps = {
  groups: GroupWithCount[];
  /** Every Group, for the rename conflict and the Group Merge target. */
  groupRefs: GroupRef[];
};

export function GroupsList({ groups, groupRefs }: GroupsListProps) {
  const breakpoint = useBreakpoint();
  const stagger = useEntranceStagger(STAGGER_RESET_KEY);

  const [grid, setGrid] = useState(true);
  const showTable = !grid && breakpoint !== 'narrow';
  const showCards = grid || breakpoint === null || breakpoint === 'narrow';

  return (
    <>
      <PageHeader
        title={uk.groups.title}
        actions={breakpoint !== 'narrow' && (
          <div className="view-switch max-sm:hidden" data-grid={grid}>
            <button type="button" aria-pressed={grid} onClick={() => setGrid(true)}>
              <LayoutGridIcon size={16} aria-hidden="true" />{uk.groups.grid}
            </button>
            <button type="button" aria-pressed={!grid} onClick={() => setGrid(false)}>
              <ListIcon size={17} aria-hidden="true" />{uk.groups.table}
            </button>
          </div>
        )}
      />
      {showTable ? (
        <div className="max-sm:hidden animate-enter">
          <Table label={uk.groups.list}>
            <TableHeader>
              <TableRow className="bg-muted hover:bg-muted">
                <TableHead>{uk.groups.columns.name}</TableHead>
                <TableHead className="text-right">{uk.groups.columns.students}</TableHead>
                <TableHead>{uk.groups.columns.formerNames}</TableHead>
                <TableHead>
                  <span className="sr-only">{uk.groups.columns.actions}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody {...stagger.containerProps}>
              {groups.map((group, index) => {
                const ref = { id: group.id, name: group.name };
                return (
                  <TableRow key={group.id} {...stagger.itemProps(index)}>
                    <TableCell className="font-medium break-words whitespace-normal">
                      <Link className="hover:underline" href={`/students?group=${group.id}`}>{group.name}</Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(group.studentCount)}</TableCell>
                    <TableCell className="break-words whitespace-normal text-muted-foreground">
                      {group.formerNames.join(', ')}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <RenameGroupDialog group={ref} groups={groupRefs} />
                        <GroupMergeDialog source={ref} groups={groupRefs} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {showCards ? (
        <div className={grid ? 'animate-enter' : 'sm:hidden'}>
          <GroupCards groups={groups} groupRefs={groupRefs} stagger={stagger} />
        </div>
      ) : null}
    </>
  );
}

type GroupCardsProps = GroupsListProps & {
  stagger: ReturnType<typeof useEntranceStagger>;
};

/** Each group links to its filtered directory. The editing controls stay outside the link. */
function GroupCards({ groups, groupRefs, stagger }: GroupCardsProps) {
  return (
    <ul aria-label={uk.groups.list} {...stagger.containerProps} className="group-grid">
      {groups.map((group, index) => {
        const ref = { id: group.id, name: group.name };
        return (
          <li
            key={group.id}
            {...stagger.itemProps(index)}
            className="group-card"
            data-paper={index % 3}
          >
            <Link href={`/students?group=${group.id}`} aria-label={uk.groups.openStudents(group.name)}>
              <PaperArt variant={index} />
              <span className="group-name">{group.name}</span>
              <span className="group-size">
                <UsersIcon size={16} aria-hidden="true" />
                {uk.groups.cardStudents(group.studentCount, formatNumber(group.studentCount))}
              </span>
              <ArrowUpRightIcon className="group-open" aria-hidden="true" />
            </Link>
            {group.formerNames.length > 0 ? (
              <p className="px-5 pt-3 text-sm wrap-anywhere text-muted-foreground">
                {uk.groups.cardFormerNames(group.formerNames.join(', '))}
              </p>
            ) : null}
            <div className="group-actions">
              <RenameGroupDialog group={ref} groups={groupRefs} />
              <GroupMergeDialog source={ref} groups={groupRefs} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

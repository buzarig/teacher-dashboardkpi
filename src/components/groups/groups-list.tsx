'use client';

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

/**
 * The Group list (design 7.3): the table on medium and wide screens, cards with the rename and
 * Group Merge actions on narrow ones (Requirement 26.2).
 */
export function GroupsList({ groups, groupRefs }: GroupsListProps) {
  const breakpoint = useBreakpoint();
  const stagger = useEntranceStagger(STAGGER_RESET_KEY);

  // While the breakpoint is unknown (server render, hydration) both layouts render and CSS shows one.
  const showTable = breakpoint !== 'narrow';
  const showCards = breakpoint === null || breakpoint === 'narrow';

  return (
    <>
      {showTable ? (
        <div className="max-sm:hidden">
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
                    <TableCell className="font-medium break-words whitespace-normal">{group.name}</TableCell>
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
        <div className="sm:hidden">
          <GroupCards groups={groups} groupRefs={groupRefs} stagger={stagger} />
        </div>
      ) : null}
    </>
  );
}

type GroupCardsProps = GroupsListProps & {
  stagger: ReturnType<typeof useEntranceStagger>;
};

/** The Group list on narrow screens. Cards are not links: there is no Group page. */
function GroupCards({ groups, groupRefs, stagger }: GroupCardsProps) {
  return (
    <ul aria-label={uk.groups.list} {...stagger.containerProps} className="flex flex-col gap-3">
      {groups.map((group, index) => {
        const ref = { id: group.id, name: group.name };
        return (
          <li
            key={group.id}
            {...stagger.itemProps(index)}
            className="flex flex-col gap-1 rounded-lg border bg-card p-4"
          >
            <p className="font-medium wrap-anywhere">{group.name}</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {uk.groups.cardStudents(group.studentCount, formatNumber(group.studentCount))}
            </p>
            {group.formerNames.length > 0 ? (
              <p className="text-sm text-muted-foreground wrap-anywhere">
                {uk.groups.cardFormerNames(group.formerNames.join(', '))}
              </p>
            ) : null}
            {/* The dialogs render their own trigger buttons; both stretch to equal widths. */}
            <div className="mt-2 grid grid-cols-2 gap-2 [&>button]:w-full">
              <RenameGroupDialog group={ref} groups={groupRefs} />
              <GroupMergeDialog source={ref} groups={groupRefs} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

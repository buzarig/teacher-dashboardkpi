import { UsersRoundIcon } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { GroupsList } from '@/components/groups/groups-list';
import { PageHeader } from '@/components/page-header';
import { requireSession } from '@/lib/auth/dal';
import { listGroupsWithCounts } from '@/lib/services/groups';
import { uk } from '@/messages/uk';

/**
 * The Groups with their Student counts, 0 included, and former names, each with rename and
 * Group Merge (design 10.3 `/groups`, Requirement 11).
 */
export default async function GroupsPage() {
  await requireSession();
  const groups = await listGroupsWithCounts();
  const groupRefs = groups.map(({ id, name }) => ({ id, name }));

  return (
    <>
      {groups.length === 0 ? (
        <>
          <PageHeader title={uk.groups.title} />
          <EmptyState icon={UsersRoundIcon} text={uk.groups.empty} />
        </>
      ) : (
        <GroupsList groups={groups} groupRefs={groupRefs} />
      )}
    </>
  );
}

import { UsersRoundIcon } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/page-layout';
import { GroupsList } from '@/components/groups/groups-list';
import { requireSession } from '@/lib/auth/dal';
import { listGroupsWithCounts } from '@/lib/services/groups';
import { uk } from '@/messages/uk';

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

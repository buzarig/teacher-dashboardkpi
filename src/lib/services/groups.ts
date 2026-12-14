import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, type Tx } from '@/lib/db/client';
import { groupAliases, groups, studentAliases, students } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { displayText, normalizeGroup, ukCollator } from '@/lib/domain/normalize';
import { recomputeDisplayNames } from '@/lib/services/displayNames';
import { mergeStudents } from '@/lib/services/merge';

export type GroupRef = { id: string; name: string };

export type GroupWithCount = GroupRef & {
  studentCount: number;
  /** Former names: as typed, or the normalized key when that is unknown. */
  formerNames: string[];
};

export type GroupErrorCode = 'groups.errors.sameGroup' | 'stale';

/** A refused Group Merge or rename. `code` is the dictionary key of the message to show. */
export class GroupError extends Error {
  readonly code: GroupErrorCode;

  constructor(code: GroupErrorCode) {
    super(code);
    this.name = 'GroupError';
    this.code = code;
  }
}

export type RenameGroupResult = { ok: true } | { ok: false; code: 'empty' | 'conflict'; conflictGroup?: GroupRef };

/**
 * Every Group with its number of Students, 0 included (Requirement 11.9), and its former names,
 * in Ukrainian order.
 */
export async function listGroupsWithCounts(): Promise<GroupWithCount[]> {
  const [groupRows, aliasRows] = await Promise.all([
    db
      .select({ id: groups.id, name: groups.name, studentCount: count(students.id) })
      .from(groups)
      .leftJoin(students, eq(students.groupId, groups.id))
      .groupBy(groups.id),
    db
      .select({
        groupId: groupAliases.groupId,
        displayName: groupAliases.displayName,
        normalizedName: groupAliases.normalizedName,
      })
      .from(groupAliases),
  ]);

  const formerNames = new Map<string, string[]>();
  for (const alias of aliasRows) {
    const names = formerNames.get(alias.groupId) ?? [];
    names.push(alias.displayName ?? alias.normalizedName);
    formerNames.set(alias.groupId, names);
  }

  return groupRows
    .map((group) => ({
      ...group,
      formerNames: (formerNames.get(group.id) ?? []).sort((a, b) => ukCollator.compare(a, b)),
    }))
    .sort((a, b) => ukCollator.compare(a.name, b.name));
}

async function loadGroup(tx: Tx, groupId: string) {
  const [group] = await tx
    .select({ id: groups.id, name: groups.name, normalizedName: groups.normalizedName })
    .from(groups)
    .where(eq(groups.id, groupId));
  if (group === undefined) throw new GroupError('stale');
  return group;
}

/**
 * Renames a Group (Requirements 11.4–11.5, 9.2). The previous name becomes an Alias of the Group
 * unless only its spelling changes and the normalized name stays the same. A name that belongs to
 * another Group, as its name or an Alias, is refused as a `conflict` with that Group, so the
 * Teacher can merge into it instead. Must run under the identity lock.
 */
export async function renameGroup(tx: Tx, groupId: string, newName: string): Promise<RenameGroupResult> {
  const display = displayText(newName);
  const key = normalizeGroup(display);
  if (key === '') return { ok: false, code: 'empty' };

  const group = await loadGroup(tx, groupId);

  if (key === group.normalizedName) {
    await tx.update(groups).set({ name: display }).where(eq(groups.id, groupId));
    return { ok: true };
  }

  const [owner] = await tx
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(and(eq(groups.normalizedName, key), ne(groups.id, groupId)));
  if (owner !== undefined) return { ok: false, code: 'conflict', conflictGroup: owner };

  const [alias] = await tx
    .select({ groupId: groupAliases.groupId, groupName: groups.name })
    .from(groupAliases)
    .innerJoin(groups, eq(groups.id, groupAliases.groupId))
    .where(eq(groupAliases.normalizedName, key));
  if (alias !== undefined && alias.groupId !== groupId) {
    return { ok: false, code: 'conflict', conflictGroup: { id: alias.groupId, name: alias.groupName } };
  }
  // Renaming back to a former name: that name is the Group's own again, not an Alias (9.7).
  if (alias !== undefined) await tx.delete(groupAliases).where(eq(groupAliases.normalizedName, key));

  await tx.insert(groupAliases).values({
    normalizedName: group.normalizedName,
    groupId,
    displayName: group.name,
  });
  await tx.update(groups).set({ name: display, normalizedName: key }).where(eq(groups.id, groupId));
  return { ok: true };
}

async function loadGroupRefs(source: string, target: string): Promise<{ source: GroupRef; target: GroupRef }> {
  const rows = await db
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(inArray(groups.id, [source, target]));
  const sourceRef = rows.find((row) => row.id === source);
  const targetRef = rows.find((row) => row.id === target);
  if (sourceRef === undefined || targetRef === undefined) throw new GroupError('stale');
  return { source: sourceRef, target: targetRef };
}

/**
 * The numbers for the Group Merge confirmation (Requirement 11.8): both Groups, how many Students
 * move, and how many of them are merged automatically because their identity in the target Group
 * is a Student's own key or a Student Alias there. Read-only; it does not take the identity lock.
 */
export async function previewGroupMerge(
  sourceGroupId: string,
  targetGroupId: string,
): Promise<{ source: GroupRef; target: GroupRef; studentsMoved: number; studentsAutoMerged: number }> {
  if (sourceGroupId === targetGroupId) throw new GroupError('groups.errors.sameGroup');

  const { source, target } = await loadGroupRefs(sourceGroupId, targetGroupId);
  const [movedStudents, ownKeys, aliasRows] = await Promise.all([
    db
      .select({ id: students.id, normalizedName: students.normalizedName })
      .from(students)
      .where(eq(students.groupId, sourceGroupId)),
    db.select({ normalizedName: students.normalizedName }).from(students).where(eq(students.groupId, targetGroupId)),
    db
      .select({ normalizedName: studentAliases.normalizedName, studentId: studentAliases.studentId })
      .from(studentAliases)
      .where(eq(studentAliases.groupId, targetGroupId)),
  ]);

  const owned = new Set(ownKeys.map((row) => row.normalizedName));
  const aliasOwners = new Map(aliasRows.map((row) => [row.normalizedName, row.studentId]));
  // A Student that owns the Alias itself is moved, not merged.
  const studentsAutoMerged = movedStudents.filter((student) => {
    const aliasOwner = aliasOwners.get(student.normalizedName);
    return owned.has(student.normalizedName) || (aliasOwner !== undefined && aliasOwner !== student.id);
  }).length;
  return { source, target, studentsMoved: movedStudents.length, studentsAutoMerged };
}

/** The Student who owns the identity (group, key): by own key first, then by a Student Alias. */
async function findOwner(tx: Tx, groupId: string, key: string): Promise<string | undefined> {
  const [own] = await tx
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.groupId, groupId), eq(students.normalizedName, key)));
  if (own !== undefined) return own.id;

  const [alias] = await tx
    .select({ studentId: studentAliases.studentId })
    .from(studentAliases)
    .where(and(eq(studentAliases.groupId, groupId), eq(studentAliases.normalizedName, key)));
  return alias?.studentId;
}

/**
 * Merges the source Group into the target Group (Requirements 11.6–11.7, 9.3). Students move to
 * the target; a Student whose identity in the target already has an owner is merged into that
 * owner. The source's Student Aliases follow unless their key is already taken in the target
 * (the target wins), its Group Aliases move, its own name becomes an Alias of the target, and the
 * source Group is removed. The displayed full names of the moved Students and of the owners are
 * recomputed. Must run under the identity lock.
 */
export async function mergeGroups(tx: Tx, sourceGroupId: string, targetGroupId: string): Promise<void> {
  if (sourceGroupId === targetGroupId) throw new GroupError('groups.errors.sameGroup');

  const source = await loadGroup(tx, sourceGroupId);
  await loadGroup(tx, targetGroupId);

  // 1. Students: merge into the owner of the same identity in the target, or move.
  const movedStudents = await tx
    .select({ id: students.id, normalizedName: students.normalizedName })
    .from(students)
    .where(eq(students.groupId, sourceGroupId))
    .orderBy(asc(students.id));
  const recomputed = movedStudents.map((student) => student.id);
  for (const student of movedStudents) {
    const owner = await findOwner(tx, targetGroupId, student.normalizedName);
    if (owner !== undefined && owner !== student.id) {
      await mergeStudents(tx, student.id, owner);
      recomputed.push(owner);
      continue;
    }
    if (owner === student.id) {
      // The Student already owns this identity through an Alias; it becomes the own key (9.7).
      await tx
        .delete(studentAliases)
        .where(and(eq(studentAliases.groupId, targetGroupId), eq(studentAliases.normalizedName, student.normalizedName)));
    }
    await tx.update(students).set({ groupId: targetGroupId }).where(eq(students.id, student.id));
  }

  // 2. Student Aliases of the source: the target wins where the key is already taken there.
  await tx.delete(studentAliases).where(
    and(
      eq(studentAliases.groupId, sourceGroupId),
      sql`(exists (
        select 1 from ${students} as owner
        where owner.group_id = ${targetGroupId} and owner.normalized_name = ${studentAliases.normalizedName}
      ) or exists (
        select 1 from ${studentAliases} as taken
        where taken.group_id = ${targetGroupId} and taken.normalized_name = ${studentAliases.normalizedName}
      ))`,
    ),
  );
  await tx.update(studentAliases).set({ groupId: targetGroupId }).where(eq(studentAliases.groupId, sourceGroupId));

  // 3. Group Aliases keep their display_name; the source's own name becomes one.
  await tx.update(groupAliases).set({ groupId: targetGroupId }).where(eq(groupAliases.groupId, sourceGroupId));
  await tx.insert(groupAliases).values({
    normalizedName: source.normalizedName,
    groupId: targetGroupId,
    displayName: source.name,
  });

  // The moved Submissions' Group keys now resolve to the target, so they can supply the displayed
  // full names of the moved Students and of the owners they were merged into. Merged Students no
  // longer exist and are skipped.
  await recomputeDisplayNames(tx, recomputed);

  // 4. No Students or Alias rows refer to the source any more.
  await tx.delete(groups).where(eq(groups.id, sourceGroupId));
}

/** Renames a Group under the identity lock. */
export async function renameGroupLocked(groupId: string, newName: string): Promise<RenameGroupResult> {
  return withIdentityLock((tx) => renameGroup(tx, groupId, newName));
}

/** Merges the source Group into the target Group under the identity lock. */
export async function mergeGroupsLocked(sourceGroupId: string, targetGroupId: string): Promise<void> {
  await withIdentityLock((tx) => mergeGroups(tx, sourceGroupId, targetGroupId));
}

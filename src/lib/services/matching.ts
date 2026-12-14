import { and, asc, eq, inArray, notExists, sql } from 'drizzle-orm';
import type { Tx } from '@/lib/db/client';
import {
  forms,
  groupAliases,
  groups,
  studentAliases,
  students,
  submissions,
  teacherNotes,
} from '@/lib/db/schema';
import { readIdentity, type IdentityRead } from '@/lib/domain/identity';
import { normalizeName } from '@/lib/domain/normalize';
import { recomputeDisplayNames } from '@/lib/services/displayNames';

/** What the resolver needs of a read identity: the keys and the display texts to create rows with. */
type ResolvableIdentity = Pick<
  Extract<IdentityRead, { ok: true }>,
  'nameKey' | 'baseNameDisplay' | 'groupKey' | 'groupDisplay'
>;

type ResolveOptions = { isSeed?: boolean };

type ResolveStudentOptions = ResolveOptions & {
  /** Also find a Student of the Group whose displayed full name normalizes to the identity key. */
  matchDisplayName?: boolean;
};

/**
 * Resolves read identities to Groups and Students within one transaction, applying Aliases and
 * creating rows when nothing matches. Lookups and creations are cached for the life of the
 * resolver, so a batch costs one query per distinct key. Create one per transaction, and only
 * inside the identity lock: the resolver relies on it to keep keys unique and Aliases disjoint.
 * It reads Aliases but never creates them.
 */
export class IdentityResolver {
  private readonly groupIds = new Map<string, string>();
  private readonly studentIds = new Map<string, string>();

  constructor(private readonly tx: Tx) {}

  /** group_aliases → groups → create (display name = groupDisplay). */
  async resolveGroup(groupKey: string, groupDisplay: string, opts?: ResolveOptions): Promise<string> {
    const cached = this.groupIds.get(groupKey);
    if (cached !== undefined) return cached;

    const groupId =
      (await this.findGroupAlias(groupKey)) ??
      (await this.findGroup(groupKey)) ??
      (await this.createGroup(groupKey, groupDisplay, opts?.isSeed ?? false));

    this.groupIds.set(groupKey, groupId);
    return groupId;
  }

  /**
   * Group → own key (groupId, nameKey) in students → student_aliases → only with
   * `matchDisplayName`: a Student of the Group whose displayed full name normalizes to the key →
   * create (full name = base).
   */
  async resolveStudent(
    identity: ResolvableIdentity,
    opts?: ResolveStudentOptions,
  ): Promise<{ studentId: string; created: boolean }> {
    const isSeed = opts?.isSeed ?? false;
    const groupId = await this.resolveGroup(identity.groupKey, identity.groupDisplay, { isSeed });
    const key = `${groupId}\u0000${identity.nameKey}`;

    const cached = this.studentIds.get(key);
    if (cached !== undefined) return { studentId: cached, created: false };

    let created = false;
    let studentId =
      (await this.findStudent(groupId, identity.nameKey)) ??
      (await this.findStudentAlias(groupId, identity.nameKey));
    if (studentId === null && opts?.matchDisplayName === true) {
      // Not cached: a lookup without the option must not find a Student by its displayed name.
      const byDisplayName = await this.findStudentByDisplayName(groupId, identity.nameKey);
      if (byDisplayName !== null) return { studentId: byDisplayName, created: false };
    }
    if (studentId === null) {
      studentId = await this.createStudent(groupId, identity, isSeed);
      created = true;
    }

    this.studentIds.set(key, studentId);
    return { studentId, created };
  }

  private async findGroupAlias(groupKey: string): Promise<string | null> {
    const [row] = await this.tx
      .select({ groupId: groupAliases.groupId })
      .from(groupAliases)
      .where(eq(groupAliases.normalizedName, groupKey));
    return row?.groupId ?? null;
  }

  private async findGroup(groupKey: string): Promise<string | null> {
    const [row] = await this.tx
      .select({ id: groups.id })
      .from(groups)
      .where(eq(groups.normalizedName, groupKey));
    return row?.id ?? null;
  }

  private async createGroup(groupKey: string, groupDisplay: string, isSeed: boolean): Promise<string> {
    const [row] = await this.tx
      .insert(groups)
      .values({ name: groupDisplay, normalizedName: groupKey, isSeed })
      .returning({ id: groups.id });
    return row.id;
  }

  private async findStudent(groupId: string, nameKey: string): Promise<string | null> {
    const [row] = await this.tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.groupId, groupId), eq(students.normalizedName, nameKey)));
    return row?.id ?? null;
  }

  private async findStudentAlias(groupId: string, nameKey: string): Promise<string | null> {
    const [row] = await this.tx
      .select({ studentId: studentAliases.studentId })
      .from(studentAliases)
      .where(and(eq(studentAliases.groupId, groupId), eq(studentAliases.normalizedName, nameKey)));
    return row?.studentId ?? null;
  }

  /**
   * The first Student of the Group, oldest first, whose displayed full name normalizes to the key.
   * Two such Students can exist only across single-mode and split-mode Forms; the oldest wins so
   * the result is deterministic. The comparison uses the shared normalizer in application code;
   * a Group has tens of Students.
   */
  private async findStudentByDisplayName(groupId: string, nameKey: string): Promise<string | null> {
    const rows = await this.tx
      .select({ id: students.id, fullName: students.fullName })
      .from(students)
      .where(eq(students.groupId, groupId))
      .orderBy(asc(students.createdAt), asc(students.id));
    return rows.find((row) => normalizeName(row.fullName) === nameKey)?.id ?? null;
  }

  /**
   * A new Student's full name and base full name are both the base name of the identity; a
   * patronymic is added only by recomputeDisplayNames.
   */
  private async createStudent(groupId: string, identity: ResolvableIdentity, isSeed: boolean): Promise<string> {
    const [row] = await this.tx
      .insert(students)
      .values({
        fullName: identity.baseNameDisplay,
        baseFullName: identity.baseNameDisplay,
        normalizedName: identity.nameKey,
        groupId,
        isSeed,
      })
      .returning({ id: students.id });
    return row.id;
  }
}

export type RematchResult = {
  total: number;
  matched: number;
  unmatched: number;
  keptManual: number;
  removedStudents: number;
};

/**
 * `full` matches every Submission again; `displayNames` keeps every assignment and only recomputes
 * the displayed full names of the Form's Students (a change of the patronymic question alone).
 */
export type RematchScope = 'full' | 'displayNames';

type SubmissionAssignment = {
  id: string;
  studentId: string | null;
  assignment: 'auto' | 'manual' | null;
  unmatchedReason: 'identity_fields_unset' | 'identity_answer_empty' | null;
};

/** Bulk updates are sent in chunks of this many rows. */
const REMATCH_CHUNK_SIZE = 500;

/** Writes new assignments with one `UPDATE … FROM (VALUES …)` per chunk. */
async function applyAssignments(tx: Tx, rows: readonly SubmissionAssignment[]): Promise<void> {
  for (let start = 0; start < rows.length; start += REMATCH_CHUNK_SIZE) {
    const chunk = rows.slice(start, start + REMATCH_CHUNK_SIZE);
    const values = sql.join(
      chunk.map((row) => sql`(${row.id}, ${row.studentId}, ${row.assignment}, ${row.unmatchedReason})`),
      sql`, `,
    );
    await tx.execute(sql`
      update submissions as s
      set student_id = v.student_id::uuid,
          assignment = v.assignment::assignment,
          unmatched_reason = v.unmatched_reason::unmatched_reason,
          updated_at = now()
      from (values ${values}) as v(id, student_id, assignment, unmatched_reason)
      where s.id = v.id::uuid
    `);
  }
}

/**
 * Re-matches every Submission of a Form with its current Identity Fields (design 6.4). A
 * readable Submission is matched automatically, Aliases included, which replaces a manual
 * assignment. An unreadable one keeps a manual assignment and otherwise becomes Unmatched with
 * its reason. Students that were assigned before and are left with no Submissions and no Teacher
 * Note are removed, with their Aliases; Groups are never removed. The displayed full names of the
 * Students assigned before or after are then recomputed.
 *
 * With scope `displayNames` no Submission, Student, Alias or Teacher Note changes: only the
 * displayed full names of the Students with a Submission of the Form are recomputed.
 *
 * Runs in the caller's transaction, which must hold the identity lock.
 */
export async function rematchForm(
  tx: Tx,
  formId: string,
  opts?: { scope?: RematchScope },
): Promise<RematchResult> {
  // 1. The Form config and all its Submissions.
  const [cfg] = await tx
    .select({
      nameMode: forms.nameMode,
      fullNameQuestion: forms.fullNameQuestion,
      surnameQuestion: forms.surnameQuestion,
      firstNameQuestion: forms.firstNameQuestion,
      patronymicQuestion: forms.patronymicQuestion,
      groupQuestion: forms.groupQuestion,
    })
    .from(forms)
    .where(eq(forms.id, formId));
  if (cfg === undefined) throw new Error('rematchForm: unknown Form');

  if ((opts?.scope ?? 'full') === 'displayNames') return recomputeFormDisplayNames(tx, formId);

  const rows = await tx
    .select({
      id: submissions.id,
      answers: submissions.answers,
      studentId: submissions.studentId,
      assignment: submissions.assignment,
      unmatchedReason: submissions.unmatchedReason,
    })
    .from(submissions)
    .where(eq(submissions.formId, formId));

  // 2. Students assigned before the re-match, for the orphan cleanup.
  const touched = new Set(rows.map((row) => row.studentId).filter((id): id is string => id !== null));

  // 3. Match each Submission again.
  const resolver = new IdentityResolver(tx);
  const counts = { matched: 0, unmatched: 0, keptManual: 0 };
  const changed: SubmissionAssignment[] = [];
  const assignedAfter = new Set<string>();

  for (const row of rows) {
    const identity = readIdentity(row.answers, cfg);
    let next: SubmissionAssignment;
    if (identity.ok) {
      const { studentId } = await resolver.resolveStudent(identity);
      next = { id: row.id, studentId, assignment: 'auto', unmatchedReason: null };
      counts.matched += 1;
    } else if (row.assignment === 'manual') {
      counts.keptManual += 1;
      if (row.studentId !== null) assignedAfter.add(row.studentId);
      continue;
    } else {
      next = { id: row.id, studentId: null, assignment: null, unmatchedReason: identity.reason };
      counts.unmatched += 1;
    }

    if (next.studentId !== null) assignedAfter.add(next.studentId);
    if (
      next.studentId !== row.studentId ||
      next.assignment !== row.assignment ||
      next.unmatchedReason !== row.unmatchedReason
    ) {
      changed.push(next);
    }
  }

  await applyAssignments(tx, changed);

  // 4. Orphan cleanup: Aliases go by cascade; Groups are kept even when empty.
  let removedStudents = 0;
  if (touched.size > 0) {
    const removed = await tx
      .delete(students)
      .where(
        and(
          inArray(students.id, [...touched]),
          notExists(tx.select({ one: sql`1` }).from(submissions).where(eq(submissions.studentId, students.id))),
          notExists(tx.select({ one: sql`1` }).from(teacherNotes).where(eq(teacherNotes.studentId, students.id))),
        ),
      )
      .returning({ id: students.id });
    removedStudents = removed.length;
  }

  // 5. Displayed full names of the Students assigned before or after; removed ones are skipped.
  await recomputeDisplayNames(tx, [...touched, ...assignedAfter]);

  return { total: rows.length, ...counts, removedStudents };
}

/** The `displayNames` scope of rematchForm: no assignment changes, only displayed names. */
async function recomputeFormDisplayNames(tx: Tx, formId: string): Promise<RematchResult> {
  const rows = await tx
    .select({ id: submissions.id, studentId: submissions.studentId })
    .from(submissions)
    .where(eq(submissions.formId, formId));

  const studentIds = rows.map((row) => row.studentId).filter((id): id is string => id !== null);
  await recomputeDisplayNames(tx, studentIds);

  return {
    total: rows.length,
    matched: studentIds.length,
    unmatched: rows.length - studentIds.length,
    keptManual: 0,
    removedStudents: 0,
  };
}

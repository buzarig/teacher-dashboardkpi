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

type ResolvableIdentity = Pick<
  Extract<IdentityRead, { ok: true }>,
  'nameKey' | 'baseNameDisplay' | 'groupKey' | 'groupDisplay'
>;

type ResolveOptions = { isSeed?: boolean };

type ResolveStudentOptions = ResolveOptions & {
  matchDisplayName?: boolean;
};

// Кеш діє в межах однієї транзакції
export class IdentityResolver {
  private readonly groupIds = new Map<string, string>();
  private readonly studentIds = new Map<string, string>();

  constructor(private readonly tx: Tx) {}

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

  private async findStudentByDisplayName(groupId: string, nameKey: string): Promise<string | null> {
    const rows = await this.tx
      .select({ id: students.id, fullName: students.fullName })
      .from(students)
      .where(eq(students.groupId, groupId))
      .orderBy(asc(students.createdAt), asc(students.id));
    return rows.find((row) => normalizeName(row.fullName) === nameKey)?.id ?? null;
  }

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

export type RematchScope = 'full' | 'displayNames';

type SubmissionAssignment = {
  id: string;
  studentId: string | null;
  assignment: 'auto' | 'manual' | null;
  unmatchedReason: 'identity_fields_unset' | 'identity_answer_empty' | null;
};

const REMATCH_CHUNK_SIZE = 500;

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

export async function rematchForm(
  tx: Tx,
  formId: string,
  opts?: { scope?: RematchScope },
): Promise<RematchResult> {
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

  const touched = new Set(rows.map((row) => row.studentId).filter((id): id is string => id !== null));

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

  // Зберігаємо студентів із нотатками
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

  await recomputeDisplayNames(tx, [...touched, ...assignedAfter]);

  return { total: rows.length, ...counts, removedStudents };
}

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

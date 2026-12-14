import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Tx } from '@/lib/db/client';
import { forms, groupAliases, groups, students, submissions } from '@/lib/db/schema';
import { pickDisplayName, type DisplayNameCandidate } from '@/lib/domain/displayName';
import { readIdentity } from '@/lib/domain/identity';

/** Students are recomputed in chunks of this many ids. */
const RECOMPUTE_CHUNK_SIZE = 500;

/**
 * Recomputes students.full_name by pickDisplayName for the given Students (missing ids are
 * skipped) and fills a missing base full name from the current full name. Runs in the caller's
 * transaction, which must hold the identity lock; it never takes the lock and never creates a
 * Group or a Student. Returns the number of rows changed.
 */
export async function recomputeDisplayNames(tx: Tx, studentIds: Iterable<string>): Promise<number> {
  const ids = [...new Set(studentIds)];
  let changed = 0;
  for (let start = 0; start < ids.length; start += RECOMPUTE_CHUNK_SIZE) {
    changed += await recomputeChunk(tx, ids.slice(start, start + RECOMPUTE_CHUNK_SIZE));
  }
  return changed;
}

async function recomputeChunk(tx: Tx, ids: readonly string[]): Promise<number> {
  // 1. The Students, with the base full name read as coalesce(base_full_name, full_name).
  const studentRows = await tx
    .select({
      id: students.id,
      groupId: students.groupId,
      nameKey: students.normalizedName,
      fullName: students.fullName,
      storedBase: students.baseFullName,
      base: sql<string>`coalesce(${students.baseFullName}, ${students.fullName})`,
    })
    .from(students)
    .where(inArray(students.id, [...ids]));
  if (studentRows.length === 0) return 0;

  // 2. Candidates: only Submissions of split-mode Forms with a set patronymic question.
  const candidateRows = await tx
    .select({
      id: submissions.id,
      studentId: submissions.studentId,
      submittedAt: submissions.submittedAt,
      receivedAt: submissions.receivedAt,
      answers: submissions.answers,
      nameMode: forms.nameMode,
      fullNameQuestion: forms.fullNameQuestion,
      surnameQuestion: forms.surnameQuestion,
      firstNameQuestion: forms.firstNameQuestion,
      patronymicQuestion: forms.patronymicQuestion,
      groupQuestion: forms.groupQuestion,
    })
    .from(submissions)
    .innerJoin(forms, eq(forms.id, submissions.formId))
    .where(
      and(
        inArray(submissions.studentId, [...ids]),
        eq(forms.nameMode, 'split'),
        isNotNull(forms.patronymicQuestion),
        isNotNull(forms.surnameQuestion),
        isNotNull(forms.firstNameQuestion),
        isNotNull(forms.groupQuestion),
      ),
    );

  const candidatesByStudent = new Map<string, DisplayNameCandidate[]>();
  const groupKeys = new Set<string>();
  for (const row of candidateRows) {
    if (row.studentId === null) continue;
    const candidate: DisplayNameCandidate = {
      id: row.id,
      submittedAt: row.submittedAt,
      receivedAt: row.receivedAt,
      answers: row.answers,
      cfg: {
        nameMode: row.nameMode,
        fullNameQuestion: row.fullNameQuestion,
        surnameQuestion: row.surnameQuestion,
        firstNameQuestion: row.firstNameQuestion,
        patronymicQuestion: row.patronymicQuestion,
        groupQuestion: row.groupQuestion,
      },
    };
    const read = readIdentity(candidate.answers, candidate.cfg);
    if (read.ok) groupKeys.add(read.groupKey);
    const list = candidatesByStudent.get(row.studentId);
    if (list === undefined) candidatesByStudent.set(row.studentId, [candidate]);
    else list.push(candidate);
  }

  // 3. Group keys → Group ids, Alias first as IdentityResolver.resolveGroup; nothing is created.
  const groupIdByKey = new Map<string, string>();
  if (groupKeys.size > 0) {
    const keys = [...groupKeys];
    const aliasRows = await tx
      .select({ key: groupAliases.normalizedName, groupId: groupAliases.groupId })
      .from(groupAliases)
      .where(inArray(groupAliases.normalizedName, keys));
    const groupRows = await tx
      .select({ key: groups.normalizedName, groupId: groups.id })
      .from(groups)
      .where(inArray(groups.normalizedName, keys));
    for (const row of groupRows) groupIdByKey.set(row.key, row.groupId);
    for (const row of aliasRows) groupIdByKey.set(row.key, row.groupId);
  }
  const groupIdOf = (groupKey: string): string | null => groupIdByKey.get(groupKey) ?? null;

  // 4. The displayed name per Student; only changed names and missing bases are written.
  const updates: { id: string; fullName: string; base: string }[] = [];
  for (const student of studentRows) {
    const fullName = pickDisplayName(
      { groupId: student.groupId, nameKey: student.nameKey, baseFullName: student.base },
      candidatesByStudent.get(student.id) ?? [],
      groupIdOf,
    );
    if (fullName !== student.fullName || student.storedBase === null) {
      updates.push({ id: student.id, fullName, base: student.base });
    }
  }
  if (updates.length === 0) return 0;

  // 5. One bulk update for the chunk.
  const values = sql.join(
    updates.map((row) => sql`(${row.id}, ${row.fullName}, ${row.base})`),
    sql`, `,
  );
  await tx.execute(sql`
    update students as s
    set full_name = v.full_name,
        base_full_name = coalesce(s.base_full_name, v.base)
    from (values ${values}) as v(id, full_name, base)
    where s.id = v.id::uuid
  `);
  return updates.length;
}

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { groupAliases, groups, studentAliases, students, submissions, teacherNotes } from '@/lib/db/schema';
import {
  GroupError,
  listGroupsWithCounts,
  mergeGroupsLocked,
  previewGroupMerge,
  renameGroupLocked,
} from '@/lib/services/groups';
import { listStudentsForList } from '@/lib/services/queries';
import { ingestBatch } from '@/lib/services/sync';
import type { PostBody } from '@/lib/sync/syncContract';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const GOOGLE_FORM_ID = 'GGGGGGGGGGGGGGGGGGGGGGGGg';

function batch(items: { responseId: string; name: string; group: string }[]): PostBody {
  return {
    formId: GOOGLE_FORM_ID,
    title: 'Лабораторна робота 5',
    questions: ['ПІБ', 'Група', 'Робота'],
    submissions: items.map((item, i) => ({
      responseId: item.responseId,
      submittedAt: `2026-11-2${i}T10:00:00.000Z`,
      answers: [
        { q: 'ПІБ', a: item.name },
        { q: 'Група', a: item.group },
        { q: 'Робота', a: 'Звіт' },
      ],
    })),
  };
}

async function groupRow(id: string) {
  const [row] = await db.select().from(groups).where(eq(groups.id, id));
  return row;
}

async function studentRow(id: string) {
  const [row] = await db.select().from(students).where(eq(students.id, id));
  return row;
}

async function groupAliasRows() {
  return db
    .select({
      normalizedName: groupAliases.normalizedName,
      groupId: groupAliases.groupId,
      displayName: groupAliases.displayName,
    })
    .from(groupAliases);
}

async function studentAliasRows() {
  return db
    .select({
      groupId: studentAliases.groupId,
      normalizedName: studentAliases.normalizedName,
      studentId: studentAliases.studentId,
      displayName: studentAliases.displayName,
    })
    .from(studentAliases);
}

/** The code of the GroupError that `promise` rejects with. */
async function refusalCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GroupError);
  return (error as GroupError).code;
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('renameGroup', () => {
  it('records the old name as an Alias and shows the new name everywhere', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({ groupId: group.id });

    expect(await renameGroupLocked(group.id, '  КН   31 ')).toEqual({ ok: true });

    expect(await groupRow(group.id)).toMatchObject({ name: 'КН 31', normalizedName: 'кн31' });
    expect(await groupAliasRows()).toEqual([{ normalizedName: 'іт21', groupId: group.id, displayName: 'ІТ-21' }]);
    const [row] = await listStudentsForList();
    expect(row).toMatchObject({ id: student.id, groupId: group.id, groupName: 'КН 31' });
  });

  it('changes only the display name when the normalized name stays the same', async () => {
    const group = await insertGroup({ name: 'іт-21', normalizedName: 'іт21' });

    expect(await renameGroupLocked(group.id, 'ІТ-21')).toEqual({ ok: true });

    expect(await groupRow(group.id)).toMatchObject({ name: 'ІТ-21', normalizedName: 'іт21' });
    expect(await groupAliasRows()).toEqual([]);
  });

  it('refuses an empty name', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });

    expect(await renameGroupLocked(group.id, ' - – ')).toEqual({ ok: false, code: 'empty' });

    expect(await groupRow(group.id)).toMatchObject({ name: 'ІТ-21' });
  });

  it("refuses another Group's name as a conflict with that Group", async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const other = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });

    expect(await renameGroupLocked(group.id, 'IT 31')).toEqual({
      ok: false,
      code: 'conflict',
      conflictGroup: { id: other.id, name: 'ІТ-31' },
    });

    expect(await groupRow(group.id)).toMatchObject({ name: 'ІТ-21', normalizedName: 'іт21' });
    expect(await groupAliasRows()).toEqual([]);
  });

  it("refuses another Group's Alias as a conflict with that Group", async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const other = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    await db.insert(groupAliases).values({ normalizedName: 'кн31', groupId: other.id, displayName: 'КН-31' });

    expect(await renameGroupLocked(group.id, 'КН-31')).toEqual({
      ok: false,
      code: 'conflict',
      conflictGroup: { id: other.id, name: 'ІТ-31' },
    });

    expect(await groupRow(group.id)).toMatchObject({ name: 'ІТ-21', normalizedName: 'іт21' });
  });

  it('renames back to a former name, which stops being an Alias', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    expect(await renameGroupLocked(group.id, 'КН-31')).toEqual({ ok: true });
    await assertAliasInvariant(db);

    expect(await renameGroupLocked(group.id, 'іт 21')).toEqual({ ok: true });

    expect(await groupRow(group.id)).toMatchObject({ name: 'іт 21', normalizedName: 'іт21' });
    expect(await groupAliasRows()).toEqual([{ normalizedName: 'кн31', groupId: group.id, displayName: 'КН-31' }]);
  });

  it('reports a Group that is gone as stale', async () => {
    expect(await refusalCode(renameGroupLocked('9b2d1c4e-0000-4000-8000-000000000000', 'ІТ-21'))).toBe('stale');
  });
});

describe('listGroupsWithCounts', () => {
  it('lists every Group with its Student count, 0 included, and former names', async () => {
    const it21 = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const empty = await insertGroup({ name: 'Біологи', normalizedName: 'біологи' });
    const an = await insertGroup({ name: 'АН-11', normalizedName: 'ан11' });
    await insertStudent({ groupId: it21.id });
    await insertStudent({ groupId: it21.id });
    await insertStudent({ groupId: an.id });
    await db.insert(groupAliases).values([
      { normalizedName: 'іт21а', groupId: it21.id, displayName: 'ІТ-21а' },
      { normalizedName: 'іт021', groupId: it21.id, displayName: null },
    ]);

    expect(await listGroupsWithCounts()).toEqual([
      { id: an.id, name: 'АН-11', studentCount: 1, formerNames: [] },
      { id: empty.id, name: 'Біологи', studentCount: 0, formerNames: [] },
      { id: it21.id, name: 'ІТ-21', studentCount: 2, formerNames: ['ІТ-21а', 'іт021'] },
    ]);
  });
});

describe('mergeGroups', () => {
  it('moves the Students, removes the source and remembers its name as an Alias of the target', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const moved = await insertStudent({ groupId: source.id, fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    const sub = await insertSubmission({ studentId: moved.id });

    await mergeGroupsLocked(source.id, target.id);

    expect(await groupRow(source.id)).toBeUndefined();
    expect(await studentRow(moved.id)).toMatchObject({ groupId: target.id, fullName: 'Петренко Іван' });
    const [{ studentId }] = await db
      .select({ studentId: submissions.studentId })
      .from(submissions)
      .where(eq(submissions.id, sub.id));
    expect(studentId).toBe(moved.id);
    expect(await groupAliasRows()).toEqual([{ normalizedName: 'іт21', groupId: target.id, displayName: 'ІТ-21' }]);
  });

  it('moves the Group Aliases of the source with their display_name', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    await db.insert(groupAliases).values([
      { normalizedName: 'іт21а', groupId: source.id, displayName: 'ІТ-21а' },
      { normalizedName: 'іт021', groupId: source.id, displayName: null },
    ]);

    await mergeGroupsLocked(source.id, target.id);

    const aliases = await groupAliasRows();
    expect(aliases).toHaveLength(3);
    expect(aliases).toEqual(
      expect.arrayContaining([
        { normalizedName: 'іт21', groupId: target.id, displayName: 'ІТ-21' },
        { normalizedName: 'іт21а', groupId: target.id, displayName: 'ІТ-21а' },
        { normalizedName: 'іт021', groupId: target.id, displayName: null },
      ]),
    );
    expect((await listGroupsWithCounts())[0].formerNames).toEqual(['ІТ-21', 'ІТ-21а', 'іт021']);
  });

  it('merges a Student with the same normalized name into the existing one, joining Teacher Notes', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const x = await insertStudent({ groupId: source.id, fullName: 'Іваненко  Олена', normalizedName: 'іваненко олена' });
    const owner = await insertStudent({ groupId: target.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const sub = await insertSubmission({ studentId: x.id });
    await db.insert(teacherNotes).values([
      { studentId: owner.id, body: 'Нотатка цілі' },
      { studentId: x.id, body: 'Нотатка джерела' },
    ]);

    await mergeGroupsLocked(source.id, target.id);

    expect(await studentRow(x.id)).toBeUndefined();
    expect(await studentRow(owner.id)).toMatchObject({ groupId: target.id, fullName: 'Іваненко Олена' });
    const [{ studentId }] = await db
      .select({ studentId: submissions.studentId })
      .from(submissions)
      .where(eq(submissions.id, sub.id));
    expect(studentId).toBe(owner.id);
    expect(await db.select({ studentId: teacherNotes.studentId, body: teacherNotes.body }).from(teacherNotes)).toEqual([
      { studentId: owner.id, body: 'Нотатка цілі\n\nНотатка джерела' },
    ]);
    // The Merge's Alias (source Group, key) is dropped: the key is the owner's own in the target.
    expect(await studentAliasRows()).toEqual([]);
  });

  it('merges a Student whose name is a Student Alias in the target into the Alias owner', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const x = await insertStudent({ groupId: source.id, fullName: 'Олена Іваненко', normalizedName: 'олена іваненко' });
    const owner = await insertStudent({ groupId: target.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    await db.insert(studentAliases).values({
      groupId: target.id,
      normalizedName: 'олена іваненко',
      studentId: owner.id,
      displayName: 'Олена Іваненко',
    });
    await db.insert(teacherNotes).values({ studentId: x.id, body: 'Лише джерело' });

    await mergeGroupsLocked(source.id, target.id);

    expect(await studentRow(x.id)).toBeUndefined();
    expect(await db.select({ studentId: teacherNotes.studentId, body: teacherNotes.body }).from(teacherNotes)).toEqual([
      { studentId: owner.id, body: 'Лише джерело' },
    ]);
    expect(await studentAliasRows()).toEqual([
      { groupId: target.id, normalizedName: 'олена іваненко', studentId: owner.id, displayName: 'Олена Іваненко' },
    ]);
  });

  it('moves Student Aliases of the source, the target winning where the key is taken', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const x = await insertStudent({ groupId: source.id, fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    const y = await insertStudent({ groupId: target.id, fullName: 'Коваль Марія', normalizedName: 'коваль марія' });
    const z = await insertStudent({ groupId: target.id, fullName: 'Шевченко Тарас', normalizedName: 'шевченко тарас' });
    await db.insert(studentAliases).values([
      // Free in the target: moves with its display_name.
      { groupId: source.id, normalizedName: 'іван петренко', studentId: x.id, displayName: 'Іван Петренко' },
      { groupId: source.id, normalizedName: 'петренко иван', studentId: x.id, displayName: null },
      // Taken by an own key in the target: dropped.
      { groupId: source.id, normalizedName: 'коваль марія', studentId: x.id, displayName: 'Коваль Марія' },
      // Taken by an Alias in the target: dropped.
      { groupId: source.id, normalizedName: 'тарас шевченко', studentId: x.id, displayName: 'Тарас Шевченко' },
      { groupId: target.id, normalizedName: 'тарас шевченко', studentId: z.id, displayName: 'Тарас Шевченко' },
    ]);

    await mergeGroupsLocked(source.id, target.id);

    const aliases = await studentAliasRows();
    expect(aliases).toHaveLength(3);
    expect(aliases).toEqual(
      expect.arrayContaining([
        { groupId: target.id, normalizedName: 'іван петренко', studentId: x.id, displayName: 'Іван Петренко' },
        { groupId: target.id, normalizedName: 'петренко иван', studentId: x.id, displayName: null },
        { groupId: target.id, normalizedName: 'тарас шевченко', studentId: z.id, displayName: 'Тарас Шевченко' },
      ]),
    );
    expect(await studentRow(y.id)).toMatchObject({ groupId: target.id });
  });

  it('moves a Student that owns its own identity in the target through an Alias', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    const x = await insertStudent({ groupId: source.id, fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    // Left by an earlier Merge across Groups.
    await db.insert(studentAliases).values({
      groupId: target.id,
      normalizedName: 'петренко іван',
      studentId: x.id,
      displayName: 'Петренко Іван',
    });

    expect(await previewGroupMerge(source.id, target.id)).toMatchObject({ studentsMoved: 1, studentsAutoMerged: 0 });
    await mergeGroupsLocked(source.id, target.id);

    expect(await studentRow(x.id)).toMatchObject({ groupId: target.id, normalizedName: 'петренко іван' });
    expect(await studentAliasRows()).toEqual([]);
  });

  it('lets a later Sync with the old Group spelling reach the target', async () => {
    await insertForm({ googleFormId: GOOGLE_FORM_ID });
    const first = await ingestBatch(
      batch([
        { responseId: 'r-1', name: 'Іваненко Олена', group: 'ІТ-21' },
        { responseId: 'r-2', name: 'Іваненко Олена', group: 'ІТ-31' },
        { responseId: 'r-3', name: 'Петренко Іван', group: 'ІТ-21' },
      ]),
      null,
    );
    expect(first.status).toBe('ok');
    const [source] = await db.select().from(groups).where(eq(groups.normalizedName, 'іт21'));
    const [target] = await db.select().from(groups).where(eq(groups.normalizedName, 'іт31'));

    await mergeGroupsLocked(source.id, target.id);
    await assertAliasInvariant(db);

    const later = await ingestBatch(
      batch([
        { responseId: 'r-4', name: 'Іваненко Олена', group: 'it 21' },
        { responseId: 'r-5', name: 'Петренко Іван', group: 'ІТ-21' },
      ]),
      null,
    );
    expect(later).toMatchObject({ status: 'ok', response: { inserted: 2 } });

    expect(await db.select({ id: groups.id }).from(groups)).toEqual([{ id: target.id }]);
    const rows = await listStudentsForList();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({ groupId: target.id, groupName: 'ІТ-31' });
    }
    expect(rows.find((row) => row.fullName === 'Іваненко Олена')?.submissionCount).toBe(3);
    expect(rows.find((row) => row.fullName === 'Петренко Іван')?.submissionCount).toBe(2);
  });

  it('refuses the same Group and changes nothing', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await insertStudent({ groupId: group.id });

    expect(await refusalCode(mergeGroupsLocked(group.id, group.id))).toBe('groups.errors.sameGroup');

    expect(await groupRow(group.id)).toBeDefined();
    expect(await groupAliasRows()).toEqual([]);
  });

  it('reports a Group that is gone as stale', async () => {
    const group = await insertGroup();

    expect(await refusalCode(mergeGroupsLocked(group.id, '9b2d1c4e-0000-4000-8000-000000000000'))).toBe('stale');
    expect(await groupRow(group.id)).toBeDefined();
  });
});

describe('previewGroupMerge', () => {
  it('counts the Students that move and those merged automatically by own key or Alias', async () => {
    const source = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const target = await insertGroup({ name: 'ІТ-31', normalizedName: 'іт31' });
    await insertStudent({ groupId: source.id, fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    await insertStudent({ groupId: source.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    await insertStudent({ groupId: source.id, fullName: 'Олена Коваль', normalizedName: 'олена коваль' });
    await insertStudent({ groupId: target.id, fullName: 'Іваненко Олена', normalizedName: 'іваненко олена' });
    const owner = await insertStudent({ groupId: target.id, fullName: 'Коваль Олена', normalizedName: 'коваль олена' });
    await db.insert(studentAliases).values({ groupId: target.id, normalizedName: 'олена коваль', studentId: owner.id });

    expect(await previewGroupMerge(source.id, target.id)).toEqual({
      source: { id: source.id, name: 'ІТ-21' },
      target: { id: target.id, name: 'ІТ-31' },
      studentsMoved: 3,
      studentsAutoMerged: 2,
    });
    // Read-only.
    expect(await groupRow(source.id)).toBeDefined();
  });

  it('counts zero for an empty source Group', async () => {
    const source = await insertGroup();
    const target = await insertGroup();

    expect(await previewGroupMerge(source.id, target.id)).toMatchObject({ studentsMoved: 0, studentsAutoMerged: 0 });
  });

  it('refuses the same Group', async () => {
    const group = await insertGroup();

    expect(await refusalCode(previewGroupMerge(group.id, group.id))).toBe('groups.errors.sameGroup');
  });

  it('reports a missing Group as stale', async () => {
    const group = await insertGroup();

    expect(await refusalCode(previewGroupMerge(group.id, '9b2d1c4e-0000-4000-8000-000000000000'))).toBe('stale');
  });
});

describe('mergeGroups with displayed full names', () => {
  const split = {
    currentQuestions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
    nameMode: 'split' as const,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: 'По батькові',
    groupQuestion: 'Група',
  };

  function answers(surname: string, first: string, patronymic: string, group: string) {
    return [
      { q: 'Прізвище', a: surname },
      { q: "Ім'я", a: first },
      { q: 'По батькові', a: patronymic },
      { q: 'Група', a: group },
    ];
  }

  it("recomputes the owner's name from the auto-merged Submissions with a patronymic (I9)", async () => {
    const source = await insertGroup({ name: 'ІТ-21а', normalizedName: 'іт21а' });
    const target = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const x = await insertStudent({
      groupId: source.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    const owner = await insertStudent({
      groupId: target.id,
      fullName: 'Коваль Ірина',
      baseFullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
    });
    await insertSubmission({
      formId: form.id,
      studentId: x.id,
      submittedAt: new Date('2026-11-02T10:00:00.000Z'),
      answers: answers('Коваль', 'Ірина', 'Петрівна', 'ІТ-21а'),
    });

    await mergeGroupsLocked(source.id, target.id);

    expect(await studentRow(x.id)).toBeUndefined();
    expect(await studentRow(owner.id)).toMatchObject({
      groupId: target.id,
      fullName: 'Коваль Ірина Петрівна',
      baseFullName: 'Коваль Ірина',
    });
  });

  it('keeps the displayed name of a moved Student', async () => {
    const source = await insertGroup({ name: 'ІТ-21а', normalizedName: 'іт21а' });
    const target = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const form = await insertForm(split);
    const moved = await insertStudent({
      groupId: source.id,
      fullName: 'Петренко Іван Олегович',
      baseFullName: 'Петренко Іван',
      normalizedName: 'петренко іван',
    });
    await insertSubmission({
      formId: form.id,
      studentId: moved.id,
      answers: answers('Петренко', 'Іван', 'Олегович', 'ІТ-21а'),
    });

    await mergeGroupsLocked(source.id, target.id);

    expect(await studentRow(moved.id)).toMatchObject({ groupId: target.id, fullName: 'Петренко Іван Олегович' });
  });
});

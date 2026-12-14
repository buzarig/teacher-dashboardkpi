import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { groupAliases, groups, studentAliases, students } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import type { IdentityConfig } from '@/lib/domain/detect';
import { readIdentity } from '@/lib/domain/identity';
import { IdentityResolver } from '@/lib/services/matching';
import { insertGroup, insertStudent } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

const CFG: IdentityConfig = {
  nameMode: 'single',
  fullNameQuestion: 'name',
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: 'group',
};

/** Reads an identity the way a Sync does, from a Submission with a full-name and a Group Answer. */
function identity(fullName: string, group: string) {
  const read = readIdentity(
    [
      { q: 'name', a: fullName },
      { q: 'group', a: group },
    ],
    CFG,
  );
  if (!read.ok) throw new Error(`unreadable identity: ${read.reason}`);
  return read;
}

/** Runs `fn` with one resolver inside the identity lock, as the services do. */
function withResolver<T>(fn: (resolver: IdentityResolver) => Promise<T>): Promise<T> {
  return withIdentityLock((tx) => fn(new IdentityResolver(tx)));
}

afterEach(async () => {
  await assertAliasInvariant(db);
});

describe('IdentityResolver.resolveGroup', () => {
  it('creates a new Group with its display name as typed, trimmed and collapsed', async () => {
    const read = identity('Ковальчук Ольга', '  КН   31 ');
    const groupId = await withResolver((r) => r.resolveGroup(read.groupKey, read.groupDisplay));

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
    expect(group.name).toBe('КН 31');
    expect(group.normalizedName).toBe('кн31');
    expect(group.isSeed).toBe(false);
  });

  it('resolves "IT 21" to the existing Group "ІТ-21"', async () => {
    const existing = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });

    const read = identity('Ковальчук Ольга', 'IT 21');
    const groupId = await withResolver((r) => r.resolveGroup(read.groupKey, read.groupDisplay));

    expect(groupId).toBe(existing.id);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it('resolves a Group Alias to the Group that owns it', async () => {
    const owner = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await db.insert(groupAliases).values({ normalizedName: 'іт21а', groupId: owner.id, displayName: 'ІТ-21а' });

    const read = identity('Ковальчук Ольга', 'IT-21a');
    const groupId = await withResolver((r) => r.resolveGroup(read.groupKey, read.groupDisplay));

    expect(groupId).toBe(owner.id);
    expect(await db.select().from(groups)).toHaveLength(1);
  });
});

describe('IdentityResolver.resolveStudent', () => {
  it('creates the Student and the Group when nothing matches', async () => {
    const result = await withResolver((r) => r.resolveStudent(identity('  Ковальчук   Ольга ', 'ІТ-21')));

    expect(result.created).toBe(true);
    const [student] = await db.select().from(students).where(eq(students.id, result.studentId));
    expect(student.fullName).toBe('Ковальчук Ольга');
    expect(student.normalizedName).toBe('ковальчук ольга');
    const [group] = await db.select().from(groups).where(eq(groups.id, student.groupId));
    expect(group.name).toBe('ІТ-21');
  });

  it('matches an existing Student by own normalized name and Group', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const existing = await insertStudent({
      fullName: 'Сем’ян Пётр',
      normalizedName: "сем'ян петр",
      groupId: group.id,
    });

    const result = await withResolver((r) => r.resolveStudent(identity("сем'ян  петр", 'it21')));

    expect(result).toEqual({ studentId: existing.id, created: false });
    expect(await db.select().from(students)).toHaveLength(1);
  });

  it('resolves a Student Alias to the Student that owns it', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const owner = await insertStudent({
      fullName: 'Коваленко Олена',
      normalizedName: 'коваленко олена',
      groupId: group.id,
    });
    await db.insert(studentAliases).values({
      groupId: group.id,
      normalizedName: 'коваленко олена петрівна',
      studentId: owner.id,
      displayName: 'Коваленко Олена Петрівна',
    });

    const result = await withResolver((r) => r.resolveStudent(identity('Коваленко Олена Петрівна', 'ІТ-21')));

    expect(result).toEqual({ studentId: owner.id, created: false });
    expect(await db.select().from(students)).toHaveLength(1);
  });

  it('resolves a Student Alias scoped by the Group that a Group Alias resolves to', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    await db.insert(groupAliases).values({ normalizedName: 'іт21а', groupId: group.id, displayName: null });
    const owner = await insertStudent({
      fullName: 'Коваленко Олена',
      normalizedName: 'коваленко олена',
      groupId: group.id,
    });
    await db.insert(studentAliases).values({
      groupId: group.id,
      normalizedName: 'коваленко олена петрівна',
      studentId: owner.id,
      displayName: null,
    });

    const result = await withResolver((r) => r.resolveStudent(identity('Коваленко Олена Петрівна', 'ІТ-21а')));

    expect(result).toEqual({ studentId: owner.id, created: false });
    expect(await db.select().from(groups)).toHaveLength(1);
    expect(await db.select().from(students)).toHaveLength(1);
  });

  it('gives two Students for the same name in two Groups', async () => {
    const [a, b] = await withResolver(async (r) => [
      await r.resolveStudent(identity('Ковальчук Ольга', 'ІТ-21')),
      await r.resolveStudent(identity('Ковальчук Ольга', 'КН-31')),
    ]);

    expect(a.created).toBe(true);
    expect(b.created).toBe(true);
    expect(a.studentId).not.toBe(b.studentId);
    expect(await db.select().from(students)).toHaveLength(2);
    expect(await db.select().from(groups)).toHaveLength(2);
  });

  it('gives two Students for "Марiя" (Latin i) and "Марія": no look-alike or fuzzy matching', async () => {
    const [latin, cyrillic] = await withResolver(async (r) => [
      await r.resolveStudent(identity('Марiя Бойко', 'ІТ-21')),
      await r.resolveStudent(identity('Марія Бойко', 'ІТ-21')),
    ]);

    expect(latin.created).toBe(true);
    expect(cyrillic.created).toBe(true);
    expect(latin.studentId).not.toBe(cyrillic.studentId);
    expect(await db.select().from(students)).toHaveLength(2);
  });

  it('creates one Student when one resolver sees the same identity twice', async () => {
    const [first, second] = await withResolver(async (r) => [
      await r.resolveStudent(identity('Ковальчук Ольга', 'ІТ-21')),
      await r.resolveStudent(identity('  ковальчук ольга', 'IT 21')),
    ]);

    expect(first.created).toBe(true);
    expect(second).toEqual({ studentId: first.studentId, created: false });
    expect(await db.select().from(students)).toHaveLength(1);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it('creates the Student with base_full_name = full_name = the base name, without the patronymic', async () => {
    const read = readIdentity(
      [
        { q: 'Прізвище', a: ' Ковальчук ' },
        { q: "Ім'я", a: 'Ольга' },
        { q: 'По батькові', a: 'Петрівна' },
        { q: 'Група', a: 'ІТ-21' },
      ],
      {
        nameMode: 'split',
        fullNameQuestion: null,
        surnameQuestion: 'Прізвище',
        firstNameQuestion: "Ім'я",
        patronymicQuestion: 'По батькові',
        groupQuestion: 'Група',
      },
    );
    if (!read.ok) throw new Error(`unreadable identity: ${read.reason}`);

    const result = await withResolver((r) => r.resolveStudent(read));

    expect(result.created).toBe(true);
    const [student] = await db.select().from(students).where(eq(students.id, result.studentId));
    expect(student.fullName).toBe('Ковальчук Ольга');
    expect(student.baseFullName).toBe('Ковальчук Ольга');
    expect(student.fullName).toBe(read.baseNameDisplay);
    expect(student.normalizedName).toBe('ковальчук ольга');
  });

  it('propagates isSeed to the created Student and Group', async () => {
    const [seeded, regular] = await withResolver(async (r) => [
      await r.resolveStudent(identity('Ковальчук Ольга', 'ІТ-21'), { isSeed: true }),
      await r.resolveStudent(identity('Бойко Марія', 'КН-31')),
    ]);

    const [seedStudent] = await db.select().from(students).where(eq(students.id, seeded.studentId));
    const [seedGroup] = await db.select().from(groups).where(eq(groups.id, seedStudent.groupId));
    expect(seedStudent.isSeed).toBe(true);
    expect(seedGroup.isSeed).toBe(true);

    const [regularStudent] = await db.select().from(students).where(eq(students.id, regular.studentId));
    const [regularGroup] = await db.select().from(groups).where(eq(groups.id, regularStudent.groupId));
    expect(regularStudent.isSeed).toBe(false);
    expect(regularGroup.isSeed).toBe(false);
  });

  it('propagates isSeed from resolveGroup to a created Group', async () => {
    const read = identity('Ковальчук Ольга', 'ІТ-21');
    const groupId = await withResolver((r) => r.resolveGroup(read.groupKey, read.groupDisplay, { isSeed: true }));

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
    expect(group.isSeed).toBe(true);
  });
});

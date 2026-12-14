import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeStudentsAction, previewMergeAction } from '@/app/(app)/students/[studentId]/actions';
import { db } from '@/lib/db/client';
import { students, submissions } from '@/lib/db/schema';
import { insertGroup, insertStudent, insertSubmission } from './helpers/db';
import { assertAliasInvariant } from './helpers/invariants';

// cookies() is unavailable outside a Next request, so the session check is mocked.
vi.mock('@/lib/auth/dal', () => ({ requireSession: vi.fn(async () => ({ id: 'test-session' })) }));

// Like the real redirect(), the mock ends the action by throwing.
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock('next/navigation', () => navigation);

// revalidatePath() needs a Next request context as well.
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => cache);

afterEach(() => {
  navigation.redirect.mockClear();
  cache.revalidatePath.mockClear();
});

async function twoStudents() {
  const source = await insertStudent({ groupId: (await insertGroup()).id });
  const target = await insertStudent({ groupId: (await insertGroup()).id });
  await insertSubmission({ studentId: source.id });
  await insertSubmission({ studentId: source.id });
  await insertSubmission({ studentId: target.id });
  return { source, target };
}

async function studentIds(): Promise<string[]> {
  return (await db.select({ id: students.id }).from(students)).map((row) => row.id);
}

describe('mergeStudentsAction', () => {
  it('merges, revalidates /students and the layout, then redirects to the kept Student', async () => {
    const { source, target } = await twoStudents();

    await expect(mergeStudentsAction(source.id, target.id)).rejects.toThrow(`redirect:/students/${target.id}`);

    expect(navigation.redirect).toHaveBeenCalledExactlyOnceWith(`/students/${target.id}`);
    expect(cache.revalidatePath).toHaveBeenCalledWith('/students');
    expect(cache.revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(await studentIds()).toEqual([target.id]);
    expect(await db.select().from(submissions).where(eq(submissions.studentId, target.id))).toHaveLength(3);
    await assertAliasInvariant(db);
  });

  it.each([
    ['the current Student is the source (default)', false],
    ['the current Student is kept (swapped)', true],
  ])('redirects to the kept Student when %s', async (_label, swapped) => {
    const current = await insertStudent();
    const picked = await insertStudent();
    await insertSubmission({ studentId: current.id });
    await insertSubmission({ studentId: picked.id });
    const [sourceId, targetId] = swapped ? [picked.id, current.id] : [current.id, picked.id];

    await expect(mergeStudentsAction(sourceId, targetId)).rejects.toThrow(`redirect:/students/${targetId}`);

    expect(navigation.redirect).toHaveBeenCalledExactlyOnceWith(`/students/${targetId}`);
    expect(await studentIds()).toEqual([targetId]);
    expect(await db.select().from(submissions).where(eq(submissions.studentId, targetId))).toHaveLength(2);
    await assertAliasInvariant(db);
  });

  it('refuses the same Student without redirecting', async () => {
    const student = await insertStudent();

    expect(await mergeStudentsAction(student.id, student.id)).toEqual({
      ok: false,
      code: 'merge.errors.sameStudent',
    });
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('reports a missing Student as stale', async () => {
    const student = await insertStudent();

    expect(await mergeStudentsAction(student.id, '00000000-0000-4000-8000-000000000000')).toEqual({
      ok: false,
      code: 'merge.errors.stale',
    });
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(await studentIds()).toEqual([student.id]);
  });

  it('returns generic for malformed input', async () => {
    expect(await mergeStudentsAction('not-a-uuid', 'also-not')).toEqual({ ok: false, code: 'generic' });
    expect(navigation.redirect).not.toHaveBeenCalled();
  });
});

describe('previewMergeAction', () => {
  it('returns both Students and the number of Submissions that move', async () => {
    const { source, target } = await twoStudents();

    const result = await previewMergeAction(source.id, target.id);

    expect(result).toMatchObject({
      ok: true,
      source: { id: source.id, fullName: source.fullName },
      target: { id: target.id, fullName: target.fullName },
      submissionsMoved: 2,
    });
  });

  it('maps a refusal to its code', async () => {
    const student = await insertStudent();

    expect(await previewMergeAction(student.id, student.id)).toEqual({
      ok: false,
      code: 'merge.errors.sameStudent',
    });
  });
});

import { describe, expect, it } from 'vitest';
import { listGroupsForFilter, listStudentsForList } from '@/lib/services/queries';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';

describe('listStudentsForList', () => {
  it('returns an empty list when there are no Students', async () => {
    expect(await listStudentsForList()).toEqual([]);
  });

  it('counts only matched Submissions and returns the latest one; Unmatched are excluded', async () => {
    const group = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const student = await insertStudent({
      fullName: 'Коваль Ірина',
      normalizedName: 'коваль ірина',
      groupId: group.id,
    });
    const formA = await insertForm();
    const formB = await insertForm({ connected: false, disconnectedAt: new Date() });
    const latest = new Date('2026-12-01T09:30:00.123Z');
    await insertSubmission({
      formId: formA.id,
      studentId: student.id,
      submittedAt: new Date('2026-11-01T08:00:00Z'),
    });
    await insertSubmission({ formId: formB.id, studentId: student.id, submittedAt: latest });
    // Unmatched Submissions, one of them newer than every matched one.
    await insertSubmission({ formId: formA.id, submittedAt: new Date('2026-12-02T10:00:00Z') });
    await insertSubmission({ formId: formB.id });

    expect(await listStudentsForList()).toEqual([
      {
        id: student.id,
        fullName: 'Коваль Ірина',
        groupId: group.id,
        groupName: 'ІТ-21',
        submissionCount: 2,
        latestSubmittedAt: latest,
      },
    ]);
  });

  it('returns a Student with no Submissions with count 0 and latest null', async () => {
    const student = await insertStudent();
    await insertSubmission();

    const rows = await listStudentsForList();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: student.id, submissionCount: 0, latestSubmittedAt: null });
  });

  it('returns every Student with their own Group and counts', async () => {
    const g1 = await insertGroup({ name: 'КН-31' });
    const g2 = await insertGroup({ name: 'ІТ-21' });
    const s1 = await insertStudent({ groupId: g1.id });
    const s2 = await insertStudent({ groupId: g2.id });
    const s3 = await insertStudent({ groupId: g2.id });
    const form = await insertForm();
    for (let i = 0; i < 3; i++) await insertSubmission({ formId: form.id, studentId: s1.id });
    await insertSubmission({ formId: form.id, studentId: s3.id });

    const byId = new Map((await listStudentsForList()).map((r) => [r.id, r]));
    expect(byId.size).toBe(3);
    expect(byId.get(s1.id)).toMatchObject({ groupId: g1.id, groupName: 'КН-31', submissionCount: 3 });
    expect(byId.get(s2.id)).toMatchObject({ groupId: g2.id, groupName: 'ІТ-21', submissionCount: 0 });
    expect(byId.get(s3.id)).toMatchObject({ groupId: g2.id, groupName: 'ІТ-21', submissionCount: 1 });
  });
});

describe('listGroupsForFilter', () => {
  it('returns all Groups, including empty ones, in uk order', async () => {
    const kn = await insertGroup({ name: 'КН-31' });
    const it10 = await insertGroup({ name: 'ІТ-10' });
    const empty = await insertGroup({ name: 'Єпископ-1' });
    const it2 = await insertGroup({ name: 'ІТ-2' });
    await insertStudent({ groupId: kn.id });
    await insertStudent({ groupId: it2.id });

    expect(await listGroupsForFilter()).toEqual([
      { id: empty.id, name: 'Єпископ-1' },
      { id: it2.id, name: 'ІТ-2' },
      { id: it10.id, name: 'ІТ-10' },
      { id: kn.id, name: 'КН-31' },
    ]);
  });

  it('returns an empty list when there are no Groups', async () => {
    expect(await listGroupsForFilter()).toEqual([]);
  });
});

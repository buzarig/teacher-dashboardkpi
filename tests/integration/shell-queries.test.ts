import { describe, expect, it } from 'vitest';
import { db } from '@/lib/db/client';
import { syncErrors, syncState } from '@/lib/db/schema';
import { getShellData } from '@/lib/services/queries';
import { insertForm, insertStudent, insertSubmission } from './helpers/db';

async function addSyncError(formId: string) {
  await db
    .insert(syncErrors)
    .values({ formId, kind: 'cannot_open_form', message: 'Exception', occurredAt: new Date() });
}

describe('getShellData', () => {
  it('returns no last Sync, no Unmatched and no errors on an empty database', async () => {
    expect(await getShellData()).toEqual({
      lastSuccessAt: null,
      unmatchedCount: 0,
      hasFormErrors: false,
    });
  });

  it('returns null when there is no sync_state row', async () => {
    await db.delete(syncState);
    expect((await getShellData()).lastSuccessAt).toBeNull();
  });

  it('returns the time of the last successful Sync', async () => {
    const at = new Date('2026-12-02T12:05:00.123Z');
    await db.update(syncState).set({ lastSuccessAt: at });
    expect((await getShellData()).lastSuccessAt).toEqual(at);
  });

  it('counts only Unmatched Submissions', async () => {
    const form = await insertForm();
    const student = await insertStudent();
    await insertSubmission({ formId: form.id });
    await insertSubmission({ formId: form.id });
    await insertSubmission({ formId: form.id, studentId: student.id });
    expect((await getShellData()).unmatchedCount).toBe(2);
  });

  it('sets hasFormErrors for an error on a Connected Form', async () => {
    const form = await insertForm();
    await addSyncError(form.id);
    expect((await getShellData()).hasFormErrors).toBe(true);
  });

  it('does not set hasFormErrors for an error on a disconnected Form', async () => {
    const form = await insertForm({ connected: false, disconnectedAt: new Date() });
    await addSyncError(form.id);
    expect((await getShellData()).hasFormErrors).toBe(false);
  });
});

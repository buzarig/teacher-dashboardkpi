import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/sync/errors/route';
import { db, pool } from '@/lib/db/client';
import { syncErrors, syncState } from '@/lib/db/schema';
import { insertForm } from './helpers/db';

const SECRET = 'k'.repeat(43);
const FORM_ID = 'AAAAAAAAAAAAAAAAAAAAAAAAa';
const AUTH = { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function post(body: unknown, headers: Record<string, string> = AUTH) {
  return POST(
    new Request('http://test/api/sync/errors', {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

async function storedErrors() {
  return db.select().from(syncErrors);
}

async function lastSuccessAt() {
  const [row] = await db.select({ at: syncState.lastSuccessAt }).from(syncState);
  return row.at;
}

describe('POST /api/sync/errors', () => {
  it('answers 401 with no data, stores nothing and issues no query', async () => {
    await insertForm({ googleFormId: FORM_ID });
    const connect = vi.spyOn(pool, 'connect');
    const query = vi.spyOn(pool, 'query');

    const res = await post(
      { formId: FORM_ID, kind: 'other', message: 'boom' },
      { Authorization: `Bearer ${'x'.repeat(43)}`, 'Content-Type': 'application/json' },
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
    expect(connect).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(await storedErrors()).toEqual([]);
    expect(await lastSuccessAt()).toBeNull();
  });

  it('stores the error with its kind, message and time', async () => {
    const form = await insertForm({ googleFormId: FORM_ID });
    const before = Date.now();

    const res = await post({
      formId: FORM_ID,
      kind: 'cannot_open_form',
      message: 'Exception: You do not have permission',
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true });
    const rows = await storedErrors();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      formId: form.id,
      kind: 'cannot_open_form',
      message: 'Exception: You do not have permission',
    });
    expect(rows[0].occurredAt.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    expect(await lastSuccessAt()).toBeInstanceOf(Date);
  });

  it('replaces the previous error of the same Form', async () => {
    await insertForm({ googleFormId: FORM_ID });
    await post({ formId: FORM_ID, kind: 'read_failed', message: 'first' });
    await db.update(syncErrors).set({ occurredAt: sql`now() - interval '1 hour'` });

    await post({ formId: FORM_ID, kind: 'post_failed', message: 'second' });

    const rows = await storedErrors();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'post_failed', message: 'second' });
    expect(rows[0].occurredAt.getTime()).toBeGreaterThan(Date.now() - 30 * 60_000);
  });

  it('records the script version', async () => {
    await insertForm({ googleFormId: FORM_ID });
    await post(
      { formId: FORM_ID, kind: 'other', message: 'x' },
      { ...AUTH, 'X-Sync-Script-Version': '2' },
    );
    const [state] = await db.select().from(syncState);
    expect(state.lastScriptVersion).toBe(2);
  });

  it('truncates the message to 1000 characters', async () => {
    await insertForm({ googleFormId: FORM_ID });
    const res = await post({ formId: FORM_ID, kind: 'other', message: 'є'.repeat(1500) });

    expect(res.status).toBe(200);
    const [row] = await storedErrors();
    expect(row.message).toBe('є'.repeat(1000));
  });

  it('ignores a report for a disconnected Form', async () => {
    await insertForm({ googleFormId: FORM_ID, connected: false, disconnectedAt: new Date() });

    const res = await post({ formId: FORM_ID, kind: 'read_failed', message: 'x' });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true });
    expect(await storedErrors()).toEqual([]);
  });

  it('answers 404 naming an unknown Form ID', async () => {
    const res = await post({ formId: FORM_ID, kind: 'other', message: 'x' });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'unknown_form', formId: FORM_ID });
    expect(await storedErrors()).toEqual([]);
    expect(await lastSuccessAt()).toBeNull();
  });

  it('answers 400 with issue paths only for an invalid body', async () => {
    await insertForm({ googleFormId: FORM_ID });
    const secret = 'private answer text';

    const res = await post({ formId: 'short', kind: secret, message: 42 });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({ error: 'invalid_body', issues: ['formId', 'kind', 'message'] });
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(await storedErrors()).toEqual([]);
  });

  it('answers 400 for a body that is not JSON', async () => {
    const res = await post('{not json');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_body', issues: [''] });
  });
});

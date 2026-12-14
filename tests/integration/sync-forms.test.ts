import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/sync/forms/route';
import { db, pool } from '@/lib/db/client';
import { syncState } from '@/lib/db/schema';
import { insertForm, insertSubmission } from './helpers/db';

const SECRET = 'k'.repeat(43);
const FORM_A = 'AAAAAAAAAAAAAAAAAAAAAAAAa';
const FORM_B = 'BBBBBBBBBBBBBBBBBBBBBBBBb';
const FORM_OFF = 'CCCCCCCCCCCCCCCCCCCCCCCCc';

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', 'test-password');
  vi.stubEnv('SYNC_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function get(query = '', headers: Record<string, string> = { Authorization: `Bearer ${SECRET}` }) {
  return GET(new Request(`http://test/api/sync/forms${query}`, { headers }));
}

type FormsBody = {
  contractVersion: number;
  serverTime: string;
  mode: string;
  batchSize: number;
  overlapSeconds: number;
  forms: {
    formId: string;
    watermark: string | null;
    since: string | null;
    known: { responseId: string; submittedAt: string }[];
  }[];
};

async function readSyncState() {
  const [row] = await db.select().from(syncState);
  return row;
}

describe('GET /api/sync/forms: authentication', () => {
  const cases: [string, () => void, Record<string, string>][] = [
    ['no header', () => {}, {}],
    ['a wrong secret', () => {}, { Authorization: `Bearer ${'x'.repeat(43)}` }],
    ['an empty SYNC_SECRET', () => vi.stubEnv('SYNC_SECRET', ''), { Authorization: 'Bearer ' }],
    ['an unset SYNC_SECRET', () => vi.stubEnv('SYNC_SECRET', undefined), { Authorization: `Bearer ${SECRET}` }],
  ];

  it.each(cases)('answers 401 with no data and no query for %s', async (_name, arrange, headers) => {
    await insertForm({ googleFormId: FORM_A });
    arrange();
    const connect = vi.spyOn(pool, 'connect');
    const query = vi.spyOn(pool, 'query');

    const res = await get('', headers);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(connect).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect((await readSyncState()).lastSuccessAt).toBeNull();
  });
});

describe('GET /api/sync/forms', () => {
  it('lists only Connected Forms', async () => {
    await insertForm({ googleFormId: FORM_A });
    await insertForm({ googleFormId: FORM_OFF, connected: false, disconnectedAt: new Date() });
    await insertForm({ googleFormId: FORM_B });

    const res = await get();
    expect(res.status).toBe(200);
    const body = (await res.json()) as FormsBody;
    expect(body.forms.map((form) => form.formId)).toEqual([FORM_A, FORM_B]);
  });

  it('returns the contract values, the watermark, since and the known list', async () => {
    const form = await insertForm({ googleFormId: FORM_A });
    const watermark = new Date('2026-11-30T10:15:02.123Z');
    const at = (msBefore: number) => new Date(watermark.getTime() - msBefore);
    await insertSubmission({ formId: form.id, responseId: 'r-old', submittedAt: at(600_001) });
    await insertSubmission({ formId: form.id, responseId: 'r-edge', submittedAt: at(600_000) });
    await insertSubmission({ formId: form.id, responseId: 'r-mid', submittedAt: at(1_000) });
    await insertSubmission({ formId: form.id, responseId: 'r-new', submittedAt: watermark });

    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = (await res.json()) as FormsBody;

    expect(body).toMatchObject({
      contractVersion: 1,
      mode: 'incremental',
      batchSize: 100,
      overlapSeconds: 600,
    });
    expect(body.serverTime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(body.forms).toEqual([
      {
        formId: FORM_A,
        watermark: '2026-11-30T10:15:02.123Z',
        since: '2026-11-30T10:05:02.123Z',
        known: [
          { responseId: 'r-edge', submittedAt: '2026-11-30T10:05:02.123Z' },
          { responseId: 'r-mid', submittedAt: '2026-11-30T10:15:01.123Z' },
          { responseId: 'r-new', submittedAt: '2026-11-30T10:15:02.123Z' },
        ],
      },
    ]);
  });

  it('computes the watermark per Form', async () => {
    const a = await insertForm({ googleFormId: FORM_A });
    const b = await insertForm({ googleFormId: FORM_B });
    await insertSubmission({ formId: a.id, responseId: 'a-1', submittedAt: new Date('2026-11-01T08:00:00.000Z') });
    await insertSubmission({ formId: b.id, responseId: 'b-1', submittedAt: new Date('2026-11-20T08:00:00.000Z') });

    const body = (await (await get()).json()) as FormsBody;
    expect(body.forms).toEqual([
      {
        formId: FORM_A,
        watermark: '2026-11-01T08:00:00.000Z',
        since: '2026-11-01T07:50:00.000Z',
        known: [{ responseId: 'a-1', submittedAt: '2026-11-01T08:00:00.000Z' }],
      },
      {
        formId: FORM_B,
        watermark: '2026-11-20T08:00:00.000Z',
        since: '2026-11-20T07:50:00.000Z',
        known: [{ responseId: 'b-1', submittedAt: '2026-11-20T08:00:00.000Z' }],
      },
    ]);
  });

  it('lists every stored Submission in full mode', async () => {
    const form = await insertForm({ googleFormId: FORM_A });
    await insertSubmission({ formId: form.id, responseId: 'r-1', submittedAt: new Date('2026-10-01T09:00:00.500Z') });
    await insertSubmission({ formId: form.id, responseId: 'r-2', submittedAt: new Date('2026-11-30T10:15:02.123Z') });

    const body = (await (await get('?mode=full')).json()) as FormsBody;
    expect(body.mode).toBe('full');
    expect(body.forms).toEqual([
      {
        formId: FORM_A,
        watermark: '2026-11-30T10:15:02.123Z',
        since: null,
        known: [
          { responseId: 'r-1', submittedAt: '2026-10-01T09:00:00.500Z' },
          { responseId: 'r-2', submittedAt: '2026-11-30T10:15:02.123Z' },
        ],
      },
    ]);
  });

  it('does not list Submissions of disconnected Forms in full mode', async () => {
    const off = await insertForm({ googleFormId: FORM_OFF, connected: false });
    await insertSubmission({ formId: off.id, responseId: 'off-1' });

    const body = (await (await get('?mode=full')).json()) as FormsBody;
    expect(body.forms).toEqual([]);
  });

  it('returns nulls and an empty list for a Form without Submissions', async () => {
    await insertForm({ googleFormId: FORM_A });

    for (const query of ['', '?mode=full']) {
      const body = (await (await get(query)).json()) as FormsBody;
      expect(body.forms).toEqual([{ formId: FORM_A, watermark: null, since: null, known: [] }]);
    }
  });

  it('records the successful Sync and the script version', async () => {
    expect(await readSyncState()).toMatchObject({ lastSuccessAt: null, lastScriptVersion: null });

    const before = Date.now();
    const res = await get('', { Authorization: `Bearer ${SECRET}`, 'X-Sync-Script-Version': '2' });
    expect(res.status).toBe(200);

    const state = await readSyncState();
    expect(state.lastScriptVersion).toBe(2);
    expect(state.lastSuccessAt).toBeInstanceOf(Date);
    expect(state.lastSuccessAt!.getTime()).toBeGreaterThanOrEqual(before - 5_000);

    // A request without the header keeps the stored version.
    await get();
    expect((await readSyncState()).lastScriptVersion).toBe(2);
  });

  it('creates the sync_state row when it is missing', async () => {
    await pool.query('delete from sync_state');
    await get('', { Authorization: `Bearer ${SECRET}`, 'X-Sync-Script-Version': '3' });
    const state = await readSyncState();
    expect(state.lastScriptVersion).toBe(3);
    expect(state.lastSuccessAt).toBeInstanceOf(Date);
  });
});

import { describe, expect, it } from 'vitest';
import {
  createHarness,
  fakeForm,
  fakeItem,
  fakeResponse,
  START_TIME,
  syncServer,
  type FakeForm,
  type FetchCall,
  type Harness,
  type Responder,
  type ScriptedReply,
  type ServerForm,
} from './harness';

interface PostedBatch {
  formId: string;
  submissions: Array<{ responseId: string; submittedAt: string }>;
}

interface StoredState {
  lastContactAt?: number;
  lastAttemptAt?: number;
  failures?: number;
  pending?: boolean;
  lastFullScanAt?: number;
  overlapMs?: number;
  formIds?: string[];
}

interface StoredForm {
  wm: number;
  seen: Record<string, string> | null;
  n: number;
  err: string | null;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** Submissions are timestamped in the hour before the first run. */
const BASE = START_TIME - HOUR;
const CONTACT_PREFIX = 'Звертаюся до застосунку: ';

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

// ---------- A stateful fake of the app's Sync API ----------

interface FakeApp {
  responder: Responder;
  /** Connected Form IDs in the order the server lists them. */
  connected: string[];
  /** Form ID → responseId → stored timestamp (ms). */
  stored: Map<string, Map<string, number>>;
  /** Optional reply (or throw) that replaces the normal one; return undefined to fall through. */
  override: ((call: FetchCall) => ScriptedReply | undefined) | null;
}

/**
 * Behaves like the app: stores what is posted and answers GET /api/sync/forms with the
 * watermark, `since` and `known` derived from what it has stored (design §8.1).
 */
function fakeApp(connected: string[], options: { batchSize?: number; overlapSeconds?: number } = {}): FakeApp {
  const overlapMs = (options.overlapSeconds ?? 600) * SECOND;

  function serverForm(formId: string, full: boolean): ServerForm {
    const entries = Array.from(app.stored.get(formId) ?? new Map<string, number>());
    if (entries.length === 0) return { formId };
    const watermark = Math.max(...entries.map(([, ts]) => ts));
    const since = full ? null : watermark - overlapMs;
    return {
      formId,
      watermark: iso(watermark),
      since: since === null ? null : iso(since),
      known: entries
        .filter(([, ts]) => since === null || ts >= since)
        .map(([responseId, ts]) => ({ responseId, submittedAt: iso(ts) })),
    };
  }

  const app: FakeApp = {
    connected: [...connected],
    stored: new Map(),
    override: null,
    responder: (call) => {
      const overridden = app.override?.(call);
      if (overridden) return overridden;
      if (call.method === 'post' && call.path === '/api/sync/submissions') {
        const body = call.body as PostedBatch;
        const forForm = app.stored.get(body.formId) ?? new Map<string, number>();
        app.stored.set(body.formId, forForm);
        for (const s of body.submissions) {
          const ts = Date.parse(s.submittedAt);
          const previous = forForm.get(s.responseId);
          if (previous === undefined || previous < ts) forForm.set(s.responseId, ts);
        }
      }
      const full = call.path.includes('mode=full');
      return syncServer(
        app.connected.map((id) => serverForm(id, full)),
        options,
      )(call);
    },
  };
  return app;
}

// ---------- Helpers ----------

const nameItem = fakeItem({ id: 1, title: 'ПІБ' });

/** A Form whose Submissions are [responseId, timestamp] pairs. */
function form(title: string, submissions: Array<[string, number]>): FakeForm {
  return fakeForm(
    title,
    [nameItem],
    submissions.map(([id, ts]) => fakeResponse(id, ts, [[nameItem, 'Студент ' + id]])),
  );
}

function setup(
  forms: Record<string, FakeForm | Error>,
  options: { batchSize?: number; overlapSeconds?: number } = {},
): { h: Harness; app: FakeApp } {
  const app = fakeApp(Object.keys(forms), options);
  const h = createHarness({ responder: app.responder });
  for (const [id, f] of Object.entries(forms)) h.forms.set(id, f);
  return { h, app };
}

/** Forgets recorded requests, Form openings and log lines. */
function clearRecords(h: Harness): void {
  h.fetches.length = 0;
  h.openCalls.length = 0;
  h.logs.length = 0;
}

/** A first manual run that delivers everything, then fresh records. */
function prime(h: Harness): void {
  h.call('syncNow');
  clearRecords(h);
}

/** The reason the last run logged for contacting the app, or null when it did not contact. */
function contactReason(h: Harness): string | null {
  const line = h.logs.find((l) => l.message.startsWith(CONTACT_PREFIX));
  return line ? line.message.slice(CONTACT_PREFIX.length, -1) : null;
}

function gets(h: Harness): FetchCall[] {
  return h.fetches.filter((c) => c.method === 'get');
}

function sentIds(h: Harness, formId?: string): string[] {
  return h.fetches
    .filter((c) => c.method === 'post' && c.path === '/api/sync/submissions')
    .map((c) => c.body as PostedBatch)
    .filter((b) => formId === undefined || b.formId === formId)
    .flatMap((b) => b.submissions.map((s) => s.responseId));
}

function errorReports(h: Harness): Array<{ formId: string; kind: string; message: string }> {
  return h.fetches
    .filter((c) => c.method === 'post' && c.path === '/api/sync/errors')
    .map((c) => c.body as { formId: string; kind: string; message: string });
}

function state(h: Harness): StoredState {
  return h.storedJson<StoredState>('STATE') ?? {};
}

function formCache(h: Harness, formId: string): StoredForm | undefined {
  return h.storedJson<StoredForm>('FORM_' + formId);
}

// ---------- Tests ----------

describe('Sync.gs: no contact when nothing changed', () => {
  it('timerTick with nothing new and the last contact under 60 min ago makes no request but opens every known Form', () => {
    const { h } = setup({
      'form-a': form('Форма А', [['a1', BASE]]),
      'form-b': form('Форма Б', [['b1', BASE + MINUTE]]),
    });
    prime(h);

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(h.fetches).toEqual([]);
    expect(contactReason(h)).toBeNull();
    expect([...h.openCalls].sort()).toEqual(['form-a', 'form-b']);
  });

  it('while idle, contacts the app at most once per 60 minutes', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);

    let contacts = 0;
    for (let tick = 1; tick <= 36; tick++) {
      // Three hours of 5-minute trigger runs.
      h.clock.set(START_TIME + tick * 5 * MINUTE);
      h.call('timerTick');
      contacts += gets(h).length;
      expect(h.openCalls).toEqual(['form-a']);
      clearRecords(h);
    }
    expect(contacts).toBe(3);
  });
});

describe('Sync.gs: reasons to contact the app', () => {
  it('contacts on the first run ever', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });

    h.call('timerTick');

    expect(contactReason(h)).toBe('перший запуск');
    expect(gets(h)).toHaveLength(1);
    expect(sentIds(h)).toEqual(['a1']);
    expect(state(h).lastContactAt).toBe(START_TIME);
  });

  it('contacts on a new Submission (timestamp after the watermark) and delivers it at the next run', () => {
    const { h, app } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    const f = h.forms.get('form-a') as FakeForm;
    f.responses.push(fakeResponse('a2', BASE + 2 * MINUTE, [[nameItem, 'Новий']]));

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('нові або змінені подання');
    expect(sentIds(h)).toEqual(['a2']);
    expect(app.stored.get('form-a')?.get('a2')).toBe(BASE + 2 * MINUTE);
  });

  it('contacts on an edited Submission inside the overlap window whose timestamp is not in seen', () => {
    const { h, app } = setup({
      'form-a': form('Форма А', [
        ['a1', BASE + 50 * MINUTE],
        ['a2', BASE + 55 * MINUTE],
      ]),
    });
    prime(h);
    const f = h.forms.get('form-a') as FakeForm;
    // a1 now carries a different timestamp that is still not after the watermark (a2).
    f.responses = [
      fakeResponse('a1', BASE + 53 * MINUTE, [[nameItem, 'Змінене']]),
      fakeResponse('a2', BASE + 55 * MINUTE, [[nameItem, 'Без змін']]),
    ];

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('нові або змінені подання');
    expect(sentIds(h)).toEqual(['a1']);
    expect(app.stored.get('form-a')?.get('a1')).toBe(BASE + 53 * MINUTE);
  });

  it('contacts on a new error: a Form that cannot be opened', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    h.forms.set('form-a', new Error('Form deleted'));

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('нова помилка форми');
    expect(errorReports(h)).toEqual([{ formId: 'form-a', kind: 'cannot_open_form', message: 'Form deleted' }]);
    expect(formCache(h, 'form-a')?.err).toBe('cannot_open_form');
  });

  it('contacts on a new error: a Form whose Submissions cannot be read', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    (h.forms.get('form-a') as FakeForm).readError = new Error('Service unavailable');

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('нова помилка форми');
    expect(errorReports(h)).toEqual([{ formId: 'form-a', kind: 'read_failed', message: 'Service unavailable' }]);
    expect(formCache(h, 'form-a')?.err).toBe('read_failed');
  });

  it('contacts when a reported error has stopped occurring, and the POST for that Form clears it', () => {
    const working = form('Форма А', [['a1', BASE]]);
    const { h } = setup({ 'form-a': new Error('You do not have permission to access the requested document.') });
    prime(h);
    expect(formCache(h, 'form-a')?.err).toBe('cannot_open_form');

    h.forms.set('form-a', working);
    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('помилка форми зникла');
    expect(errorReports(h)).toEqual([]);
    expect(sentIds(h, 'form-a')).toEqual(['a1']);
    expect(formCache(h, 'form-a')?.err).toBeNull();

    clearRecords(h);
    h.clock.advance(5 * MINUTE);
    h.call('timerTick');
    expect(h.fetches).toEqual([]);
  });

  it('contacts after 60 minutes without contact (heartbeat)', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);

    h.clock.set(START_TIME + HOUR - SECOND);
    h.call('timerTick');
    expect(h.fetches).toEqual([]);

    h.clock.set(START_TIME + HOUR);
    h.call('timerTick');
    expect(contactReason(h)).toBe('щогодинна перевірка зв’язку');
    expect(gets(h)).toHaveLength(1);
    // Every contact posts once per openable Form, even when empty.
    expect(h.fetches.filter((c) => c.method === 'post').map((c) => (c.body as PostedBatch).submissions)).toEqual([
      [],
    ]);
    expect(state(h).lastContactAt).toBe(START_TIME + HOUR);
  });

  it('syncNow always contacts the app (manual run)', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);

    h.clock.advance(5 * MINUTE);
    h.call('syncNow');

    expect(contactReason(h)).toBe('ручний запуск');
    expect(gets(h)).toHaveLength(1);
  });

  it('contacts when the previous run stopped for time (pending) and delivers the rest', () => {
    const { h, app } = setup(
      {
        'form-a': form(
          'Форма А',
          ['a1', 'a2', 'a3', 'a4', 'a5'].map((id, i): [string, number] => [id, BASE + i * MINUTE]),
        ),
        'form-b': form('Форма Б', [['b1', BASE]]),
      },
      { batchSize: 1 },
    );
    let slow = true;
    h.setResponder((call) => {
      if (slow && call.path === '/api/sync/submissions') h.clock.advance(2 * MINUTE);
      return app.responder(call);
    });

    h.call('syncNow');
    expect(sentIds(h)).toEqual(['a1', 'a2', 'a3']);
    expect(state(h).pending).toBe(true);
    expect(state(h).failures).toBe(0);

    clearRecords(h);
    slow = false;
    h.clock.advance(MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('завершення доставки з минулого запуску');
    expect(sentIds(h, 'form-a')).toEqual(['a4', 'a5']);
    expect(sentIds(h, 'form-b')).toEqual(['b1']);
    expect(state(h).pending).toBe(false);
  });
});

describe('Sync.gs: retry with backoff', () => {
  it('after failed contacts, waits 5/10/20/40/60 min (with the 1-minute tolerance) before retrying', () => {
    const { h, app } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    app.override = (call) => (call.method === 'get' ? { code: 500, body: { error: 'internal' } } : undefined);

    h.clock.set(START_TIME + HOUR);
    expect(() => h.call('timerTick')).toThrow(/HTTP 500/);
    expect(state(h).failures).toBe(1);

    const waitsMinutes = [5, 10, 20, 40, 60, 60];
    waitsMinutes.forEach((waitMinutes, i) => {
      const lastAttemptAt = state(h).lastAttemptAt ?? 0;
      const due = lastAttemptAt + waitMinutes * MINUTE - MINUTE;
      clearRecords(h);

      h.clock.set(due - SECOND);
      h.call('timerTick');
      expect(h.fetches).toEqual([]);

      h.clock.set(due);
      expect(() => h.call('timerTick')).toThrow(/HTTP 500/);
      expect(contactReason(h)).toBe('повторна спроба після збою');
      expect(gets(h)).toHaveLength(1);
      expect(state(h).failures).toBe(i + 2);
      expect(state(h).lastAttemptAt).toBe(due);
    });

    app.override = null;
    clearRecords(h);
    h.clock.advance(59 * MINUTE);
    h.call('timerTick');
    expect(contactReason(h)).toBe('повторна спроба після збою');
    expect(state(h).failures).toBe(0);
    expect(state(h).lastContactAt).toBe(h.clock.now);
  });

  it('UrlFetchApp.fetch throwing during a POST → post_failed → failures incremented → no contact inside the backoff window, contact after it', () => {
    const { h, app } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    (h.forms.get('form-a') as FakeForm).responses.push(
      fakeResponse('a2', BASE + 2 * MINUTE, [[nameItem, 'Новий']]),
    );
    app.override = (call) => {
      if (call.path === '/api/sync/submissions') throw new Error('Timeout: ' + call.url);
      return undefined;
    };

    h.clock.advance(5 * MINUTE);
    const failedAt = h.clock.now;
    expect(() => h.call('timerTick')).not.toThrow();

    expect(sentIds(h)).toEqual(['a2']);
    const reports = errorReports(h);
    expect(reports.map((r) => r.kind)).toEqual(['post_failed']);
    expect(reports[0]?.message.startsWith('Немає зв’язку із застосунком')).toBe(true);
    expect(state(h).failures).toBe(1);
    expect(state(h).lastAttemptAt).toBe(failedAt);
    expect(app.stored.get('form-a')?.has('a2')).toBe(false);

    app.override = null;
    clearRecords(h);
    h.clock.set(failedAt + 3 * MINUTE);
    h.call('timerTick');
    expect(h.fetches).toEqual([]);

    h.clock.set(failedAt + 5 * MINUTE);
    h.call('timerTick');
    expect(contactReason(h)).toBe('повторна спроба після збою');
    expect(sentIds(h)).toEqual(['a2']);
    expect(app.stored.get('form-a')?.get('a2')).toBe(BASE + 2 * MINUTE);
    expect(state(h).failures).toBe(0);
  });

  it('a failed GET increments failures and rethrows', () => {
    const { h, app } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    prime(h);
    const primedCache = formCache(h, 'form-a');

    app.override = (call) => (call.method === 'get' ? { code: 401, body: { error: 'unauthorized' } } : undefined);
    h.clock.set(START_TIME + HOUR);
    expect(() => h.call('timerTick')).toThrow(/HTTP 401/);

    expect(h.fetches.map((c) => c.method)).toEqual(['get']);
    expect(state(h).failures).toBe(1);
    expect(state(h).lastAttemptAt).toBe(START_TIME + HOUR);
    expect(state(h).lastContactAt).toBe(START_TIME);
    expect(formCache(h, 'form-a')).toEqual(primedCache);
    expect(h.logs.some((l) => l.level === 'error')).toBe(true);
    expect(h.lock.held).toBe(false);

    app.override = (call) => {
      if (call.method === 'get') throw new Error('DNS error');
      return undefined;
    };
    h.clock.advance(5 * MINUTE);
    expect(() => h.call('timerTick')).toThrow(/Немає зв’язку із застосунком: DNS error/);
    expect(state(h).failures).toBe(2);
  });
});

describe('Sync.gs: persistent errors', () => {
  it('a reported cannot_open_form error is not re-sent by timerTick', () => {
    const { h } = setup({ 'form-a': new Error('Form deleted') });
    prime(h);
    expect(formCache(h, 'form-a')?.err).toBe('cannot_open_form');

    for (const minutes of [5, 10, 30, 55]) {
      h.clock.set(START_TIME + minutes * MINUTE);
      h.call('timerTick');
    }

    expect(h.fetches).toEqual([]);
    expect(h.openCalls).toEqual(['form-a', 'form-a', 'form-a', 'form-a']);
  });

  it('a reported read_failed error is not re-sent by timerTick', () => {
    const broken = form('Форма А', [['a1', BASE]]);
    broken.readError = new Error('Service unavailable');
    const { h } = setup({ 'form-a': broken });
    prime(h);
    expect(formCache(h, 'form-a')?.err).toBe('read_failed');

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(h.fetches).toEqual([]);
  });
});

describe('Sync.gs: local cache', () => {
  it('rebuilds the cache from the server watermark and known plus what was delivered', () => {
    const W = BASE + 40 * MINUTE;
    const known: Array<[string, number]> = [
      ['k1', W - 20 * MINUTE],
      ['k2', W - 5 * MINUTE],
      ['k3', W],
    ];
    const delivered: Array<[string, number]> = [
      ['n1', W + 2 * MINUTE],
      ['n2', W + 4 * MINUTE],
    ];
    const { h, app } = setup({ 'form-a': form('Форма А', [...known, ...delivered]) }, { overlapSeconds: 300 });
    app.stored.set('form-a', new Map(known));

    h.call('syncNow');

    expect(sentIds(h)).toEqual(['n1', 'n2']);
    const digest = (id: string) => h.call<string>('digest_', id);
    const wm = W + 4 * MINUTE;
    // Window [wm − 5 min, wm]: k3 from the server's known, n1 and n2 from what was delivered.
    expect(formCache(h, 'form-a')).toEqual({
      wm,
      seen: {
        [digest('k3')]: W.toString(36),
        [digest('n1')]: (W + 2 * MINUTE).toString(36),
        [digest('n2')]: wm.toString(36),
      },
      n: 3,
      err: null,
    });
    expect(state(h)).toMatchObject({
      lastContactAt: START_TIME,
      lastAttemptAt: START_TIME,
      failures: 0,
      pending: false,
      overlapMs: 300 * SECOND,
      formIds: ['form-a'],
    });
  });

  it('above MAX_SEEN_PER_FORM, seen is null and the count fallback detects a new item', () => {
    const max = createHarness().evaluate<number>('MAX_SEEN_PER_FORM');
    const submissions = Array.from({ length: max + 1 }, (_, i): [string, number] => ['r' + i, BASE + i * SECOND]);
    const { h } = setup({ 'form-a': form('Форма А', submissions) });
    prime(h);

    expect(formCache(h, 'form-a')).toMatchObject({ seen: null, n: max + 1, err: null });

    h.clock.advance(5 * MINUTE);
    h.call('timerTick');
    expect(h.fetches).toEqual([]);

    // Becomes visible late: inside the overlap window, not after the watermark.
    (h.forms.get('form-a') as FakeForm).responses.push(
      fakeResponse('late', BASE + 150 * SECOND + 500, [[nameItem, 'Пізнє']]),
    );
    h.clock.advance(5 * MINUTE);
    h.call('timerTick');

    expect(contactReason(h)).toBe('нові або змінені подання');
    expect(sentIds(h)).toEqual(['late']);
    expect(formCache(h, 'form-a')).toMatchObject({ seen: null, n: max + 2 });
  });

  it('drops a Form absent from the server list from the cache and deletes its FORM_ property', () => {
    const { h, app } = setup({
      'form-a': form('Форма А', [['a1', BASE]]),
      'form-b': form('Форма Б', [['b1', BASE]]),
    });
    prime(h);
    expect(formCache(h, 'form-b')).toBeDefined();

    app.connected = ['form-a'];
    h.clock.advance(5 * MINUTE);
    h.call('syncNow');

    expect(h.properties.has('FORM_form-b')).toBe(false);
    expect(formCache(h, 'form-a')).toBeDefined();
    expect(state(h).formIds).toEqual(['form-a']);
    expect(h.properties.has('APP_URL')).toBe(true);
    expect(h.properties.has('SYNC_SECRET')).toBe(true);

    clearRecords(h);
    h.clock.advance(5 * MINUTE);
    h.call('timerTick');
    expect(h.openCalls).toEqual(['form-a']);
  });
});

describe('Sync.gs: full reconciliation', () => {
  it('requests ?mode=full once 24 h have passed since the last full scan, and on fullResyncNow', () => {
    const { h } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });

    h.call('timerTick');
    expect(gets(h).map((c) => c.path)).toEqual(['/api/sync/forms?mode=full']);
    expect(state(h).lastFullScanAt).toBe(START_TIME);

    const contactAt = (ms: number, fn: string): string[] => {
      clearRecords(h);
      h.clock.set(ms);
      h.call(fn);
      return gets(h).map((c) => c.path);
    };

    expect(contactAt(START_TIME + HOUR, 'timerTick')).toEqual(['/api/sync/forms']);
    expect(contactAt(START_TIME + 24 * HOUR - MINUTE, 'syncNow')).toEqual(['/api/sync/forms']);
    expect(state(h).lastFullScanAt).toBe(START_TIME);
    // The next heartbeat after the 24 h mark is a full scan.
    expect(contactAt(START_TIME + 25 * HOUR, 'timerTick')).toEqual(['/api/sync/forms?mode=full']);
    expect(state(h).lastFullScanAt).toBe(START_TIME + 25 * HOUR);
    expect(contactAt(START_TIME + 26 * HOUR, 'timerTick')).toEqual(['/api/sync/forms']);
    expect(contactAt(START_TIME + 26 * HOUR + MINUTE, 'fullResyncNow')).toEqual(['/api/sync/forms?mode=full']);
    expect(state(h).lastFullScanAt).toBe(START_TIME + 26 * HOUR + MINUTE);
  });

  it('does not advance lastFullScanAt when the run was cut short', () => {
    const { h, app } = setup(
      {
        'form-a': form(
          'Форма А',
          ['a1', 'a2', 'a3', 'a4', 'a5'].map((id, i): [string, number] => [id, BASE + i * MINUTE]),
        ),
      },
      { batchSize: 1 },
    );
    let slow = true;
    h.setResponder((call) => {
      if (slow && call.path === '/api/sync/submissions') h.clock.advance(2 * MINUTE);
      return app.responder(call);
    });

    h.call('syncNow');
    expect(gets(h)[0]?.path).toBe('/api/sync/forms?mode=full');
    expect(state(h).pending).toBe(true);
    expect(state(h).lastFullScanAt).toBeUndefined();

    clearRecords(h);
    slow = false;
    h.clock.advance(MINUTE);
    const retryAt = h.clock.now;
    h.call('timerTick');
    expect(gets(h)[0]?.path).toBe('/api/sync/forms?mode=full');
    expect(state(h).lastFullScanAt).toBe(retryAt);
  });

  it('does not advance lastFullScanAt when a POST failed', () => {
    const { h, app } = setup({ 'form-a': form('Форма А', [['a1', BASE]]) });
    app.override = (call) =>
      call.path === '/api/sync/submissions' ? { code: 500, body: { error: 'internal' } } : undefined;

    h.call('syncNow');
    expect(gets(h)[0]?.path).toBe('/api/sync/forms?mode=full');
    expect(state(h).failures).toBe(1);
    expect(state(h).lastFullScanAt).toBeUndefined();

    app.override = null;
    clearRecords(h);
    h.clock.advance(5 * MINUTE);
    h.call('timerTick');
    expect(gets(h)[0]?.path).toBe('/api/sync/forms?mode=full');
    expect(state(h).failures).toBe(0);
    expect(state(h).lastFullScanAt).toBe(START_TIME + 5 * MINUTE);
  });
});

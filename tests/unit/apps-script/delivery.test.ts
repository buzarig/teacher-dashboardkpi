import { describe, expect, it } from 'vitest';
import {
  createHarness,
  fakeForm,
  fakeItem,
  fakeResponse,
  syncServer,
  VALID_APP_URL,
  VALID_SECRET,
  type FetchCall,
  type Harness,
} from './harness';

interface PostedSubmission {
  responseId: string;
  submittedAt: string;
  answers: Array<{ q: string; a: string | string[]; itemId: number }>;
}

interface PostedBatch {
  formId: string;
  title: string;
  questions: string[];
  submissions: PostedSubmission[];
}

interface QuestionIndex {
  titles: string[];
  byItemId: Record<string, string>;
  used: Record<string, boolean>;
}

const T0 = Date.parse('2026-11-30T08:00:00.000Z');
const MINUTE = 60 * 1000;

function at(minutes: number): number {
  return T0 + minutes * MINUTE;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** Plain copy of a value created inside the script context. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function submissionPosts(h: Harness, formId?: string): PostedBatch[] {
  return h.fetches
    .filter((c) => c.method === 'post' && c.path === '/api/sync/submissions')
    .map((c) => c.body as PostedBatch)
    .filter((b) => formId === undefined || b.formId === formId);
}

function errorReports(h: Harness): Array<{ formId: string; kind: string; message: string }> {
  return h.fetches
    .filter((c) => c.method === 'post' && c.path === '/api/sync/errors')
    .map((c) => c.body as { formId: string; kind: string; message: string });
}

function sentIds(h: Harness, formId?: string): string[] {
  return submissionPosts(h, formId).flatMap((b) => b.submissions.map((s) => s.responseId));
}

const nameItem = fakeItem({ id: 1, title: 'ПІБ' });
const groupItem = fakeItem({ id: 2, title: 'Група' });

function simpleForm(title: string, responseIds: string[], startMinute = 0) {
  return fakeForm(
    title,
    [nameItem, groupItem],
    responseIds.map((id, i) =>
      fakeResponse(id, at(startMinute + i), [
        [nameItem, 'Студент ' + id],
        [groupItem, 'ІТ-21'],
      ]),
    ),
  );
}

describe('Sync.gs: question titles', () => {
  it('uniqueTitle_ keeps the first title and suffixes repeats; an empty title becomes «(без назви)»', () => {
    const h = createHarness();
    const used: Record<string, boolean> = {};
    expect(h.call('uniqueTitle_', 'Питання', used)).toBe('Питання');
    expect(h.call('uniqueTitle_', 'Питання', used)).toBe('Питання (2)');
    expect(h.call('uniqueTitle_', 'Питання', used)).toBe('Питання (3)');
    expect(h.call('uniqueTitle_', '', used)).toBe('(без назви)');
    expect(h.call('uniqueTitle_', null, used)).toBe('(без назви) (2)');
    expect(h.call('uniqueTitle_', undefined, used)).toBe('(без назви) (3)');
  });

  it('buildQuestionIndex_ skips non-question items and de-duplicates titles in Form order', () => {
    const h = createHarness();
    const form = fakeForm('Форма', [
      fakeItem({ id: 10, title: 'ПІБ', type: 'TEXT' }),
      fakeItem({ id: 11, title: 'Розділ', type: 'PAGE_BREAK' }),
      fakeItem({ id: 12, title: 'Заголовок', type: 'SECTION_HEADER' }),
      fakeItem({ id: 13, title: 'Картинка', type: 'IMAGE' }),
      fakeItem({ id: 14, title: 'Відео', type: 'VIDEO' }),
      fakeItem({ id: 15, title: 'Інструменти', type: 'CHECKBOX' }),
      fakeItem({ id: 16, title: 'ПІБ', type: 'TEXT' }),
      fakeItem({ id: 17, title: '', type: 'GRID', rows: ['A'] }),
    ]);
    const index = plain(h.call<QuestionIndex>('buildQuestionIndex_', form));
    expect(index.titles).toEqual(['ПІБ', 'Інструменти', 'ПІБ (2)', '(без назви)']);
    expect(index.byItemId).toEqual({
      '10': 'ПІБ',
      '15': 'Інструменти',
      '16': 'ПІБ (2)',
      '17': '(без назви)',
    });
  });

  it('a question no longer in the Form gets its own de-duplicated title', () => {
    const h = createHarness();
    const current = fakeItem({ id: 1, title: 'ПІБ' });
    const removedSameTitle = fakeItem({ id: 90, title: 'ПІБ' });
    const removedOther = fakeItem({ id: 91, title: 'Стара тема' });
    const form = fakeForm('Форма', [current]);
    const index = h.call<QuestionIndex>('buildQuestionIndex_', form);
    const response = fakeResponse('r1', at(0), [
      [current, 'Іваненко Олена'],
      [removedSameTitle, 'Петренко'],
      [removedOther, 'Git'],
    ]);

    const s = plain(h.call<PostedSubmission>('toSubmission_', response, index));
    expect(s).toEqual({
      responseId: 'r1',
      submittedAt: iso(at(0)),
      answers: [
        { q: 'ПІБ', a: 'Іваненко Олена', itemId: 1 },
        { q: 'ПІБ (2)', a: 'Петренко', itemId: 90 },
        { q: 'Стара тема', a: 'Git', itemId: 91 },
      ],
    });
    // The shared index is not changed by one Submission.
    expect(plain(index).titles).toEqual(['ПІБ']);
    expect(h.call<PostedSubmission>('toSubmission_', response, index).answers[1]?.q).toBe('ПІБ (2)');
  });
});

describe('Sync.gs: toAnswerValue_', () => {
  const h = createHarness();
  const value = (item: ReturnType<typeof fakeItem>, v: unknown) => plain(h.call('toAnswerValue_', item, v));

  it('plain answers become strings; null becomes an empty string', () => {
    const text = fakeItem({ id: 1, title: 'ПІБ', type: 'TEXT' });
    expect(value(text, 'Іваненко Олена')).toBe('Іваненко Олена');
    expect(value(fakeItem({ id: 2, title: 'Оцінка', type: 'SCALE' }), 5)).toBe('5');
    expect(value(text, null)).toBe('');
    expect(value(text, undefined)).toBe('');
  });

  it('checkbox answers become string arrays', () => {
    const checkbox = fakeItem({ id: 3, title: 'Інструменти', type: 'CHECKBOX' });
    expect(value(checkbox, ['Git', 'Docker'])).toEqual(['Git', 'Docker']);
  });

  it('grid answers become "Row: value" for answered rows only', () => {
    const grid = fakeItem({ id: 4, title: 'Оцінки', type: 'GRID', rows: ['HTML', 'CSS', 'JS'] });
    expect(value(grid, ['5', null, '4'])).toEqual(['HTML: 5', 'JS: 4']);
    expect(value(grid, null)).toEqual([]);
  });

  it('checkbox grid answers become "Row: v1, v2" for answered rows only', () => {
    const grid = fakeItem({ id: 5, title: 'Дні', type: 'CHECKBOX_GRID', rows: ['Пн', 'Вт', 'Ср'] });
    expect(value(grid, [['9:00', '11:00'], null, ['13:00']])).toEqual(['Пн: 9:00, 11:00', 'Ср: 13:00']);
    expect(value(grid, [[], ['10:00'], null])).toEqual(['Вт: 10:00']);
  });

  it('file upload answers become Drive URLs', () => {
    const upload = fakeItem({ id: 6, title: 'Звіт', type: 'FILE_UPLOAD' });
    expect(value(upload, ['abc123', 'def456'])).toEqual([
      'https://drive.google.com/open?id=abc123',
      'https://drive.google.com/open?id=def456',
    ]);
    expect(value(upload, null)).toEqual([]);
  });
});

describe('Sync.gs: delivery', () => {
  it('sends Submissions in ascending timestamp order with converted Answers', () => {
    const h = createHarness();
    const tools = fakeItem({ id: 3, title: 'Інструменти', type: 'CHECKBOX' });
    const form = fakeForm(
      'Лабораторна 1',
      [nameItem, tools],
      [
        fakeResponse('r3', at(30), [[nameItem, 'В']]),
        fakeResponse('r1', at(10), [
          [nameItem, 'А'],
          [tools, ['Git', 'Docker']],
        ]),
        fakeResponse('r2', at(20), [[nameItem, 'Б']]),
      ],
    );
    h.forms.set('form-a', form);
    h.setResponder(syncServer([{ formId: 'form-a' }]));

    h.call('syncNow');

    const posts = submissionPosts(h);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.title).toBe('Лабораторна 1');
    expect(posts[0]?.questions).toEqual(['ПІБ', 'Інструменти']);
    expect(posts[0]?.submissions.map((s) => s.responseId)).toEqual(['r1', 'r2', 'r3']);
    expect(posts[0]?.submissions[0]).toEqual({
      responseId: 'r1',
      submittedAt: iso(at(10)),
      answers: [
        { q: 'ПІБ', a: 'А', itemId: 1 },
        { q: 'Інструменти', a: ['Git', 'Docker'], itemId: 3 },
      ],
    });
  });

  it('splits Submissions into batches of batchSize', () => {
    const h = createHarness();
    h.forms.set('form-a', simpleForm('Форма', ['r1', 'r2', 'r3', 'r4', 'r5']));
    h.setResponder(syncServer([{ formId: 'form-a' }], { batchSize: 2 }));

    h.call('syncNow');

    expect(submissionPosts(h).map((b) => b.submissions.map((s) => s.responseId))).toEqual([
      ['r1', 'r2'],
      ['r3', 'r4'],
      ['r5'],
    ]);
  });

  it('splits Submissions into batches by the 3 MB size estimate', () => {
    const h = createHarness();
    const big = fakeItem({ id: 7, title: 'Есе' });
    const text = 'я'.repeat(700_000); // about 1.4 MB by the script's estimate
    h.forms.set(
      'form-a',
      fakeForm(
        'Есе',
        [big],
        ['r1', 'r2', 'r3', 'r4', 'r5'].map((id, i) => fakeResponse(id, at(i), [[big, text]])),
      ),
    );
    h.setResponder(syncServer([{ formId: 'form-a' }], { batchSize: 100 }));

    h.call('syncNow');

    expect(submissionPosts(h).map((b) => b.submissions.map((s) => s.responseId))).toEqual([
      ['r1', 'r2'],
      ['r3', 'r4'],
      ['r5'],
    ]);
  });

  it('a single Submission above the size estimate is still sent alone', () => {
    const h = createHarness();
    const big = fakeItem({ id: 7, title: 'Есе' });
    h.forms.set(
      'form-a',
      fakeForm(
        'Есе',
        [big],
        [fakeResponse('r1', at(0), [[big, 'я'.repeat(2_000_000)]]), fakeResponse('r2', at(1), [[big, 'ok']])],
      ),
    );
    h.setResponder(syncServer([{ formId: 'form-a' }]));

    h.call('syncNow');

    expect(submissionPosts(h).map((b) => b.submissions.map((s) => s.responseId))).toEqual([['r1'], ['r2']]);
  });

  it('known items are not re-sent; edited and new ones are', () => {
    const h = createHarness();
    const watermark = at(30);
    const form = fakeForm(
      'Форма',
      [nameItem],
      [
        fakeResponse('old', at(0), [[nameItem, 'Старе']]),
        fakeResponse('same', at(25), [[nameItem, 'Без змін']]),
        fakeResponse('edited', at(31), [[nameItem, 'Змінене']]),
        fakeResponse('new', at(32), [[nameItem, 'Нове']]),
      ],
    );
    h.forms.set('form-a', form);
    h.setResponder(
      syncServer([
        {
          formId: 'form-a',
          watermark: iso(watermark),
          since: iso(watermark - 10 * MINUTE),
          known: [
            { responseId: 'same', submittedAt: iso(at(25)) },
            { responseId: 'edited', submittedAt: iso(at(30)) },
          ],
        },
      ]),
    );

    h.call('syncNow');

    expect(sentIds(h)).toEqual(['edited', 'new']);
  });

  it('makes one empty POST per openable Form when nothing is pending', () => {
    const h = createHarness();
    h.forms.set('form-a', simpleForm('Форма А', ['a1'], 0));
    h.forms.set('form-b', fakeForm('Форма Б', [nameItem]));
    h.setResponder(
      syncServer([
        {
          formId: 'form-a',
          watermark: iso(at(0)),
          since: iso(at(-10)),
          known: [{ responseId: 'a1', submittedAt: iso(at(0)) }],
        },
        { formId: 'form-b' },
      ]),
    );

    h.call('syncNow');

    const posts = submissionPosts(h);
    expect(posts.map((b) => b.formId)).toEqual(['form-a', 'form-b']);
    expect(posts[0]).toEqual({ formId: 'form-a', title: 'Форма А', questions: ['ПІБ', 'Група'], submissions: [] });
    expect(posts[1]).toEqual({ formId: 'form-b', title: 'Форма Б', questions: ['ПІБ'], submissions: [] });
  });
});

describe('Sync.gs: failures', () => {
  function failSecondPost(failure: (call: FetchCall) => never | { code: number; body?: unknown }) {
    const h = createHarness();
    h.forms.set('form-a', simpleForm('Форма А', ['a1', 'a2', 'a3']));
    h.forms.set('form-b', simpleForm('Форма Б', ['b1']));
    let postsToA = 0;
    h.setResponder(
      syncServer([{ formId: 'form-a' }, { formId: 'form-b' }], {
        batchSize: 1,
        override: (call) => {
          if (call.path !== '/api/sync/submissions') return undefined;
          if ((call.body as PostedBatch).formId !== 'form-a') return undefined;
          postsToA++;
          return postsToA === 2 ? failure(call) : undefined;
        },
      }),
    );
    h.call('syncNow');
    return h;
  }

  function expectStoppedForm(h: Harness): void {
    // The failed batch (a2) was attempted; nothing after it was sent for Form A.
    expect(sentIds(h, 'form-a')).toEqual(['a1', 'a2']);
    // Later Forms are still processed.
    expect(sentIds(h, 'form-b')).toEqual(['b1']);
    const reports = errorReports(h);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.formId).toBe('form-a');
    expect(reports[0]?.kind).toBe('post_failed');
    // The run is marked failed, so the backoff retry applies.
    expect(h.storedJson<{ failures: number }>('STATE')?.failures).toBe(1);
  }

  it('stops a Form at the first non-200 POST, reports post_failed and continues with later Forms', () => {
    const h = failSecondPost(() => ({ code: 500, body: { error: 'internal' } }));
    expectStoppedForm(h);
    expect(errorReports(h)[0]?.message).toBe('HTTP 500 (internal)');
  });

  it('treats UrlFetchApp.fetch throwing as post_failed and stops the Form the same way', () => {
    const h = failSecondPost(() => {
      throw new Error('Address unavailable: https://dashboard.example.com');
    });
    expectStoppedForm(h);
    const message = errorReports(h)[0]?.message ?? '';
    expect(message.startsWith('Немає зв’язку із застосунком')).toBe(true);
    expect(message).toContain('Address unavailable');
  });

  it('stops on the time budget and sets pending', () => {
    const h = createHarness();
    h.forms.set('form-a', simpleForm('Форма А', ['a1', 'a2', 'a3', 'a4', 'a5']));
    h.forms.set('form-b', simpleForm('Форма Б', ['b1']));
    const server = syncServer([{ formId: 'form-a' }, { formId: 'form-b' }], { batchSize: 1 });
    h.setResponder((call) => {
      if (call.path === '/api/sync/submissions') h.clock.advance(2 * MINUTE);
      return server(call);
    });

    h.call('syncNow');

    // 0, 2 and 4 minutes are within the 4.5-minute budget; at 6 minutes the run stops.
    expect(sentIds(h, 'form-a')).toEqual(['a1', 'a2', 'a3']);
    expect(submissionPosts(h, 'form-b')).toEqual([]);
    expect(errorReports(h)).toEqual([]);
    const state = h.storedJson<{ pending: boolean; failures: number }>('STATE');
    expect(state?.pending).toBe(true);
    expect(state?.failures).toBe(0);
  });

  it('reports cannot_open_form and continues with the other Forms', () => {
    const h = createHarness();
    h.forms.set('form-a', new Error('You do not have permission to access the requested document.'));
    h.forms.set('form-b', simpleForm('Форма Б', ['b1']));
    h.setResponder(syncServer([{ formId: 'form-a' }, { formId: 'form-b' }]));

    expect(() => h.call('syncNow')).not.toThrow();

    expect(errorReports(h)).toEqual([
      {
        formId: 'form-a',
        kind: 'cannot_open_form',
        message: 'You do not have permission to access the requested document.',
      },
    ]);
    expect(submissionPosts(h, 'form-a')).toEqual([]);
    expect(sentIds(h, 'form-b')).toEqual(['b1']);
  });
});

describe('Sync.gs: requests and configuration', () => {
  it('every request carries the Bearer secret and script version headers, never the secret in the URL', () => {
    const h = createHarness();
    h.forms.set('form-a', simpleForm('Форма А', ['a1', 'a2']));
    h.forms.set('form-b', new Error('Form deleted'));
    h.setResponder(syncServer([{ formId: 'form-a' }, { formId: 'form-b' }], { batchSize: 1 }));

    h.call('syncNow');

    const kinds = h.fetches.map((c) => c.method + ' ' + c.path.replace(/\?.*$/, ''));
    expect(kinds).toEqual([
      'get /api/sync/forms',
      'post /api/sync/submissions',
      'post /api/sync/submissions',
      'post /api/sync/errors',
    ]);
    for (const call of h.fetches) {
      expect(call.url.startsWith(VALID_APP_URL + '/api/sync/')).toBe(true);
      expect(call.url).not.toContain(VALID_SECRET);
      expect(call.headers.Authorization).toBe('Bearer ' + VALID_SECRET);
      expect(call.headers['X-Sync-Script-Version']).toBe('2');
      expect(call.params.followRedirects).toBe(false);
      expect(call.params.muteHttpExceptions).toBe(true);
    }
    for (const call of h.fetches.filter((c) => c.method === 'post')) {
      expect(call.params.contentType).toBe('application/json');
    }
  });

  it('readConfig_ rejects a missing or non-https APP_URL', () => {
    const missing = createHarness();
    missing.properties.delete('APP_URL');
    expect(() => missing.call('readConfig_')).toThrow(/APP_URL.*https:\/\//);

    const insecure = createHarness({ properties: { APP_URL: 'http://dashboard.example.com' } });
    expect(() => insecure.call('readConfig_')).toThrow(/APP_URL/);
  });

  it('readConfig_ rejects a secret shorter than 32 characters', () => {
    const short = createHarness({ properties: { SYNC_SECRET: 'x'.repeat(31) } });
    expect(() => short.call('readConfig_')).toThrow(/SYNC_SECRET.*32/);

    const missing = createHarness();
    missing.properties.delete('SYNC_SECRET');
    expect(() => missing.call('readConfig_')).toThrow(/SYNC_SECRET/);
  });

  it('readConfig_ strips a pasted path from APP_URL', () => {
    const h = createHarness({
      properties: { APP_URL: '  https://dashboard.example.com/forms/abc?tab=1#top  ' },
    });
    expect(plain(h.call('readConfig_'))).toEqual({ url: 'https://dashboard.example.com', secret: VALID_SECRET });

    h.setResponder(syncServer([]));
    h.call('syncNow');
    expect(h.fetches[0]?.url).toBe('https://dashboard.example.com/api/sync/forms?mode=full');
  });

  it('a run with an invalid configuration makes no request', () => {
    const h = createHarness({ properties: { SYNC_SECRET: 'short' } });
    expect(() => h.call('syncNow')).toThrow(/SYNC_SECRET/);
    expect(h.fetches).toEqual([]);
  });
});

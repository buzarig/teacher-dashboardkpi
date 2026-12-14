import { afterEach, describe, expect, it, vi } from 'vitest';
import { log } from '@/lib/log';

function captureLine(fn: () => void): Record<string, unknown> {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
  fn();
  expect(spy).toHaveBeenCalledTimes(1);
  const line = spy.mock.calls[0]?.[0];
  expect(typeof line).toBe('string');
  return JSON.parse(line as string) as Record<string, unknown>;
}

describe('log', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one JSON line with the event and allowed fields', () => {
    const entry = captureLine(() =>
      log('sync.ingest', { formId: 'f1', count: 3, code: 'ok', durationMs: 12, status: 200 }),
    );
    expect(entry).toEqual({
      event: 'sync.ingest',
      formId: 'f1',
      count: 3,
      code: 'ok',
      durationMs: 12,
      status: 200,
    });
  });

  it('writes only the event when no fields are given', () => {
    expect(captureLine(() => log('app.start'))).toEqual({ event: 'app.start' });
  });

  it('drops keys that are not on the allow-list', () => {
    const fields = {
      formId: 'f1',
      answers: [{ title: 'Q', value: 'secret answer' }],
      name: 'Student Name',
      ip: '203.0.113.1',
    } as unknown as Parameters<typeof log>[1];
    const entry = captureLine(() => log('sync.ingest', fields));
    expect(entry).toEqual({ event: 'sync.ingest', formId: 'f1' });
    expect(entry).not.toHaveProperty('answers');
    expect(entry).not.toHaveProperty('name');
    expect(entry).not.toHaveProperty('ip');
  });
});

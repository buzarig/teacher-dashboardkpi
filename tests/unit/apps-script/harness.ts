import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

/**
 * Loads apps-script/Sync.gs into a node:vm context with fake Google services
 * (FormApp, UrlFetchApp, PropertiesService, LockService, ScriptApp, Utilities),
 * a captured console and a scripted clock.
 */

const SCRIPT_PATH = fileURLToPath(new URL('../../../apps-script/Sync.gs', import.meta.url));

export const VALID_SECRET = 's'.repeat(40);
export const VALID_APP_URL = 'https://dashboard.example.com';
export const START_TIME = Date.parse('2026-12-01T10:00:00.000Z');

// ---------- Fake Forms ----------

export interface FakeItem {
  getId(): number;
  getTitle(): string | null;
  getType(): string;
  asGridItem(): { getRows(): string[] };
  asCheckboxGridItem(): { getRows(): string[] };
}

export interface FakeItemSpec {
  id: number;
  title: string | null;
  type?: string;
  rows?: string[];
}

export function fakeItem(spec: FakeItemSpec): FakeItem {
  const rows = spec.rows ?? [];
  return {
    getId: () => spec.id,
    getTitle: () => spec.title,
    getType: () => spec.type ?? 'TEXT',
    asGridItem: () => ({ getRows: () => rows }),
    asCheckboxGridItem: () => ({ getRows: () => rows }),
  };
}

export interface FakeItemResponse {
  getItem(): FakeItem;
  getResponse(): unknown;
}

export interface FakeResponse {
  getId(): string;
  getTimestamp(): Date;
  getItemResponses(): FakeItemResponse[];
}

export function fakeResponse(
  id: string,
  timestamp: number | string,
  answers: Array<[FakeItem, unknown]> = [],
): FakeResponse {
  const ms = typeof timestamp === 'number' ? timestamp : Date.parse(timestamp);
  return {
    getId: () => id,
    getTimestamp: () => new Date(ms),
    getItemResponses: () =>
      answers.map(([item, value]) => ({ getItem: () => item, getResponse: () => value })),
  };
}

export interface FakeForm {
  title: string;
  items: FakeItem[];
  responses: FakeResponse[];
  /** When set, getResponses throws this error. */
  readError: Error | null;
  getTitle(): string;
  getItems(): FakeItem[];
  getResponses(date?: Date): FakeResponse[];
}

export function fakeForm(title: string, items: FakeItem[], responses: FakeResponse[] = []): FakeForm {
  const form: FakeForm = {
    title,
    items,
    responses,
    readError: null,
    getTitle: () => form.title,
    getItems: () => form.items,
    getResponses: (date?: Date) => {
      if (form.readError) throw form.readError;
      if (date === undefined) return form.responses.slice();
      const from = date.getTime();
      return form.responses.filter((r) => r.getTimestamp().getTime() >= from);
    },
  };
  return form;
}

// ---------- Fake HTTP ----------

export interface FetchCall {
  url: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  params: Record<string, unknown>;
  /** Parsed JSON payload, or undefined when the request had none. */
  body: unknown;
}

export interface ScriptedReply {
  code: number;
  body?: unknown;
}

/** Returns the reply for a request, or throws to simulate a network, DNS or timeout failure. */
export type Responder = (call: FetchCall) => ScriptedReply;

export interface ServerForm {
  formId: string;
  watermark?: string | null;
  since?: string | null;
  known?: Array<{ responseId: string; submittedAt: string }>;
}

export interface ServerOptions {
  batchSize?: number;
  overlapSeconds?: number;
  /** Optional override; return undefined to fall back to the default reply. */
  override?: (call: FetchCall) => ScriptedReply | undefined;
}

/** A responder that behaves like the app's Sync API for the given Connected Forms. */
export function syncServer(forms: ServerForm[], options: ServerOptions = {}): Responder {
  return (call) => {
    const overridden = options.override?.(call);
    if (overridden) return overridden;
    if (call.method === 'get' && call.path.startsWith('/api/sync/forms')) {
      return {
        code: 200,
        body: {
          contractVersion: 1,
          serverTime: new Date(START_TIME).toISOString(),
          mode: call.path.includes('mode=full') ? 'full' : 'incremental',
          batchSize: options.batchSize ?? 100,
          overlapSeconds: options.overlapSeconds ?? 600,
          forms: forms.map((f) => ({
            formId: f.formId,
            watermark: f.watermark ?? null,
            since: f.since ?? null,
            known: f.known ?? [],
          })),
        },
      };
    }
    if (call.method === 'post' && call.path === '/api/sync/submissions') {
      const body = call.body as { formId: string; submissions: unknown[] };
      return {
        code: 200,
        body: {
          ok: true,
          formId: body.formId,
          inserted: body.submissions.length,
          updated: 0,
          unchanged: 0,
          stale: 0,
          unmatched: 0,
          rejected: [],
        },
      };
    }
    if (call.method === 'post' && call.path === '/api/sync/errors') {
      return { code: 200, body: { ok: true } };
    }
    return { code: 404, body: { error: 'not_found' } };
  };
}

// ---------- Harness ----------

type ScriptFunction = (...args: unknown[]) => unknown;

export interface LogLine {
  level: 'log' | 'error' | 'warn' | 'info';
  message: string;
}

export interface FakeTrigger {
  handler: string;
  getHandlerFunction(): string;
}

export interface HarnessOptions {
  now?: number;
  /** Initial Script Properties; APP_URL and SYNC_SECRET default to valid values. */
  properties?: Record<string, string>;
  responder?: Responder;
}

export interface Harness {
  /** Calls a top-level function of Sync.gs by name. */
  call<T = unknown>(name: string, ...args: unknown[]): T;
  /** Evaluates an expression (e.g. a constant) inside the script context. */
  evaluate<T = unknown>(expression: string): T;
  clock: { now: number; set(ms: number): void; advance(ms: number): void };
  /** Form ID → Form, or an Error that FormApp.openById throws. A missing ID also throws. */
  forms: Map<string, FakeForm | Error>;
  /** Every FormApp.openById call, by Form ID. */
  openCalls: string[];
  /** Script Properties. */
  properties: Map<string, string>;
  /** Parsed JSON value of a Script Property, or undefined. */
  storedJson<T = unknown>(key: string): T | undefined;
  fetches: FetchCall[];
  setResponder(responder: Responder): void;
  logs: LogLine[];
  triggers: FakeTrigger[];
  lock: { available: boolean; held: boolean };
}

function toSignedBytes(buffer: Buffer): number[] {
  return Array.from(buffer, (b) => (b > 127 ? b - 256 : b));
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const properties = new Map<string, string>(
    Object.entries({ APP_URL: VALID_APP_URL, SYNC_SECRET: VALID_SECRET, ...options.properties }),
  );
  const forms = new Map<string, FakeForm | Error>();
  const openCalls: string[] = [];
  const fetches: FetchCall[] = [];
  const logs: LogLine[] = [];
  const triggers: FakeTrigger[] = [];
  const lock = { available: true, held: false };
  let responder: Responder = options.responder ?? syncServer([]);

  const clock = {
    now: options.now ?? START_TIME,
    set(ms: number) {
      clock.now = ms;
    },
    advance(ms: number) {
      clock.now += ms;
    },
  };

  class ScriptDate extends Date {
    constructor(value?: number | string | Date) {
      if (value === undefined) super(clock.now);
      else super(value);
    }

    static override now(): number {
      return clock.now;
    }
  }

  const FormApp = {
    openById(id: string) {
      openCalls.push(id);
      const form = forms.get(id);
      if (form === undefined) throw new Error('No item with the given ID could be found.');
      if (form instanceof Error) throw form;
      return form;
    },
  };

  const UrlFetchApp = {
    fetch(url: string, params: Record<string, unknown>) {
      const method = String(params.method ?? 'get').toLowerCase();
      const origin = /^https:\/\/[^/]+/.exec(url)?.[0] ?? '';
      const call: FetchCall = {
        url,
        method,
        path: url.slice(origin.length),
        headers: { ...(params.headers as Record<string, string> | undefined) },
        params: { ...params },
        body: typeof params.payload === 'string' ? JSON.parse(params.payload) : undefined,
      };
      fetches.push(call);
      const reply = responder(call);
      const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? null);
      return {
        getResponseCode: () => reply.code,
        getContentText: () => text,
      };
    },
  };

  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (key: string) => properties.get(key) ?? null,
      setProperties: (values: Record<string, string>) => {
        for (const [key, value] of Object.entries(values)) properties.set(key, String(value));
      },
      getKeys: () => Array.from(properties.keys()),
      deleteProperty: (key: string) => {
        properties.delete(key);
      },
    }),
  };

  const LockService = {
    getScriptLock: () => ({
      tryLock: () => {
        if (!lock.available || lock.held) return false;
        lock.held = true;
        return true;
      },
      releaseLock: () => {
        lock.held = false;
      },
    }),
  };

  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (trigger: FakeTrigger) => {
      const i = triggers.indexOf(trigger);
      if (i !== -1) triggers.splice(i, 1);
    },
    newTrigger: (handler: string) => {
      const builder = {
        timeBased: () => builder,
        everyMinutes: () => builder,
        create: () => {
          const trigger: FakeTrigger = { handler, getHandlerFunction: () => handler };
          triggers.push(trigger);
          return trigger;
        },
      };
      return builder;
    },
  };

  const Utilities = {
    DigestAlgorithm: { MD5: 'MD5' },
    computeDigest(algorithm: string, value: string): number[] {
      if (algorithm !== 'MD5') throw new Error('Unsupported digest algorithm: ' + algorithm);
      return toSignedBytes(createHash('md5').update(value, 'utf8').digest());
    },
    base64EncodeWebSafe(bytes: number[]): string {
      return Buffer.from(Array.from(bytes, (b) => b & 0xff))
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
    },
  };

  const capture =
    (level: LogLine['level']) =>
    (...args: unknown[]) => {
      logs.push({ level, message: args.map(String).join(' ') });
    };

  const context = vm.createContext({
    Date: ScriptDate,
    console: { log: capture('log'), error: capture('error'), warn: capture('warn'), info: capture('info') },
    FormApp,
    UrlFetchApp,
    PropertiesService,
    LockService,
    ScriptApp,
    Utilities,
  });
  vm.runInContext(readFileSync(SCRIPT_PATH, 'utf8'), context, { filename: 'Sync.gs' });

  return {
    call<T = unknown>(name: string, ...args: unknown[]): T {
      const fn = (context as Record<string, unknown>)[name];
      if (typeof fn !== 'function') throw new Error(`Sync.gs has no function ${name}`);
      return (fn as ScriptFunction)(...args) as T;
    },
    evaluate<T = unknown>(expression: string): T {
      return vm.runInContext(expression, context) as T;
    },
    clock,
    forms,
    openCalls,
    properties,
    storedJson<T = unknown>(key: string): T | undefined {
      const raw = properties.get(key);
      return raw === undefined ? undefined : (JSON.parse(raw) as T);
    },
    fetches,
    setResponder(next: Responder) {
      responder = next;
    },
    logs,
    triggers,
    lock,
  };
}

/**
 * Teacher Dashboard — скрипт синхронізації (окремий Google Apps Script).
 * Контракт синхронізації: версія 1. Версія скрипту: 2.
 *
 * Як це працює: кожні 5 хвилин скрипт перевіряє підключені форми в Google.
 * До застосунку він звертається лише тоді, коли є нові чи змінені подання,
 * коли треба повідомити про помилку (або про те, що вона зникла), і раз на
 * годину — для перевірки зв'язку. Так база даних не «прокидається» без потреби.
 *
 * Встановлення (докладно — у README):
 *  1. script.google.com → «Новий проєкт» → замініть вміст Code.gs цим файлом → «Зберегти».
 *  2. «Налаштування проєкту» → «Властивості скрипту» → додайте:
 *       APP_URL     = адреса застосунку, напр. https://my-dashboard.vercel.app
 *       SYNC_SECRET = той самий ключ, що й у Vercel (не менше 32 символів)
 *  3. Виберіть функцію checkSetup → «Виконати» → надайте дозволи.
 *  4. Виберіть функцію installTrigger → «Виконати» (один раз).
 *  Після підключення чи відключення форми в застосунку виберіть syncNow → «Виконати»,
 *  щоб зміна подіяла одразу (інакше — протягом години).
 */

const SCRIPT_VERSION = 2;
const HEARTBEAT_MS = 60 * 60 * 1000;         // перевірка зв'язку раз на годину
const RETRY_BASE_MS = 5 * 60 * 1000;         // повтор після збою: 5, 10, 20, 40, 60 хв
const RETRY_TOLERANCE_MS = 60 * 1000;        // тригер спрацьовує не секунда в секунду
const RUN_BUDGET_MS = 4.5 * 60 * 1000;       // ліміт одного запуску Apps Script — 6 хв
const FULL_SCAN_EVERY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_OVERLAP_MS = 10 * 60 * 1000;   // уточнюється відповіддю застосунку
const HTTP_TIMEOUT_SECONDS = 60;
const MAX_BATCH_BYTES = 3 * 1024 * 1024;     // ліміт тіла запиту у Vercel — 4,5 МБ
const MAX_SEEN_PER_FORM = 300;               // вміщується в 9 КБ на одну властивість
const NON_QUESTION_TYPES = ['PAGE_BREAK', 'SECTION_HEADER', 'IMAGE', 'VIDEO'];
const EMPTY_TITLE = '(без назви)';
const STATE_KEY = 'STATE';
const FORM_KEY_PREFIX = 'FORM_';

// ===================== Функції для меню «Виконати» =====================

/** Ручний запуск: завжди звертається до застосунку. */
function syncNow() {
  run_({ manual: true, full: false });
}

/** Обробник тригера (кожні 5 хвилин). Для ручного запуску використовуйте syncNow. */
function timerTick() {
  run_({ manual: false, full: false });
}

/** Ручна повна звірка всіх подань (для усунення проблем). */
function fullResyncNow() {
  run_({ manual: true, full: true });
}

/** Перевіряє налаштування: властивості, зв'язок із застосунком, доступ до форм, тригер. */
function checkSetup() {
  const cfg = readConfig_();
  const state = request_(cfg, 'get', '/api/sync/forms');
  console.log('Зв’язок із застосунком: OK. Підключених форм: ' + state.forms.length + '.');
  state.forms.forEach(function (f) {
    try {
      console.log('OK: ' + FormApp.openById(f.formId).getTitle());
    } catch (e) {
      console.log('ПОМИЛКА: форма ' + f.formId +
        ' — немає доступу на редагування або форму видалено (' + e.message + ').');
    }
  });
  const hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'timerTick';
  });
  console.log(hasTrigger ? 'Тригер встановлено.' : 'Тригер ще не створено — запустіть installTrigger.');
  console.log('Щоб одразу синхронізувати форми, запустіть syncNow.');
}

/** Створює (або перестворює) тригер: timerTick кожні 5 хвилин. */
function installTrigger() {
  readConfig_();
  uninstallTrigger();
  ScriptApp.newTrigger('timerTick').timeBased().everyMinutes(5).create();
  console.log('Готово: перевірка форм запускатиметься кожні 5 хвилин.');
}

/** Видаляє тригер синхронізації. */
function uninstallTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return ['timerTick', 'syncNow'].indexOf(t.getHandlerFunction()) !== -1; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

// ===================== Основний процес =====================

function run_(opts) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    console.log('Інший запуск ще триває — спробуйте за хвилину.');
    return;
  }
  try {
    const startedAt = Date.now();
    const cfg = readConfig_();
    const store = loadState_();
    const opened = {}; // formId -> Form або Error (кеш на один запуск)
    const reason = contactReason_(store, startedAt, opts, opened);
    if (!reason) {
      console.log('Нових чи змінених подань немає — до застосунку не звертаюся.');
      return;
    }
    console.log('Звертаюся до застосунку: ' + reason + '.');
    contact_(cfg, store, startedAt, opts, opened);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Вирішує без звернення до застосунку, чи треба звертатися.
 * Повертає причину (рядок) або null. Відкриває кожну відому форму.
 */
function contactReason_(store, now, opts, opened) {
  const m = store.meta;
  const overlapMs = m.overlapMs || DEFAULT_OVERLAP_MS;
  let formReason = null;
  Object.keys(store.forms).forEach(function (formId) {
    const r = checkForm_(formId, store.forms[formId], overlapMs, opened);
    if (r && !formReason) formReason = r;
  });

  if (opts.manual) return 'ручний запуск';
  if (!m.lastContactAt) return 'перший запуск';
  if (m.failures > 0) {
    const wait = Math.min(HEARTBEAT_MS, RETRY_BASE_MS * Math.pow(2, m.failures - 1)) - RETRY_TOLERANCE_MS;
    return now - (m.lastAttemptAt || 0) >= wait ? 'повторна спроба після збою' : null;
  }
  if (m.pending) return 'завершення доставки з минулого запуску';
  if (formReason) return formReason;
  if (now - m.lastContactAt >= HEARTBEAT_MS) return 'щогодинна перевірка зв’язку';
  return null;
}

/** Перевіряє одну форму локально. Повертає причину звернення або null. */
function checkForm_(formId, fs, overlapMs, opened) {
  let form;
  try {
    form = openForm_(formId, opened);
  } catch (e) {
    return fs.err === 'cannot_open_form' ? null : 'нова помилка форми';
  }
  let changed = false;
  try {
    const from = fs.wm - overlapMs;
    const responses = from > 0 ? form.getResponses(new Date(from)) : form.getResponses();
    let inWindow = 0;
    for (let i = 0; i < responses.length && !changed; i++) {
      const ts = responses[i].getTimestamp().getTime();
      if (ts > fs.wm) { changed = true; break; }
      if (ts < from) continue;
      inWindow++;
      if (fs.seen && fs.seen[digest_(responses[i].getId())] !== ts.toString(36)) changed = true;
    }
    if (!fs.seen && inWindow > fs.n) changed = true;
  } catch (e) {
    return fs.err === 'read_failed' ? null : 'нова помилка форми';
  }
  if (fs.err) return 'помилка форми зникла';
  return changed ? 'нові або змінені подання' : null;
}

/** Звертається до застосунку: отримує список форм і доставляє подання. */
function contact_(cfg, store, startedAt, opts, opened) {
  const m = store.meta;
  m.lastAttemptAt = startedAt;
  const full = opts.full || startedAt - (m.lastFullScanAt || 0) >= FULL_SCAN_EVERY_MS;

  let state;
  try {
    state = request_(cfg, 'get', '/api/sync/forms' + (full ? '?mode=full' : ''));
  } catch (e) {
    m.failures = (m.failures || 0) + 1;
    saveState_(store);
    console.error('Не вдалося отримати список форм. Перевірте APP_URL і SYNC_SECRET. ' + e.message);
    throw e; // Google надішле лист про невдале виконання
  }
  m.lastContactAt = Date.now();
  m.overlapMs = (state.overlapSeconds || DEFAULT_OVERLAP_MS / 1000) * 1000;

  const forms = {};
  let outOfTime = false;
  let postFailed = false;
  state.forms.forEach(function (f) {
    const prevErr = store.forms[f.formId] ? store.forms[f.formId].err : null;
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      outOfTime = true;
      forms[f.formId] = formState_(f, [], prevErr, m.overlapMs);
      return;
    }
    try {
      const r = syncForm_(cfg, state, f, startedAt, opened);
      forms[f.formId] = formState_(f, r.delivered, null, m.overlapMs);
      if (!r.complete) outOfTime = true;
    } catch (e) {
      const kind = e.kind || 'other';
      console.log('Форма ' + f.formId + ': ' + e.message);
      reportError_(cfg, f.formId, kind, e.message);
      if (kind === 'post_failed') postFailed = true;
      const persistentErr = kind === 'cannot_open_form' || kind === 'read_failed' ? kind : null;
      forms[f.formId] = formState_(f, e.delivered || [], persistentErr, m.overlapMs);
    }
  });

  store.forms = forms; // відключені форми зникають, нові з'являються
  m.pending = outOfTime;
  m.failures = postFailed ? (m.failures || 0) + 1 : 0;
  if (full && !outOfTime && !postFailed) m.lastFullScanAt = startedAt;
  saveState_(store);
  console.log(outOfTime || postFailed
    ? 'Частину роботи відкладено до наступного запуску.'
    : 'Синхронізацію завершено.');
}

/**
 * Синхронізує одну форму. Повертає { delivered: [{id, ts}], complete }.
 * Кидає помилку з полем kind: cannot_open_form | read_failed | post_failed.
 */
function syncForm_(cfg, state, f, startedAt, opened) {
  const form = openForm_(f.formId, opened);

  let title, index, pending;
  try {
    title = form.getTitle();
    index = buildQuestionIndex_(form);
    const known = {};
    (f.known || []).forEach(function (k) { known[k.responseId] = Date.parse(k.submittedAt); });
    const responses = f.since ? form.getResponses(new Date(f.since)) : form.getResponses();
    pending = responses.filter(function (r) {
      return known[r.getId()] !== r.getTimestamp().getTime();
    });
    pending.sort(function (a, b) { return a.getTimestamp().getTime() - b.getTimestamp().getTime(); });
  } catch (e) {
    throw withKind_(e, 'read_failed');
  }

  const delivered = [];
  let i = 0;
  do {
    if (i > 0 && Date.now() - startedAt > RUN_BUDGET_MS) {
      return { delivered: delivered, complete: false }; // решта — наступного запуску
    }
    const batch = [];
    let bytes = 0;
    while (i < pending.length && batch.length < state.batchSize) {
      let s;
      try {
        s = toSubmission_(pending[i], index);
      } catch (e) {
        const err = withKind_(e, 'read_failed');
        err.delivered = delivered;
        throw err;
      }
      const size = JSON.stringify(s).length * 2; // оцінка в байтах UTF-8 для кирилиці
      if (batch.length > 0 && bytes + size > MAX_BATCH_BYTES) break;
      batch.push(s);
      bytes += size;
      i++;
    }
    let res;
    try {
      res = request_(cfg, 'post', '/api/sync/submissions', {
        formId: f.formId,
        title: title,
        questions: index.titles,
        submissions: batch,
      });
    } catch (e) {
      e.delivered = delivered;
      throw e;
    }
    if (res && res.rejected && res.rejected.length) {
      console.log('Форма ' + f.formId + ': відхилено подань — ' + res.rejected.length + '.');
    }
    batch.forEach(function (s) { delivered.push({ id: s.responseId, ts: Date.parse(s.submittedAt) }); });
  } while (i < pending.length);

  return { delivered: delivered, complete: true };
}

// ===================== Локальний кеш (властивості скрипту) =====================

/** Стан форми після звернення: водяний знак сервера + доставлене, «бачені» подання у вікні. */
function formState_(f, delivered, err, overlapMs) {
  let wm = f.watermark ? Date.parse(f.watermark) : 0;
  delivered.forEach(function (d) { wm = Math.max(wm, d.ts); });
  const from = wm - overlapMs;
  const byId = {};
  (f.known || []).forEach(function (k) {
    const ts = Date.parse(k.submittedAt);
    if (ts >= from) byId[k.responseId] = ts;
  });
  delivered.forEach(function (d) { if (d.ts >= from) byId[d.id] = d.ts; });
  const ids = Object.keys(byId);
  let seen = null;
  if (ids.length <= MAX_SEEN_PER_FORM) {
    seen = {};
    ids.forEach(function (id) { seen[digest_(id)] = byId[id].toString(36); });
  }
  return { wm: wm, seen: seen, n: ids.length, err: err };
}

function loadState_() {
  const p = PropertiesService.getScriptProperties();
  const meta = JSON.parse(p.getProperty(STATE_KEY) || '{}');
  const forms = {};
  (meta.formIds || []).forEach(function (id) {
    const raw = p.getProperty(FORM_KEY_PREFIX + id);
    forms[id] = raw ? JSON.parse(raw) : { wm: 0, seen: {}, n: 0, err: null };
  });
  return { meta: meta, forms: forms };
}

function saveState_(store) {
  const p = PropertiesService.getScriptProperties();
  const existing = p.getKeys();
  const ids = Object.keys(store.forms);
  const props = {};
  ids.forEach(function (id) { props[FORM_KEY_PREFIX + id] = JSON.stringify(store.forms[id]); });
  store.meta.formIds = ids;
  props[STATE_KEY] = JSON.stringify(store.meta);
  p.setProperties(props); // APP_URL і SYNC_SECRET не змінюються
  existing.forEach(function (k) {
    if (k.indexOf(FORM_KEY_PREFIX) === 0 && !store.forms.hasOwnProperty(k.slice(FORM_KEY_PREFIX.length))) {
      p.deleteProperty(k);
    }
  });
}

function digest_(id) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, id);
  return Utilities.base64EncodeWebSafe(bytes).slice(0, 8);
}

function openForm_(formId, opened) {
  if (!opened.hasOwnProperty(formId)) {
    try {
      opened[formId] = FormApp.openById(formId);
    } catch (e) {
      opened[formId] = withKind_(e, 'cannot_open_form');
    }
  }
  if (opened[formId] instanceof Error) throw opened[formId];
  return opened[formId];
}

// ===================== Перетворення даних форми =====================

function buildQuestionIndex_(form) {
  const used = {};
  const titles = [];
  const byItemId = {};
  form.getItems().forEach(function (item) {
    if (NON_QUESTION_TYPES.indexOf(String(item.getType())) !== -1) return;
    const t = uniqueTitle_(item.getTitle(), used);
    titles.push(t);
    byItemId[item.getId()] = t;
  });
  return { titles: titles, byItemId: byItemId, used: used };
}

/** Перший заголовок без змін, наступні однакові — з « (2)», « (3)», … */
function uniqueTitle_(raw, used) {
  const base = raw === null || raw === undefined || String(raw) === '' ? EMPTY_TITLE : String(raw);
  let t = base;
  let n = 1;
  while (used[t]) {
    n++;
    t = base + ' (' + n + ')';
  }
  used[t] = true;
  return t;
}

function toSubmission_(response, index) {
  const usedHere = Object.assign({}, index.used);
  const answers = response.getItemResponses().map(function (ir) {
    const item = ir.getItem();
    let q = index.byItemId[item.getId()];
    if (q === undefined) q = uniqueTitle_(item.getTitle(), usedHere); // питання вже немає у формі
    return { q: q, a: toAnswerValue_(item, ir.getResponse()), itemId: item.getId() };
  });
  return {
    responseId: response.getId(),
    submittedAt: response.getTimestamp().toISOString(),
    answers: answers,
  };
}

function toAnswerValue_(item, v) {
  const type = String(item.getType());
  if (type === 'GRID') {
    const rows = item.asGridItem().getRows();
    return rows
      .map(function (row, i) { return v && v[i] ? row + ': ' + v[i] : null; })
      .filter(function (x) { return x !== null; });
  }
  if (type === 'CHECKBOX_GRID') {
    const rows = item.asCheckboxGridItem().getRows();
    return rows
      .map(function (row, i) {
        const cell = v && v[i];
        const values = Array.isArray(cell) ? cell.filter(String) : (cell ? [String(cell)] : []);
        return values.length ? row + ': ' + values.join(', ') : null;
      })
      .filter(function (x) { return x !== null; });
  }
  if (type === 'FILE_UPLOAD') {
    return (v || []).map(function (id) { return 'https://drive.google.com/open?id=' + id; });
  }
  if (Array.isArray(v)) return v.map(String);
  return v === null || v === undefined ? '' : String(v);
}

// ===================== HTTP та налаштування =====================

function readConfig_() {
  const p = PropertiesService.getScriptProperties();
  const rawUrl = String(p.getProperty('APP_URL') || '').trim();
  const m = rawUrl.match(/^(https:\/\/[^\/?#\s]+)/i);
  const secret = String(p.getProperty('SYNC_SECRET') || '').trim();
  if (!m) {
    throw new Error('Властивість APP_URL має містити адресу застосунку, що починається з https:// ' +
      '(напр. https://my-dashboard.vercel.app).');
  }
  if (secret.length < 32) {
    throw new Error('Властивість SYNC_SECRET не задана або коротша за 32 символи. Скопіюйте її з Vercel.');
  }
  return { url: m[1], secret: secret };
}

function request_(cfg, method, path, body) {
  const params = {
    method: method,
    headers: {
      Authorization: 'Bearer ' + cfg.secret,
      'X-Sync-Script-Version': String(SCRIPT_VERSION),
    },
    muteHttpExceptions: true,
    followRedirects: false,          // секрет не піде на іншу адресу
    timeoutSeconds: HTTP_TIMEOUT_SECONDS,
  };
  if (body !== undefined) {
    params.contentType = 'application/json';
    params.payload = JSON.stringify(body);
  }
  let res;
  try {
    res = UrlFetchApp.fetch(cfg.url + path, params);
  } catch (e) {
    // мережа, DNS, тайм-аут: також вважається невдалою доставкою (діє повтор із паузою)
    const err = new Error('Немає зв\u2019язку із застосунком: ' + String((e && e.message) || e));
    err.kind = 'post_failed';
    throw err;
  }
  const code = res.getResponseCode();
  let json = null;
  try { json = JSON.parse(res.getContentText()); } catch (e) { /* не JSON */ }
  if (code !== 200) {
    const err = new Error(describeHttpError_(code, json));
    err.kind = 'post_failed';
    throw err;
  }
  return json;
}

function describeHttpError_(code, json) {
  const detail = json && json.error ? ' (' + json.error + ')' : '';
  if (code === 401) return 'HTTP 401: SYNC_SECRET у скрипті не збігається з SYNC_SECRET у Vercel';
  if (code === 404 && json && json.error === 'unknown_form') return 'HTTP 404: форму не підключено в застосунку';
  if (code === 404) return 'HTTP 404: перевірте APP_URL';
  if (code === 409) return 'HTTP 409: форму відключено в застосунку';
  if (code >= 300 && code < 400) return 'HTTP ' + code + ': перенаправлення — перевірте APP_URL';
  if (code === 413) return 'HTTP 413: завеликий пакет подань';
  return 'HTTP ' + code + detail;
}

function reportError_(cfg, formId, kind, message) {
  try {
    request_(cfg, 'post', '/api/sync/errors', {
      formId: formId,
      kind: kind,
      message: String(message).slice(0, 1000),
    });
  } catch (e) {
    console.log('Не вдалося повідомити застосунок про помилку: ' + e.message);
  }
}

function withKind_(e, kind) {
  const err = new Error(String((e && e.message) || e));
  err.kind = kind;
  return err;
}

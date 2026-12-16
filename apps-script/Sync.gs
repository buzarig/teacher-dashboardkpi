const SCRIPT_VERSION = 2;
const HEARTBEAT_MS = 60 * 60 * 1000;
const RETRY_BASE_MS = 5 * 60 * 1000;
const RETRY_TOLERANCE_MS = 60 * 1000;
const RUN_BUDGET_MS = 4.5 * 60 * 1000;
const FULL_SCAN_EVERY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_OVERLAP_MS = 10 * 60 * 1000;
const HTTP_TIMEOUT_SECONDS = 60;
const MAX_BATCH_BYTES = 3 * 1024 * 1024;
const MAX_SEEN_PER_FORM = 300;
const NON_QUESTION_TYPES = ['PAGE_BREAK', 'SECTION_HEADER', 'IMAGE', 'VIDEO'];
const EMPTY_TITLE = '(без назви)';
const STATE_KEY = 'STATE';
const FORM_KEY_PREFIX = 'FORM_';

function syncNow() {
  run_({ manual: true, full: false });
}

function timerTick() {
  run_({ manual: false, full: false });
}

// Повна звірка всіх відповідей
function fullResyncNow() {
  run_({ manual: true, full: true });
}

function checkSetup() {
  const cfg = readConfig_();
  const state = request_(cfg, 'get', '/api/sync/forms');
  console.log('Зв’язок із застосунком: OK. Підключених форм: ' + state.forms.length + '.');
  state.forms.forEach(function (f) {
    try {
      console.log('OK: ' + FormApp.openById(f.formId).getTitle());
    } catch (e) {
      console.log(
        'ПОМИЛКА: форма ' +
          f.formId +
          ' — немає доступу на редагування або форму видалено (' +
          e.message +
          ').',
      );
    }
  });
  const hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'timerTick';
  });
  console.log(hasTrigger ? 'Тригер встановлено.' : 'Тригер ще не створено — запустіть installTrigger.');
  console.log('Щоб одразу синхронізувати форми, запустіть syncNow.');
}

// Запустити один раз після налаштування
function installTrigger() {
  readConfig_();
  uninstallTrigger();
  ScriptApp.newTrigger('timerTick').timeBased().everyMinutes(5).create();
  console.log('Готово: перевірка форм запускатиметься кожні 5 хвилин.');
}

function uninstallTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) {
      return ['timerTick', 'syncNow'].indexOf(t.getHandlerFunction()) !== -1;
    })
    .forEach(function (t) {
      ScriptApp.deleteTrigger(t);
    });
}

function run_(opts) {
  // Не запускаємо дві синхронізації одночасно
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    console.log('Інший запуск ще триває — спробуйте за хвилину.');
    return;
  }
  try {
    const startedAt = Date.now();
    const cfg = readConfig_();
    const store = loadState_();
    const opened = {};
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

function contactReason_(store, now, opts, opened) {
  const meta = store.meta;
  const overlapMs = meta.overlapMs || DEFAULT_OVERLAP_MS;
  let formReason = null;
  Object.keys(store.forms).forEach(function (formId) {
    const result = checkForm_(formId, store.forms[formId], overlapMs, opened);
    if (result && !formReason) formReason = result;
  });

  if (opts.manual) return 'ручний запуск';
  if (!meta.lastContactAt) return 'перший запуск';
  if (meta.failures > 0) {
    // Після збою збільшуємо паузу до години
    const retryDelay = RETRY_BASE_MS * Math.pow(2, meta.failures - 1);
    const wait = Math.min(HEARTBEAT_MS, retryDelay) - RETRY_TOLERANCE_MS;
    return now - (meta.lastAttemptAt || 0) >= wait ? 'повторна спроба після збою' : null;
  }
  if (meta.pending) return 'завершення доставки з минулого запуску';
  if (formReason) return formReason;
  if (now - meta.lastContactAt >= HEARTBEAT_MS) return 'щогодинна перевірка зв’язку';
  return null;
}

function checkForm_(formId, savedForm, overlapMs, opened) {
  let form;
  try {
    form = openForm_(formId, opened);
  } catch (e) {
    return savedForm.err === 'cannot_open_form' ? null : 'нова помилка форми';
  }
  let changed = false;
  try {
    const from = savedForm.wm - overlapMs;
    const responses = from > 0 ? form.getResponses(new Date(from)) : form.getResponses();
    let inWindow = 0;
    for (let i = 0; i < responses.length && !changed; i++) {
      const timestamp = responses[i].getTimestamp().getTime();
      if (timestamp > savedForm.wm) {
        changed = true;
        break;
      }
      if (timestamp < from) continue;
      inWindow++;
      if (savedForm.seen && savedForm.seen[digest_(responses[i].getId())] !== timestamp.toString(36))
        changed = true;
    }
    if (!savedForm.seen && inWindow > savedForm.n) changed = true;
  } catch (e) {
    return savedForm.err === 'read_failed' ? null : 'нова помилка форми';
  }
  if (savedForm.err) return 'помилка форми зникла';
  return changed ? 'нові або змінені подання' : null;
}

function contact_(cfg, store, startedAt, opts, opened) {
  const meta = store.meta;
  meta.lastAttemptAt = startedAt;
  const full = opts.full || startedAt - (meta.lastFullScanAt || 0) >= FULL_SCAN_EVERY_MS;

  let state;
  try {
    state = request_(cfg, 'get', '/api/sync/forms' + (full ? '?mode=full' : ''));
  } catch (e) {
    meta.failures = (meta.failures || 0) + 1;
    saveState_(store);
    console.error('Не вдалося отримати список форм. Перевірте APP_URL і SYNC_SECRET. ' + e.message);
    throw e;
  }
  meta.lastContactAt = Date.now();
  meta.overlapMs = (state.overlapSeconds || DEFAULT_OVERLAP_MS / 1000) * 1000;

  const forms = {};
  let outOfTime = false;
  let postFailed = false;
  state.forms.forEach(function (formInfo) {
    const prevErr = store.forms[formInfo.formId] ? store.forms[formInfo.formId].err : null;
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      outOfTime = true;
      forms[formInfo.formId] = formState_(formInfo, [], prevErr, meta.overlapMs);
      return;
    }
    try {
      const result = syncForm_(cfg, state, formInfo, startedAt, opened);
      forms[formInfo.formId] = formState_(formInfo, result.delivered, null, meta.overlapMs);
      if (!result.complete) outOfTime = true;
    } catch (e) {
      const kind = e.kind || 'other';
      console.log('Форма ' + formInfo.formId + ': ' + e.message);
      reportError_(cfg, formInfo.formId, kind, e.message);
      if (kind === 'post_failed') postFailed = true;
      const persistentErr = kind === 'cannot_open_form' || kind === 'read_failed' ? kind : null;
      forms[formInfo.formId] = formState_(formInfo, e.delivered || [], persistentErr, meta.overlapMs);
    }
  });

  store.forms = forms;
  meta.pending = outOfTime;
  meta.failures = postFailed ? (meta.failures || 0) + 1 : 0;
  if (full && !outOfTime && !postFailed) meta.lastFullScanAt = startedAt;
  saveState_(store);
  console.log(
    outOfTime || postFailed ? 'Частину роботи відкладено до наступного запуску.' : 'Синхронізацію завершено.',
  );
}

function syncForm_(cfg, state, f, startedAt, opened) {
  const form = openForm_(f.formId, opened);

  let title, index, pending;
  try {
    title = form.getTitle();
    index = buildQuestionIndex_(form);
    const known = {};
    (f.known || []).forEach(function (k) {
      known[k.responseId] = Date.parse(k.submittedAt);
    });
    const responses = f.since ? form.getResponses(new Date(f.since)) : form.getResponses();
    pending = responses.filter(function (r) {
      return known[r.getId()] !== r.getTimestamp().getTime();
    });
    pending.sort(function (a, b) {
      return a.getTimestamp().getTime() - b.getTimestamp().getTime();
    });
  } catch (e) {
    throw withKind_(e, 'read_failed');
  }

  const delivered = [];
  let i = 0;
  do {
    if (i > 0 && Date.now() - startedAt > RUN_BUDGET_MS) {
      return { delivered: delivered, complete: false };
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
      const size = JSON.stringify(s).length * 2;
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
    batch.forEach(function (s) {
      delivered.push({ id: s.responseId, ts: Date.parse(s.submittedAt) });
    });
  } while (i < pending.length);

  return { delivered: delivered, complete: true };
}

function formState_(f, delivered, err, overlapMs) {
  let wm = f.watermark ? Date.parse(f.watermark) : 0;
  delivered.forEach(function (d) {
    wm = Math.max(wm, d.ts);
  });
  const from = wm - overlapMs;
  const byId = {};
  (f.known || []).forEach(function (k) {
    const ts = Date.parse(k.submittedAt);
    if (ts >= from) byId[k.responseId] = ts;
  });
  delivered.forEach(function (d) {
    if (d.ts >= from) byId[d.id] = d.ts;
  });
  const ids = Object.keys(byId);
  let seen = null;
  if (ids.length <= MAX_SEEN_PER_FORM) {
    seen = {};
    ids.forEach(function (id) {
      seen[digest_(id)] = byId[id].toString(36);
    });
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
  ids.forEach(function (id) {
    props[FORM_KEY_PREFIX + id] = JSON.stringify(store.forms[id]);
  });
  store.meta.formIds = ids;
  props[STATE_KEY] = JSON.stringify(store.meta);
  p.setProperties(props);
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
    if (q === undefined) q = uniqueTitle_(item.getTitle(), usedHere);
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
      .map(function (row, i) {
        return v && v[i] ? row + ': ' + v[i] : null;
      })
      .filter(function (x) {
        return x !== null;
      });
  }
  if (type === 'CHECKBOX_GRID') {
    const rows = item.asCheckboxGridItem().getRows();
    return rows
      .map(function (row, i) {
        const cell = v && v[i];
        const values = Array.isArray(cell) ? cell.filter(String) : cell ? [String(cell)] : [];
        return values.length ? row + ': ' + values.join(', ') : null;
      })
      .filter(function (x) {
        return x !== null;
      });
  }
  if (type === 'FILE_UPLOAD') {
    return (v || []).map(function (id) {
      return 'https://drive.google.com/open?id=' + id;
    });
  }
  if (Array.isArray(v)) return v.map(String);
  return v === null || v === undefined ? '' : String(v);
}

function readConfig_() {
  const p = PropertiesService.getScriptProperties();
  const rawUrl = String(p.getProperty('APP_URL') || '').trim();
  const m = rawUrl.match(/^(https:\/\/[^\/?#\s]+)/i);
  const secret = String(p.getProperty('SYNC_SECRET') || '').trim();
  if (!m) {
    throw new Error(
      'Властивість APP_URL має містити адресу застосунку, що починається з https:// ' +
        '(напр. https://my-dashboard.vercel.app).',
    );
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
    followRedirects: false,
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
    const err = new Error('Немає зв\u2019язку із застосунком: ' + String((e && e.message) || e));
    err.kind = 'post_failed';
    throw err;
  }
  const code = res.getResponseCode();
  let json = null;
  try {
    json = JSON.parse(res.getContentText());
  } catch (e) {}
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
  if (code === 404 && json && json.error === 'unknown_form')
    return 'HTTP 404: форму не підключено в застосунку';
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

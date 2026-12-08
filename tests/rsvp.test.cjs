const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../integration/Code.gs'), 'utf8');
const HEADERS = ['Дата ответа', 'Фамилия и имя', 'Присутствие в ЗАГСе', 'Напитки', 'Другой напиток', 'ID ответа'];
function server() {
  const rows = [HEADERS.slice()];
  let locked = false;
  const sheet = {
    getLastRow: () => rows.length,
    getRange: (row, col, height = 1, width = 1) => ({
      getValues: () => rows.slice(row - 1, row - 1 + height).map(r => r.slice(col - 1, col - 1 + width)),
      createTextFinder: id => ({ matchEntireCell: () => ({ findNext: () => rows.slice(row - 1, row - 1 + height).find(r => r[col - 1] === id) || null }) }),
      setNumberFormat: () => {}
    }),
    appendRow: row => rows.push(Array.from(row))
  };
  const context = vm.createContext({
    console: { error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'test-sheet' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }), flush() {} },
    LockService: { getScriptLock: () => ({ waitLock: () => { locked = true; }, releaseLock: () => { locked = false; } }) },
    ContentService: { MimeType: { JSON: 'json', JAVASCRIPT: 'js' }, createTextOutput: text => ({ text, setMimeType(type) { this.type = type; return this; } }) }
  });
  vm.runInContext(source, context);
  return { context, rows, locked: () => locked };
}
const payload = overrides => ({ requestId: '12345678-1234-4123-8123-123456789abc', wedding: 'aleksandr-ekaterina-2027-02-27', name: 'Тестовый Гость', attendance: 'Да', drinks: ['Белое вино', 'Шампанское'], other: '', website: '', ...overrides });
const post = (s, p) => JSON.parse(s.context.doPost({ postData: { contents: JSON.stringify(p) } }).text);

test('saves all answers, serializes simultaneous writes and deduplicates retries', () => {
  const s = server();
  assert.equal(post(s, payload()).ok, true);
  assert.equal(post(s, payload()).ok, true);
  assert.equal(s.rows.length, 2);
  assert.deepEqual(s.rows[1].slice(1, 5), ['Тестовый Гость', 'Да', 'Белое вино, Шампанское', '']);
  assert.equal(s.locked(), false);
});
test('rejects missing and invalid answers and unrelated wedding payloads', () => {
  for (const invalid of [{ name: ' ' }, { attendance: 'maybe' }, { drinks: ['unknown'] }, { drinks: [], other: '' }, { wedding: 'other' }, { website: 'spam' }, { requestId: 'bad' }, { other: 'x'.repeat(151) }]) {
    const s = server();
    assert.equal(post(s, payload(invalid)).ok, false);
    assert.equal(s.rows.length, 1);
  }
});
test('allows a custom drink and preserves a negative registry answer', () => {
  const s = server();
  assert.equal(post(s, payload({ attendance: 'Нет', drinks: [], other: 'Сок' })).ok, true);
  assert.equal(s.rows[1][2], 'Нет');
  assert.equal(s.rows[1][4], 'Сок');
});
test('stores formula-like text as plain text', () => {
  const s = server();
  post(s, payload({ name: '=IMPORTXML("https://example.com")', other: '+123' }));
  assert.equal(s.rows[1][1][0], "'");
  assert.equal(s.rows[1][4], "'+123");
});
test('GET reveals only status and does not execute an arbitrary callback', () => {
  const s = server();
  const p = payload(); post(s, p);
  const response = s.context.doGet({ parameter: { action: 'status', requestId: p.requestId, callback: 'rsvp_' + 'a'.repeat(32) } });
  assert.match(response.text, /"ok":true/);
  assert.equal(response.type, 'js');
  assert.doesNotMatch(response.text, /Тестовый|Гость|Белое|Шампанское/);
  const unsafe = s.context.doGet({ parameter: { action: 'status', requestId: p.requestId, callback: 'alert(1)' } });
  assert.equal(unsafe.type, 'json');
  assert.equal(JSON.parse(unsafe.text).ok, true);
});
test('sheet header mismatch prevents writing and releases the lock', () => {
  const s = server(); s.rows[0][1] = 'Wrong';
  assert.equal(post(s, payload()).ok, false);
  assert.equal(s.rows.length, 1);
  assert.equal(s.locked(), false);
});

function client({ endpoint = 'https://script.google.com/macros/s/test/exec', answer = {}, result = { ok: true }, networkError = false } = {}) {
  const listeners = {};
  const status = { textContent: '', dataset: {} };
  const button = { disabled: false, textContent: '' };
  const inputs = [{ disabled: false }, { disabled: false }];
  const data = { guest_name: 'Тестовый Гость', registry_attendance: 'Да', drinks: ['Белое вино'], other_drink: '', website: '', ...answer };
  const posts = [];
  let serial = 0;
  let nextResult = result;
  let scriptChecks = 0;
  const form = { reportValidity: () => true, querySelector: () => button, querySelectorAll: () => inputs, setAttribute() {}, removeAttribute() {}, addEventListener: (name, fn) => { listeners[name] = fn; } };
  const win = { RSVP_CONFIG: { endpoint } };
  const ctx = vm.createContext({
    window: win, URL, AbortController,
    crypto: { randomUUID: () => '12345678-1234-4123-8123-' + String(++serial).padStart(12, '0') },
    FormData: class { get(key) { return data[key]; } getAll(key) { return data[key]; } },
    setTimeout, clearTimeout,
    fetch: async (url, options) => { posts.push(JSON.parse(options.body)); if (networkError) throw new Error('network'); return { type: 'opaque' }; },
    document: {
      getElementById: id => id === 'rsvp-form' ? form : status,
      createElement: () => ({ remove() {} }),
      head: { appendChild: script => { scriptChecks++; const url = new URL(script.src); const response = { requestId: url.searchParams.get('requestId'), ...nextResult }; queueMicrotask(() => win[url.searchParams.get('callback')](response)); } }
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/rsvp.js'), 'utf8'), ctx);
  return { submit: () => listeners.submit({ preventDefault() {} }), status, button, inputs, posts, data, setResult: r => { nextResult = r; }, checks: () => scriptChecks };
}

test('client does not send when configuration or drink answer is missing', async () => {
  const noConfig = client({ endpoint: '' }); await noConfig.submit();
  assert.equal(noConfig.posts.length, 0);
  assert.equal(noConfig.status.dataset.state, 'error');
  const noDrinks = client({ answer: { drinks: [], other_drink: '' } }); await noDrinks.submit();
  assert.equal(noDrinks.posts.length, 0);
  assert.match(noDrinks.status.textContent, /напиток/);
});
test('opaque POST is not reported as success without a confirmed row; retry reuses ID', async () => {
  const c = client({ result: { ok: false, error: 'Не сохранено' } });
  await c.submit();
  assert.equal(c.status.dataset.state, 'error');
  assert.equal(c.button.disabled, false);
  assert.equal(c.inputs[0].disabled, false);
  c.setResult({ ok: true }); await c.submit();
  assert.equal(c.posts[0].requestId, c.posts[1].requestId);
  assert.equal(c.status.dataset.state, 'success');
  assert.equal(c.button.disabled, true);
  assert.equal(c.inputs[0].disabled, true);
});
test('client confirms a saved row even if POST redirect fails', async () => {
  const c = client({ networkError: true }); await c.submit();
  assert.equal(c.checks(), 1);
  assert.equal(c.status.dataset.state, 'success');
});
test('editing the answer after a failure creates a new request ID', async () => {
  const c = client({ result: { ok: false, error: 'Не сохранено' } });
  await c.submit(); c.data.guest_name = 'Другой Гость'; await c.submit();
  assert.notEqual(c.posts[0].requestId, c.posts[1].requestId);
});

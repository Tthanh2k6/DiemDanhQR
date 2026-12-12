// Offline checks of google-apps-script.js against a small in-memory Google Sheet. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../google-apps-script.js', import.meta.url), 'utf8');

function load({ rows, key = '', link = 'https://script.google.com/macros/s/AB/exec', pasted = '', noSheet = false, locked = false } = {}) {
  const data = rows ?? [['Mã', 'Danh xưng', 'Họ tên', 'Lớp'], ['HS001', '', 'Nguyễn Minh Anh', 'Toán 7'], ['HS002', 'Anh', 'Trần Gia Bảo', '']];
  const props = { ...(key && { KEY: key }), ...(link && { LINK: link }) };
  const alerts = [], dialogs = [], log = [];
  const range = (r, c) => {
    const o = {};
    for (const f of ['setNumberFormat', 'setBackground', 'setFontWeight', 'setHorizontalAlignment']) o[f] = () => o;
    o.setValue = (v) => { log.push('write'); while (data.length < r) data.push([]); data[r - 1][c - 1] = v; const w = Math.max(...data.map(x => x.length)); data.forEach(x => { for (let i = 0; i < w; i++) x[i] ??= ''; }); return o; };
    return o;
  };
  const sheet = { getDataRange: () => ({ getValues: () => data.map(r => [...r]) }), getRange: range, autoResizeColumn() {} };
  const ss = { getSheetByName: () => (noSheet ? null : sheet), getSpreadsheetTimeZone: () => 'America/New_York' };
  const ui = { alert: (...a) => { log.push('alert'); alerts.push(a); return 'OK'; }, prompt: () => { log.push('prompt'); return { getSelectedButton: () => 'OK', getResponseText: () => pasted }; }, ButtonSet: {}, Button: { OK: 'OK' }, showModalDialog: (h, t) => dialogs.push([t, h.html]) };
  const out = (s) => ({ text: s, setMimeType() { return this; } });
  const g = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ui, flush() { log.push('flush'); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !locked, releaseLock() {} }) },
    ContentService: { createTextOutput: out, MimeType: { JSON: 'json' } },
    HtmlService: { createTemplateFromFile() { throw new Error('no file'); }, createHtmlOutput: (html) => ({ html, setWidth() { return this; }, setHeight() { return this; } }) },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/WRONG404/exec' }) },
    Utilities: { getUuid: () => '0123abcd-0123-abcd-0123-abcd01234567', formatDate: (d, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d).map(x => [x.type, x.value])); return `${p.day}-${p.month}-${p.year}`; } },
  });
  vm.runInContext(CODE, g);
  return { data, props, alerts, dialogs, log, g, get: (parameter) => { const r = g.doGet({ parameter }); return r.text ? JSON.parse(r.text) : r; } };
}

test('a scan marks x under the chosen day and returns the name', () => {
  const s = load();
  assert.equal(s.get({ scannedId: 'HS002', selectedDate: '2026-12-12' }).result, 'SUCCESS: Anh Trần Gia Bảo');
  assert.equal(s.data[0][4], '12-12-2026');
  assert.equal(s.data[2][4], 'x');
  assert.equal(s.data[1][4], '');
});

test('the same day reuses its column, another day gets a new one', () => {
  const s = load();
  s.get({ scannedId: 'HS001', selectedDate: '2026-12-12' });
  s.get({ scannedId: 'HS002', selectedDate: '2026-12-12' });
  s.get({ scannedId: 'HS001', selectedDate: '2026-12-13' });
  assert.deepEqual(s.data[0].slice(4), ['12-12-2026', '13-12-2026']);
});

test('a header that Sheets turned into a date is recognised in the sheet time zone', () => {
  const s = load({ rows: [['Mã', '', 'Họ tên', '', new Date('2026-12-12T05:00:00Z')], ['HS001', '', 'An', '', '']] });
  s.get({ scannedId: 'HS001', selectedDate: '2026-12-12' });
  assert.equal(s.data[0].length, 5);
  assert.equal(s.data[1][4], 'x');
});

test('an unknown card or bad date writes nothing', () => {
  const s = load();
  assert.match(s.get({ scannedId: 'HS999', selectedDate: '2026-12-12' }).result, /Không tìm thấy ID/);
  for (const d of [undefined, '', '12/12/2026', 'x']) assert.match(s.get({ scannedId: 'HS001', selectedDate: d }).result, /^ERROR/);
  assert.equal(s.data[0].length, 4);
});

test('with a key set, a wrong or missing key can neither write nor list names', () => {
  const s = load({ key: 'k1' });
  for (const key of [undefined, '', 'K1', 'k12']) {
    assert.match(s.get({ scannedId: 'HS001', selectedDate: '2026-12-12', key }).result, /Sai khoá/);
    const l = s.get({ list: '1', key });
    assert.match(l.result, /Sai khoá/); assert.equal(l.people, undefined);
    assert.match(s.get({ scannedId: 'TEST_CONN', key }).result, /Sai khoá/);
  }
  assert.equal(s.data[0].length, 4);
  assert.match(s.get({ scannedId: 'HS001', selectedDate: '2026-12-12', key: 'k1' }).result, /^SUCCESS/);
  assert.deepEqual(s.get({ list: '1', key: 'k1' }).people[1], ['HS002', 'Anh Trần Gia Bảo', '']);
});

test('an old sheet without a key keeps working but never lists names', () => {
  const s = load();
  assert.match(s.get({ scannedId: 'TEST_CONN' }).result, /CONNECTION_OK/);
  assert.equal(s.get({ list: '1' }).people, undefined);
});

test('a busy sheet and a missing sheet answer with an error', () => {
  assert.match(load({ locked: true }).get({ scannedId: 'HS001', selectedDate: '2026-12-12' }).result, /đang bận/);
  assert.match(load({ noSheet: true }).get({ scannedId: 'HS001', selectedDate: '2026-12-12' }).result, /Không tìm thấy sheet/);
});

test('codes continue after the highest one, skip blank rows and report duplicates', () => {
  const s = load({ rows: [['Mã', '', 'Họ tên', ''], ['HS009', '', 'A', ''], ['', '', 'B', ''], ['', '', '', ''], ['GT01', '', 'C', ''], ['GT01', '', 'D', ''], ['', '', 'E', '']] });
  s.g.capMa();
  assert.deepEqual(s.data.slice(1).map(r => r[0]), ['HS009', 'HS010', '', 'GT01', 'GT01', 'HS011']);
  assert.match(s.alerts[0][0], /2 người[\s\S]*GT01/);
});

test('codes past 999 keep all their digits', () => {
  const s = load({ rows: [['Mã', '', 'Họ tên', ''], ['HS999', '', 'A', ''], ['', '', 'B', '']] });
  s.g.capMa();
  assert.equal(s.data[2][0], 'HS1000');
});

test('the phone setup code carries the link with a fresh key', () => {
  const s = load();
  s.g.ketNoiDienThoai();
  assert.match(s.props.KEY, /^[0-9a-f]{20}$/);
  assert.ok(s.dialogs[0][1].includes('#ket-noi=' + encodeURIComponent('https://script.google.com/macros/s/AB/exec?key=' + s.props.KEY)));
});

test('codes are written to the sheet before the message box waits for OK', () => {
  // Seen on a real Google Sheet: the box said "done" while column A was still empty
  const s = load({ rows: [['Mã', '', 'Họ tên', ''], ['', '', 'An', ''], ['', '', 'Bình', '']] });
  s.g.capMa();
  assert.deepEqual(s.log, ['write', 'write', 'flush', 'alert']);
});

test('a name pasted over the header row is reported instead of skipped', () => {
  const s = load({ rows: [['Mã', '', 'Nguyễn Minh Anh', 'Toán 7'], ['', '', 'Trần Gia Bảo', 'Toán 7']] });
  s.g.capMa();
  assert.match(s.alerts[0][0], /C1[\s\S]*Nguyễn Minh Anh/);
  assert.equal(s.data[1][0], '');
});

test('the pasted link is used and remembered, never the one Google reports', () => {
  // On a real Sheet getService().getUrl() returned another deployment that answers 404
  const s = load({ link: '', pasted: ' https://script.google.com/macros/s/GOOD/exec ' });
  s.g.ketNoiDienThoai(); s.g.inThe();
  assert.deepEqual(s.log, ['prompt']);
  for (const [, html] of s.dialogs) { assert.ok(html.includes('GOOD')); assert.ok(!html.includes('WRONG404')); assert.ok(html.includes('&scannedId=TEST_CONN')); }
});

test('a wrong link is refused and can be entered again', () => {
  for (const pasted of ['', 'https://script.google.com/macros/s/AB/dev', 'https://evil.example/exec', 'https://script.google.com/macros/s/A"B /exec']) {
    const s = load({ link: '', pasted });
    s.g.ketNoiDienThoai();
    assert.equal(s.dialogs.length, 0); assert.equal(s.props.LINK, undefined);
  }
  const s = load({ link: 'https://script.google.com/macros/s/OLD/exec', pasted: 'https://script.google.com/macros/s/NEW/exec' });
  s.g.nhapLaiLink();
  assert.ok(s.dialogs[0][1].includes('NEW'));
});

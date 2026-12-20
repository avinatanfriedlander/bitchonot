// השער לגיליון (gateway/Api.js) נבדק מחוץ לגוגל: טוענים אותו עם תחליפים לשירותי Apps Script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../gateway/Api.js', import.meta.url), 'utf8');

function gateway({ authCode = 200, user = { id: 'u1', email: 'staff2@example.test' }, members = [{ user_id: 'u1' }], membersCode = 200 } = {}) {
  const calls = { fetch: [], fns: [] };
  const store = new Map();
  const ctx = {
    T: { users: 'לוח - משתמשים' },
    ss_: () => ({ getSheetByName: () => ({ getLastRow: () => 3, getRange: () => ({ getValues: () => [['staff1@example.test', 'אבינתן'], ['Staff2@example.test ', 'רפאל']] }) }) }),
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ body: s, setMimeType() { return this; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => store.get(k) ?? null, put: (k, v) => store.set(k, v) }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha' },
      computeDigest: (_a, s) => [...Buffer.from(String(s))],
      base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
    },
    UrlFetchApp: {
      fetch: (url, opt) => {
        calls.fetch.push({ url, auth: opt.headers.Authorization });
        if (url.includes('/auth/v1/user')) return { getResponseCode: () => authCode, getContentText: () => JSON.stringify(user) };
        // כמו Supabase האמיתי: בקשה לעמודה שלא קיימת בטבלת members מחזירה 400.
        const sel = (url.match(/[?&]select=([^&]*)/) || [])[1] || '*';
        const cols = ['email', 'display_name', 'role', 'user_id', '*'];
        if (sel.split(',').some((c) => !cols.includes(c))) return { getResponseCode: () => 400, getContentText: () => '{"message":"column does not exist"}' };
        return { getResponseCode: () => membersCode, getContentText: () => JSON.stringify(members) };
      },
    },
  };
  for (const f of ['getData', 'answerPending', 'saveClient', 'addRequest', 'hideItem', 'unhideItem', 'addTask']) {
    ctx[f] = (...args) => { calls.fns.push({ f, args, user: ctx.API_USER_ }); return { f, user: ctx.API_USER_ }; };
  }
  ctx.logo = () => 'secret-ish';
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  return { post, calls, ctx };
}
const TOKEN = 'aaa.bbb.ccc';

test('rejects missing token', () => {
  const g = gateway();
  const r = g.post({ fn: 'getData', args: [] });
  assert.equal(r.ok, false); assert.equal(r.code, 'auth');
  assert.equal(g.calls.fetch.length, 0);
});

test('rejects bad token', () => {
  const r = gateway({ authCode: 401 }).post({ token: TOKEN, fn: 'getData' });
  assert.equal(r.ok, false); assert.equal(r.code, 'auth');
});

test('rejects non-member (signed up with a listed email but not bound in members)', () => {
  const g = gateway({ members: [] });
  const r = g.post({ token: TOKEN, fn: 'getData' });
  assert.equal(r.ok, false); assert.equal(r.code, 'forbidden');
  assert.ok(g.calls.fetch[1].url.includes('user_id=eq.u1'));
  assert.equal(g.calls.fns.length, 0);
});

test('rejects email not in users tab', () => {
  const r = gateway({ user: { id: 'u9', email: 'someone@gmail.com' } }).post({ token: TOKEN, fn: 'getData' });
  assert.equal(r.ok, false); assert.equal(r.code, 'forbidden');
});

test('rejects unknown fn', () => {
  const g = gateway();
  for (const fn of ['logo', 'ss_', 'doPost', 'constructor', '__proto__']) {
    const r = g.post({ token: TOKEN, fn });
    assert.equal(r.ok, false); assert.equal(r.code, 'fn', fn);
  }
  assert.equal(g.calls.fns.length, 0);
});

test('runs allowed fn as user', () => {
  const g = gateway();
  const r = g.post({ token: TOKEN, fn: 'answerPending', args: ['p1', 'כן', false] });
  assert.equal(r.ok, true);
  assert.deepEqual(g.calls.fns, [{ f: 'answerPending', args: ['p1', 'כן', false], user: 'רפאל' }]);
  assert.equal(g.calls.fetch[0].auth, 'Bearer ' + TOKEN);
});

test('caches verified token', () => {
  const g = gateway();
  g.post({ token: TOKEN, fn: 'getData' });
  g.post({ token: TOKEN, fn: 'getData' });
  assert.equal(g.calls.fetch.length, 2);
  assert.equal(g.calls.fns.length, 2);
});

test('error inside fn returns message, not crash', () => {
  const g = gateway();
  g.ctx.saveClient = () => { throw new Error('השורה בגיליון זזה. רענן ונסה שוב.'); };
  const r = g.post({ token: TOKEN, fn: 'saveClient', args: [3, 'x', {}] });
  assert.deepEqual(r, { ok: false, code: 'err', error: 'השורה בגיליון זזה. רענן ונסה שוב.' });
});

test('user is cleared after each request', () => {
  const g = gateway();
  g.post({ token: TOKEN, fn: 'getData' });
  assert.equal(g.ctx.API_USER_, '');
});

test('member check asks only for columns that exist (a real member gets in)', () => {
  const g = gateway();
  const r = g.post({ token: TOKEN, fn: 'getData' });
  assert.equal(r.ok, true, r.error);
});

test('members lookup failure is a server error, not a missing membership', () => {
  const r = gateway({ membersCode: 500 }).post({ token: TOKEN, fn: 'getData' });
  assert.equal(r.ok, false); assert.equal(r.code, 'err');
});

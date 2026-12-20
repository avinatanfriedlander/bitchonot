// בניית השער: Code.js של לוח הבקרה עובר שני שינויים קטנים בלבד.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformCode } from '../gateway/build.mjs';

const CODE = readFileSync(new URL('../../לוח-בקרה/אפליקציה/Code.js', import.meta.url), 'utf8');

test('transformCode: user comes from the gateway, app doGet is renamed', () => {
  const out = transformCode(CODE);
  assert.match(out, /function requireUser_\(\) \{\n  if \(API_USER_\) return API_USER_;/);
  assert.doesNotMatch(out, /function doGet\(/);
  assert.match(out, /function doGet_app_\(/);
  assert.equal(out.length - CODE.length, '\n  if (API_USER_) return API_USER_;'.length + '_app_'.length);
});

test('transformCode: fails loudly when Code.js changed shape', () => {
  assert.throws(() => transformCode('function other() {}'), /requireUser_/);
});

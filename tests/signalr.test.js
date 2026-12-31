import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backendUrl, BACKEND_URL } from '../src/js/config.js';
import { encodeMessage, decodeMessages, hubHttpUrl, hubWsUrl } from '../src/js/signalr.js';
import { codeFromQr } from '../src/js/qr-link.js';
import qrcode from '../src/js/qr-gen.js';

test('آدرس بک‌اند: پارامتر تست، محلی و تولیدی از یک جا', () => {
  assert.equal(
    backendUrl('?backend=http://127.0.0.1:5080/', 'atymri.github.io'),
    'http://127.0.0.1:5080',
  );
  assert.equal(backendUrl('', 'localhost'), 'http://127.0.0.1:5080');
  assert.equal(backendUrl('', '127.0.0.1'), 'http://127.0.0.1:5080');
  assert.equal(backendUrl('', 'atymri.github.io'), BACKEND_URL);
  // فرانت هم‌مبدأ با بک‌اند: همان origin، حتی روی HTTP تا قبل از فعال شدن HTTPS
  assert.equal(
    backendUrl('', 'mimesh-kon.runasp.net', 'http://mimesh-kon.runasp.net'),
    'http://mimesh-kon.runasp.net',
  );
  assert.equal(
    backendUrl('', 'mimesh-kon.runasp.net', 'https://mimesh-kon.runasp.net'),
    'https://mimesh-kon.runasp.net',
  );
});

test('پروتکل SignalR: پیام‌ها با جداکنندهٔ رکورد رفت‌وبرگشت می‌کنند', () => {
  const wire = encodeMessage({ type: 6 }) + encodeMessage({ type: 1, target: 'RoomUpdated', arguments: [{ code: '1234' }] });
  const messages = decodeMessages(wire);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].type, 6);
  assert.equal(messages[1].arguments[0].code, '1234');
  assert.deepEqual(decodeMessages(''), []);
});

test('آدرس هاب: https به wss و http به ws تبدیل می‌شود', () => {
  assert.equal(hubHttpUrl('https://example.runasp.net/'), 'https://example.runasp.net/hubs/room');
  assert.equal(
    hubWsUrl('https://example.runasp.net', 'tok en'),
    'wss://example.runasp.net/hubs/room?id=tok%20en',
  );
  assert.equal(
    hubWsUrl('http://127.0.0.1:5080', 'abc'),
    'ws://127.0.0.1:5080/hubs/room?id=abc',
  );
  // توکن JWT در کوئری access_token می‌رود تا هاب بدون ورود باز نشود.
  assert.equal(
    hubWsUrl('https://example.runasp.net', 'abc', 'jwt.token'),
    'wss://example.runasp.net/hubs/room?id=abc&access_token=jwt.token',
  );
});

test('QR لابی لینک ورود است و اسکنش کد اتاق را می‌دهد', () => {
  assert.equal(codeFromQr('https://mimesh-kon.runasp.net/?room=4829'), '4829');
  assert.equal(codeFromQr('4829'), '4829');
  assert.equal(codeFromQr('https://example.com/?room=abc'), null);
  assert.equal(codeFromQr('سلام'), null);
  const qr = qrcode(0, 'M');
  qr.addData('https://mimesh-kon.runasp.net/?room=4829');
  qr.make();
  assert.ok(qr.getModuleCount() >= 21);
});

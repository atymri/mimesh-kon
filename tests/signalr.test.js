import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backendUrl, BACKEND_URL } from '../src/js/config.js';
import { encodeMessage, decodeMessages, hubHttpUrl, hubWsUrl } from '../src/js/signalr.js';

test('آدرس بک‌اند: پارامتر تست، محلی و تولیدی از یک جا', () => {
  assert.equal(
    backendUrl('?backend=http://127.0.0.1:5080/', 'atymri.github.io'),
    'http://127.0.0.1:5080',
  );
  assert.equal(backendUrl('', 'localhost'), 'http://127.0.0.1:5080');
  assert.equal(backendUrl('', '127.0.0.1'), 'http://127.0.0.1:5080');
  assert.equal(backendUrl('', 'atymri.github.io'), BACKEND_URL);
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
});

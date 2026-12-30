import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BROKERS, brokerUrls, topic, encStr, encLen, packet,
  makeEnvelope, openEnvelope,
} from '../src/js/mqtt.js';

test('هفت واسطه با fallback؛ اولی روی پورت ۴۴۳', () => {
  assert.equal(BROKERS.length, 7);
  assert.match(BROKERS[0], /:443\//);
  assert.deepEqual(brokerUrls(''), BROKERS);
  assert.deepEqual(
    brokerUrls('?mqtt=ws%3A%2F%2F127.0.0.1%3A9001'),
    ['ws://127.0.0.1:9001'],
  );
});

test('topic اتاق زیر پیشوند sandbox است', () => {
  assert.equal(topic('4829', 'in'), 'sandbox/mimesh-kon/4829/in');
  assert.equal(topic('4829', 'out/g-1'), 'sandbox/mimesh-kon/4829/out/g-1');
});

test('کدگذاری MQTT: رشته و طول متغیر و بسته', () => {
  assert.deepEqual(encStr('MQTT'), [0, 4, 77, 81, 84, 84]);
  assert.deepEqual(encLen(0), [0]);
  assert.deepEqual(encLen(127), [127]);
  assert.deepEqual(encLen(128), [128, 1]);
  assert.deepEqual(encLen(16384), [128, 128, 1]);
  assert.deepEqual([...packet(0xc0, [])], [0xc0, 0]);
  const pub = packet(0x30, [...encStr('a/b'), ...new TextEncoder().encode('hi')]);
  assert.equal(pub[0], 0x30);
  assert.equal(pub[1], pub.length - 2);
});

test('پاکت پیام: تکراری روی واسطهٔ دوم حذف می‌شود', () => {
  const seen = new Map();
  const env = makeEnvelope('{"t":"join"}', 'mid-1');
  assert.equal(openEnvelope(env, seen), '{"t":"join"}');
  assert.equal(openEnvelope(env, seen), null);
  assert.equal(openEnvelope('1', seen), '1'); // پیام خام alive
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { login } from '../src/js/auth.js';

test('خطای شبکه فارسی است، نه Failed to fetch', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    await assert.rejects(login('atymri', '12345678'),
      /به سرور وصل نشدیم\. اینترنتت رو چک کن و دوباره بزن\./);
  } finally { globalThis.fetch = old; }
});

test('فیلدها و دکمه‌ها ۵۶ پیکسل و بدون فشرده‌شدن در ستون صفحه‌اند', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /--ctl:56px/);
  assert.match(css, /\.btn,input,\.sheet button\{height:var\(--ctl\);min-height:var\(--ctl\);flex:none\}/);
  assert.match(css, /\.codeInput\{height:var\(--ctl\)/);
});

import { avatarHtml, resolveAvatar, qrSvg, renderScan, renderGame } from '../src/js/ui.js';

test('عکس پروفایل از دامنهٔ بک‌اند خوانده می‌شود، نه دامنهٔ فرانت', () => {
  assert.equal(resolveAvatar('/assets/profile/gus-fring-we-are-not-the-same.jpg'),
    'https://mimesh-kon.runasp.net/assets/profile/gus-fring-we-are-not-the-same.jpg');
  assert.match(avatarHtml('/api/users/x/avatar?v=1'),
    /src="https:\/\/mimesh-kon\.runasp\.net\/api\/users\/x\/avatar\?v=1"/);
  assert.equal(resolveAvatar(null), null);
});

test('قاب اسکن نوار و آیکون اضافه ندارد و ویدیو تمام‌قاب است', () => {
  const app = { innerHTML: '', querySelector: () => null };
  renderScan(app, { errMsg: '', onJoin() {}, onBack() {} });
  assert.doesNotMatch(app.innerHTML, /<svg/);
  assert.match(app.innerHTML, /<video id="scan-video"/);
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.scanFrame video\{position:absolute;inset:0;width:100%;height:100%/);
});

test('QR حاشیهٔ سفید استاندارد دارد تا سریع خوانده شود', () => {
  assert.match(qrSvg('https://mimesh-kon.runasp.net/?room=9296'), /viewBox="-4 -4 /);
});

test('لابی بنر خطای تکراری بالای صفحه ندارد', () => {
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const S = {
    phase: 'lobby', code: '9296', judgeId: null, round: 1, sentence: '',
    players: [
      { id: '1', name: 'امیرمهدی', username: 'atymri', avatarUrl: '/assets/profile/gus-fring-we-are-not-the-same.jpg', ready: true, host: true, connected: true, score: 0 },
      { id: '2', name: 'موشعلی', username: 'mosh', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
    ],
    submitted: [], judgingCards: [], myHand: [],
  };
  renderGame(app, {
    S, me: { id: '1' }, isHost: true, selected: null, judgePick: null,
    errMsg: 'هنوز نمی‌شه شروع کرد: برای شروع حداقل 3 نفر لازمه و الان 2 نفر توی اتاقن.',
    draft: '', joinUrl: 'https://mimesh-kon.runasp.net/?room=9296',
    handlers: { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} },
  });
  assert.doesNotMatch(app.innerHTML, /errbox/);
  assert.doesNotMatch(app.innerHTML, /هنوز نمی‌شه شروع کرد/);
  assert.match(app.innerHTML, /برای شروع حداقل ۳ نفر لازمه/);
  assert.match(app.innerHTML, /mimesh-kon\.runasp\.net\/assets\/profile\//);
});

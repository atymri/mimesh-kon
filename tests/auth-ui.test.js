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

test('قضاوت: کارت‌ها یک اندازه‌اند، بازیکن فرستنده را می‌بیند و قاضی نه', () => {
  const players = [
    { id: '1', name: 'سارا', username: 'sara', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: '/assets/profile/x.jpg', ready: true, host: false, connected: true, score: 0 },
    { id: '3', name: 'رضا', username: 'reza', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const base = {
    phase: 'judging', code: '9296', judgeId: '1', round: 1, sentence: 'وقتی…',
    players, submitted: ['2', '3'], myHand: [],
    judgingCards: [{ slot: 0, card: 1, owner: '2' }, { slot: 1, card: 2, owner: '3' }],
  };
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderGame(app, { S: base, me: { id: '2' }, isHost: false, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers });
  assert.match(app.innerHTML, /meme uniform/);
  assert.match(app.innerHTML, /مینا \(تو\)/);
  assert.match(app.innerHTML, /رضا/);
  assert.match(app.innerHTML, /قاضی داره انتخاب می‌کنه/);
  // نمای قاضی: سرور صاحب را نفرستاده و نامی زیر کارت نیست.
  const judgeS = { ...base, judgingCards: base.judgingCards.map((c) => ({ ...c, owner: null })) };
  renderGame(app, { S: judgeS, me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers });
  assert.match(app.innerHTML, /data-slot="0"/);
  assert.doesNotMatch(app.innerHTML, /class="who"/);
  assert.doesNotMatch(app.innerHTML, /مینا|رضا/);
});

test('کارت یک‌اندازه ۴:۳ و انیمیشن‌ها با reduced-motion خاموش می‌شوند', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.meme\.uniform>img\{aspect-ratio:4\/3;object-fit:cover/);
  assert.match(css, /@keyframes deal/);
  assert.match(css, /@keyframes fly/);
  assert.match(css, /@keyframes meme-pop/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('جملهٔ قاضی در انتخاب کارت و انتظار انتخاب قاضی یک اندازهٔ استاندارد است', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.prompt p\{font-size:24px;line-height:1\.4\}/);
  assert.doesNotMatch(css, /\.bigPrompt p\{font-size:/);
});

test('مقیاس تایپوگرافی همهٔ صفحه‌ها یک پله کوچک‌تر است', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /body\{[^}]*font-size:15px;line-height:1\.5/);
  assert.match(css, /\.logo\{font-size:56px/);
  assert.match(css, /\.tagline\{[^}]*font-size:18px/);
  assert.match(css, /h1\{font-size:28px/);
  assert.match(css, /\.btn\{[^}]*font-size:16px/);
  assert.match(css, /\.btn\.quick\{[^}]*font-size:21px/);
  assert.match(css, /label\{[^}]*font-size:13px/);
  assert.match(css, /\.player\{padding:var\(--s2\) 0;font-size:15px\}/);
  assert.match(css, /\.memeSheet p\{[^}]*font-size:32px/);
  assert.match(css, /--ctl:56px/);
});

import { renderHomeIn } from '../src/js/ui.js';

test('خانه ترکیب ۲ است: بازی سریع بزرگ، ساخت اتاق، ورود و اسکن دوتکه', () => {
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderHomeIn(app, {
    user: { displayName: 'امیرمهدی', username: 'atymri', avatarUrl: null },
    errMsg: '', onQuick() {}, onCreate() {}, onJoin() {}, onScan() {}, onProfile() {},
  });
  assert.match(app.innerHTML, /btn primary quick" id="quick"/);
  assert.match(app.innerHTML, /بازی سریع/);
  assert.match(app.innerHTML, /joinRow/);
  assert.ok(app.innerHTML.indexOf('بازی سریع') < app.innerHTML.indexOf('ساخت اتاق'));
  assert.ok(app.innerHTML.indexOf('ساخت اتاق') < app.innerHTML.indexOf('ورود با کد'));
  assert.doesNotMatch(app.innerHTML, /بات/);
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.btn\.quick\{height:72px/);
  assert.match(css, /\.joinRow\{display:flex/);
});

test('بازی سریع: جستجو و لابی بدون QR و کد و دکمهٔ شروع‌اند', () => {
  const players = [
    { id: '1', name: 'امیرمهدی', username: 'atymri', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'سارا', username: 'Sara.K_92', avatarUrl: '/assets/profile/leonardo-dicaprio-cheers.jpg', ready: false, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const base = { code: '7777', quick: true, judgeId: null, round: 0, sentence: '', players, submitted: [], judgingCards: [], myHand: [] };
  renderGame(app, { S: { ...base, phase: 'searching' }, me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers });
  assert.match(app.innerHTML, /داریم بازیکن پیدا می‌کنیم/);
  assert.match(app.innerHTML, /Sara\.K_92/);
  assert.doesNotMatch(app.innerHTML, /qrbox|شروع بازی|بات/);
  renderGame(app, { S: { ...base, phase: 'lobby' }, me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers });
  assert.match(app.innerHTML, /همه اومدن/);
  assert.doesNotMatch(app.innerHTML, /qrbox|شروع بازی|بات/);
});

test('انیمیشن فقط هنگام ورود به صفحه است و رندر دوباره کنفتی ندارد', () => {
  const players = [
    { id: '1', name: 'سارا', username: 'sara', avatarUrl: null, ready: true, host: true, connected: true, score: 1 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const classes = new Set();
  const app = {
    innerHTML: '', querySelector: () => null, querySelectorAll: () => [],
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
  };
  const S = {
    phase: 'result', code: '7777', quick: true, judgeId: '2', round: 1, sentence: 'وقتی…',
    players, submitted: ['1'], judgingCards: [], myHand: [], winner: { owner: '1', card: 3 },
  };
  renderGame(app, { S, me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers, animate: true });
  assert.ok(classes.has('enter'));
  assert.match(app.innerHTML, /confetti/);
  renderGame(app, { S, me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers, animate: false });
  assert.ok(!classes.has('enter'));
  assert.doesNotMatch(app.innerHTML, /confetti/);
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.wrap\.enter \.prompt p\{animation:/);
  assert.match(css, /\.wrap\.enter \.memeSheet\{animation:/);
  assert.match(css, /\.player\.newPlayer\{animation:/);
  assert.doesNotMatch(css, /\.searchList \.player\{animation:/);
});

test('وضعیت نامرتب و رقابت تایمر نتیجه در فرانت مهار شده‌اند', () => {
  const main = readFileSync(new URL('../src/js/main.js', import.meta.url), 'utf8');
  assert.match(main, /state\.seq <= S\.seq/);
  assert.match(main, /if \(!S\.quick && \(me\.id === S\.judgeId \|\| isHost\(\)\)\)/);
  assert.match(main, /target === 'Advance' && S && S\.phase !== 'result'/);
  // انتخاب کارت با فرستادن بقیه از نو ساخته نمی‌شود و اسکرول دست حفظ می‌شود.
  assert.match(main, /state\.phase === 'submit' && me\.id !== state\.judgeId/);
  assert.match(main, /hand\.scrollTop = handScroll/);
});

test('ابعاد کارت‌ها رزرو می‌شود تا دست هنگام لود عکس نپرد', async () => {
  const { CARDS, cardSize } = await import('../src/js/data.js');
  assert.ok(CARDS.every((c) => c.w > 0 && c.h > 0));
  assert.match(cardSize(0), /width="\d+" height="\d+"/);
});

test('انتخاب کارت: راهنما دقیق است و متن دست ثابت نیست', () => {
  const players = [
    { id: '1', name: 'قاضی', username: 'judge', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderGame(app, {
    S: { phase: 'submit', code: '7777', judgeId: '1', round: 1, sentence: 'وقتی…', players, submitted: [], judgingCards: [], myHand: [0, 1, 2] },
    me: { id: '2' }, isHost: false, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /<p class="handNote">کارت خنده‌دارتر رو انتخاب کن<\/p>/);
  assert.doesNotMatch(app.innerHTML, /دستت ثابته/);
});

test('رتبه‌بندی نهایی همه را نشان می‌دهد، قاضی راند آخر هم هست', () => {
  const players = [
    { id: '1', name: 'امیرمهدی', username: 'atymri', avatarUrl: null, ready: true, host: true, connected: true, score: 2 },
    { id: '2', name: 'سارا', username: 'sara', avatarUrl: null, ready: true, host: false, connected: true, score: 3 },
    { id: '3', name: 'رضا', username: 'reza', avatarUrl: null, ready: true, host: false, connected: true, score: 1 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderGame(app, {
    S: { phase: 'ended', code: '7777', quick: false, judgeId: '3', round: 6, sentence: '', players, submitted: [], judgingCards: [], myHand: [], endMsg: '' },
    me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.equal((app.innerHTML.match(/class="rank/g) || []).length, 3);
  assert.match(app.innerHTML, /سارا قهرمان شد/);
  assert.match(app.innerHTML, /رضا/);
  assert.doesNotMatch(app.innerHTML, /قاضی این دست بود/);

  // دو قهرمان یا بیشتر فعل جمع می‌گیرند.
  players[0].score = 3;
  renderGame(app, {
    S: { phase: 'ended', code: '7777', quick: false, judgeId: '3', round: 6, sentence: '', players, submitted: [], judgingCards: [], myHand: [], endMsg: '' },
    me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /امیرمهدی و سارا قهرمان شدن/);
  assert.doesNotMatch(app.innerHTML, /قهرمان شد!/);

  players[2].score = 3;
  renderGame(app, {
    S: { phase: 'ended', code: '7777', quick: false, judgeId: '3', round: 6, sentence: '', players, submitted: [], judgingCards: [], myHand: [], endMsg: '' },
    me: { id: '1' }, isHost: true, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /امیرمهدی، سارا و رضا قهرمان شدن/);
});

test('دست دو ستون جدا دارد و فقط عمودی با نوار کناری اسکرول می‌شود', () => {
  const players = [
    { id: '1', name: 'قاضی', username: 'judge', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderGame(app, {
    S: { phase: 'submit', code: '7777', judgeId: '1', round: 1, sentence: 'وقتی…', players, submitted: [], judgingCards: [], myHand: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
    me: { id: '2' }, isHost: false, selected: null, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.equal((app.innerHTML.match(/class="handCol"/g) || []).length, 2);
  assert.equal((app.innerHTML.match(/data-card=/g) || []).length, 10);
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  // ستون‌بندی CSS با ارتفاع ثابت کارت‌ها را افقی بیرون می‌زد؛ دیگر نیست.
  assert.doesNotMatch(css, /\.hand\{[^}]*columns:/);
  assert.match(css, /\.hand\{[^}]*overflow-y:auto;overflow-x:hidden/);
  assert.match(css, /\.hand\{[^}]*scrollbar-width:thin/);
  assert.match(css, /\.hand::-webkit-scrollbar\{width:6px\}/);
  assert.doesNotMatch(css, /\.hand::-webkit-scrollbar\{display:none\}/);
});

test('ثبت جمله مقدار تکست‌باکس را می‌فرستد و خطایش ساکت نمی‌ماند', () => {
  const ui = readFileSync(new URL('../src/js/ui.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/js/main.js', import.meta.url), 'utf8');
  assert.match(ui, /handlers\.sendSentence\(ta \? ta\.value : undefined\)/);
  assert.match(main, /sendSentence: \(text\) => act\('SubmitSentence', typeof text === 'string' \? text : \(selectedSentence \|\| draft\)\)/);
  // پاسخ نیامدن سرور و خطای عملیات هر دو پیام دیده‌شدنی دارند، نه سکوت.
  assert.match(main, /ثبت نشد؛ اینترنتت رو چک کن و دوباره بزن/);
  assert.match(main, /Promise\.race/);
  // راند تازه draft جملهٔ قبلی را نگه نمی‌دارد.
  assert.match(main, /if \(!S \|\| S\.round !== state\.round\) draft = ''/);
});

test('کارت‌ها برای صفحه‌خوان اسم شماره‌دار و وضعیت انتخاب دارند', () => {
  const players = [
    { id: '1', name: 'قاضی', username: 'judge', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], classList: { toggle() {} } };
  renderGame(app, {
    S: { phase: 'submit', code: '7777', judgeId: '1', round: 1, sentence: 'وقتی…', players, submitted: [], judgingCards: [], myHand: [0, 1, 2] },
    me: { id: '2' }, isHost: false, selected: 1, judgePick: null, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /aria-label="کارت ۱"/);
  assert.match(app.innerHTML, /aria-label="کارت ۲"[^>]*|aria-pressed="true" aria-label="کارت ۲"/);
  assert.equal((app.innerHTML.match(/aria-pressed="true"/g) || []).length, 1);
  renderGame(app, {
    S: { phase: 'judging', code: '7777', judgeId: '2', round: 1, sentence: 'وقتی…', players, submitted: ['1'],
      judgingCards: [{ slot: 0, card: 0, owner: null }, { slot: 1, card: 1, owner: null }], myHand: [] },
    me: { id: '2' }, isHost: false, selected: null, judgePick: 1, errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /aria-label="کارت ناشناس ۱"/);
  assert.match(app.innerHTML, /aria-label="کارت ناشناس ۲"/);
});

test('فیلد ۱۶ پیکسل است، شبکهٔ پروفایل در گوشی باریک سرریز نمی‌کند و خطا اعلام می‌شود', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/js/ui.js', import.meta.url), 'utf8');
  assert.match(css, /input\{height:var\(--ctl\)[^}]*font-size:16px/);
  assert.match(css, /\.pickGrid\{display:grid;grid-template-columns:repeat\(5,1fr\)/);
  assert.match(ui, /class="errbox" role="alert"/);
  assert.doesNotMatch(css, /input:focus\{[^}]*outline:none/);
});

test('دو حالت جمله: ساخت اتاق و انتخاب سه جملهٔ آماده', async () => {
  const { renderCreateMode } = await import('../src/js/ui.js');
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderCreateMode(app, { mode: 'players', errMsg: '', onMode() {}, onSubmit() {}, onBack() {} });
  assert.match(app.innerHTML, /جمله از کجا بیاد؟/);
  assert.match(app.innerHTML, /modeOpt sel" data-mode="players"/);
  assert.match(app.innerHTML, /جمله آماده/);
  const players = [
    { id: '1', name: 'قاضی', username: 'judge', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'مینا', username: 'mina', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, refreshSentences() {}, selectSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  renderGame(app, {
    S: { phase: 'writing', code: '7777', judgeId: '1', round: 1, sentence: '', sentenceMode: 'ready',
      sentenceOptions: ['جملهٔ یک', 'جملهٔ دو', 'جملهٔ سه'], players, submitted: [], judgingCards: [], myHand: [] },
    me: { id: '1' }, isHost: true, selected: null, judgePick: null, selectedSentence: 'جملهٔ دو',
    errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.equal((app.innerHTML.match(/data-sentence=/g) || []).length, 3);
  assert.match(app.innerHTML, /یه جمله انتخاب کن/);
  assert.match(app.innerHTML, /جمله‌های دیگه ↻/);
  assert.doesNotMatch(app.innerHTML, /<textarea/);
});

test('بازی سریع: قاضی انسانی جمله می‌نویسد و متن انتظار طبیعی است', () => {
  const players = [
    { id: '1', name: 'امیرمهدی', username: 'atymri', avatarUrl: null, ready: true, host: true, connected: true, score: 0 },
    { id: '2', name: 'سارا', username: 'Sara.K_92', avatarUrl: null, ready: true, host: false, connected: true, score: 0 },
  ];
  const handlers = { leave() {}, intent() {}, start() {}, again() {}, send() {}, sendSentence() {}, refreshSentences() {}, selectSentence() {}, pick() {}, selectCard() {}, selectSlot() {}, draft() {} };
  const app = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const base = { phase: 'writing', code: '7777', quick: true, round: 1, sentence: '',
    sentenceMode: 'players', sentenceOptions: [], players, submitted: [], judgingCards: [], myHand: [] };

  renderGame(app, {
    S: { ...base, judgeId: '1' }, me: { id: '1' }, isHost: true,
    selected: null, judgePick: null, selectedSentence: null,
    errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /جمله‌ت رو بنویس/);
  assert.match(app.innerHTML, /<textarea id="sentence"/);
  assert.match(app.innerHTML, /ثبت جمله/);
  assert.doesNotMatch(app.innerHTML, /داره جمله/);

  renderGame(app, {
    S: { ...base, judgeId: '2' }, me: { id: '1' }, isHost: true,
    selected: null, judgePick: null, selectedSentence: null,
    errMsg: '', draft: '', joinUrl: '', handlers,
  });
  assert.match(app.innerHTML, /سارا داره جمله<br>می‌نویسه…/);
  assert.doesNotMatch(app.innerHTML, /آماده می‌شه/);
});

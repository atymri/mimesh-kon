import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CARDS, ROUNDS, HAND, COLLAGE } from '../src/js/data.js';
import { PROFILE_MEMES } from '../src/js/auth.js';
import {
  createLobby, addPlayer, toggleReady, dropPlayer, viewFor,
  startGame, submitSentence, submitCard, pickWinner, advance,
} from '../src/js/game.js';

// rng قطعی برای تست: همیشه اولین گزینه
const rand0 = () => 0;

function lobby3() {
  const S = createLobby('4829', { id: 'host', name: 'میزبان' });
  addPlayer(S, 'g1', 'سارا');
  addPlayer(S, 'g2', 'رضا');
  toggleReady(S, 'g1');
  toggleReady(S, 'g2');
  return S;
}

test('داده: ۲۲۲ کارت دستچین‌شده، عکس‌ها فایل واقعی‌اند', () => {
  assert.ok(CARDS.length >= 220, `فقط ${CARDS.length} کارت`);
  assert.equal(new Set(CARDS.map((c) => c.name)).size, CARDS.length);
  for (const c of CARDS) {
    assert.match(c.img, /^assets\/memes\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL('../' + c.img, import.meta.url)), c.img);
  }
  // پنج میم کلاژ صفحهٔ اصلی همه در مجموعه‌اند.
  assert.equal(COLLAGE.length, 5);
  assert.ok(COLLAGE.every((i) => i >= 0 && i < CARDS.length));
});

test('عکس پروفایل: ۱۰ میم موکاپ، همه فایل واقعی‌اند', () => {
  assert.equal(PROFILE_MEMES.length, 10);
  for (const m of PROFILE_MEMES) {
    assert.ok(existsSync(new URL(`../assets/profile/${m}.jpg`, import.meta.url)), m);
  }
});

test('ورود: اتاق پر و وسط بازی رد می‌شود', () => {
  const S = lobby3();
  addPlayer(S, 'g3', 'الف'); addPlayer(S, 'g4', 'ب'); addPlayer(S, 'g5', 'ج');
  assert.equal(addPlayer(S, 'g6', 'د'), 'اتاق پره.');
  const S2 = lobby3();
  startGame(S2, rand0);
  assert.equal(addPlayer(S2, 'late', 'دیر'), 'بازی شروع شده، نمی‌تونی وسطش بیای.');
});

test('شروع: قاضی راند اول تصادفی، دست ۱۰ کارته برای بقیه، اول قاضی جمله می‌نویسد', () => {
  const S = lobby3();
  assert.equal(startGame(S, rand0), true);
  assert.equal(S.judgeId, 'host');
  assert.equal(S.phase, 'writing');
  assert.equal(S.round, 1);
  assert.equal(S.sentence, '');
  assert.equal(HAND, 10);
  assert.equal(S.hands.g1.length, 10);
  assert.equal(S.hands.g2.length, 10);
  assert.equal(S.hands.host, undefined); // قاضی کارت ندارد
  // کارت تکراری بین دست‌ها نیست.
  assert.equal(S.hands.g1.filter((c) => S.hands.g2.includes(c)).length, 0);
});

test('جمله را فقط قاضی می‌نویسد و تا ثبتش کارت فرستاده نمی‌شود', () => {
  const S = lobby3();
  startGame(S, rand0);
  assert.equal(submitCard(S, 'g1', S.hands.g1[0]), false);
  assert.equal(submitSentence(S, 'g1', 'جملهٔ من'), false);
  assert.equal(submitSentence(S, 'host', '   '), false);
  assert.equal(submitSentence(S, 'host', 'x'.repeat(141)), false);
  assert.equal(submitSentence(S, 'host', '  وقتی ساعت سه صبحه…  '), true);
  assert.equal(S.sentence, 'وقتی ساعت سه صبحه…');
  assert.equal(S.phase, 'submit');
});

test('شروع بدون آماده بودن یا با نفر کم انجام نمی‌شود', () => {
  const S = createLobby('1111', { id: 'host', name: 'م' });
  addPlayer(S, 'g1', 'س');
  assert.equal(startGame(S, rand0), false);
  addPlayer(S, 'g2', 'ر');
  assert.equal(startGame(S, rand0), false); // آماده نیستند
});

test('دور کامل: داوری با صاحب معلوم، امتیاز و دست تازهٔ ۱۰ کارته', () => {
  const S = lobby3();
  startGame(S, rand0);
  const firstHands = { g1: [...S.hands.g1], g2: [...S.hands.g2] };
  submitSentence(S, 'host', 'جملهٔ راند یک');
  assert.equal(submitCard(S, 'host', 0), false); // قاضی کارت نمی‌فرستد
  assert.equal(submitCard(S, 'g1', 999), false); // کارتِ نداشته
  assert.equal(submitCard(S, 'g1', S.hands.g1[0]), true);
  assert.equal(S.phase, 'submit');
  assert.equal(submitCard(S, 'g2', S.hands.g2[0]), true);
  assert.equal(S.phase, 'judging');
  assert.equal(pickWinner(S, 'g1', 'g1'), false); // فقط قاضی
  assert.equal(pickWinner(S, 'host', 'g2'), true);
  assert.equal(S.phase, 'result');
  assert.equal(S.players.find((p) => p.id === 'g2').score, 1);
  assert.equal(advance(S, 'g1', 'host', rand0), false);
  assert.equal(advance(S, 'host', 'host', rand0), true);
  assert.equal(S.round, 2);
  assert.equal(S.phase, 'writing'); // راند بعد با نوشتن جملهٔ قاضی
  assert.equal(S.judgeId, 'g1'); // قاضی نوبتی به ترتیب ورود می‌چرخد
  assert.equal(S.hands.g1, undefined); // قاضی این راند کارت ندارد
  assert.equal(S.hands.host.length, 10);
  assert.equal(S.hands.g2.length, 10);
  assert.equal(S.hands.g2.filter((c) => firstHands.g2.includes(c)).length, 0);
});

test('شش دور تا پایان، هر راند دست تازهٔ ۱۰ کارته و قاضی نوبتی', () => {
  const S = lobby3();
  startGame(S, rand0);
  const order = ['host', 'g1', 'g2'];
  const seen = { host: new Set(), g1: new Set(), g2: new Set() };
  for (let r = 1; r <= ROUNDS; r++) {
    const judge = order[(r - 1) % order.length];
    assert.equal(S.judgeId, judge);
    assert.equal(S.phase, 'writing');
    assert.equal(S.hands[judge], undefined);
    for (const id of order.filter((x) => x !== judge)) {
      assert.equal(S.hands[id].length, 10);
      assert.equal(new Set(S.hands[id]).size, 10);
      assert.equal(S.hands[id].filter((c) => seen[id].has(c)).length, 0);
      S.hands[id].forEach((c) => seen[id].add(c));
    }
    submitSentence(S, judge, `جملهٔ راند ${r}`);
    for (const p of S.players.filter((x) => x.id !== judge)) {
      submitCard(S, p.id, S.hands[p.id][0]);
    }
    assert.equal(S.phase, 'judging');
    pickWinner(S, judge, Object.keys(S.subs)[0]);
    advance(S, 'host', 'host', rand0);
  }
  assert.equal(S.phase, 'ended');
  const total = S.players.reduce((a, p) => a + p.score, 0);
  assert.equal(total, ROUNDS);
});

test('نمای مهمان: دست خودش را می‌بیند، کارت بقیه تا قضاوت پنهان است', () => {
  const S = lobby3();
  startGame(S, rand0);
  submitSentence(S, 'host', 'جمله');
  submitCard(S, 'g1', S.hands.g1[0]);
  const v = viewFor(S, 'g2');
  assert.equal(v.myHand.length, 10);
  assert.equal(v.hands, undefined);
  assert.equal(v.seenHands, undefined);
  assert.equal(v.deck, undefined);
  assert.equal(v.subs.g1, true); // فقط معلوم است فرستاده
});

test('رفتن قاضی وسط بازی: نفر بعدی همان راند قاضی می‌شود و بازی نمی‌خوابد', () => {
  const S = lobby3();
  startGame(S, rand0);
  dropPlayer(S, 'host', rand0);
  assert.equal(S.phase, 'writing');
  assert.equal(S.judgeId, 'g1');
  assert.equal(S.hands.g1, undefined);
  assert.equal(S.hands.g2.length, 10);
});

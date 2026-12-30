import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CARDS, ROUNDS, HAND, COLLAGE } from '../src/js/data.js';
import { avatarDataUri } from '../src/js/avatar.js';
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

test('داده: حداقل ۵۰ کارت تمیز تازه، عکس‌ها فایل واقعی‌اند', () => {
  assert.ok(CARDS.length >= 50, `فقط ${CARDS.length} کارت`);
  assert.equal(new Set(CARDS.map((c) => c.name)).size, CARDS.length);
  for (const c of CARDS) {
    assert.match(c.img, /^assets\/memes\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL('../' + c.img, import.meta.url)), c.img);
  }
  // پنج میم کلاژ صفحهٔ اصلی همه در مجموعه‌اند.
  assert.equal(COLLAGE.length, 5);
  assert.ok(COLLAGE.every((i) => i >= 0 && i < CARDS.length));
});

test('آواتار DiceBear برای هر اسم ثابت است', () => {
  assert.equal(avatarDataUri('سارا'), avatarDataUri('سارا'));
  assert.match(avatarDataUri('سارا'), /^data:image\/svg\+xml/);
  assert.notEqual(avatarDataUri('سارا'), avatarDataUri('رضا'));
});

test('ورود: اتاق پر و وسط بازی رد می‌شود', () => {
  const S = lobby3();
  addPlayer(S, 'g3', 'الف'); addPlayer(S, 'g4', 'ب'); addPlayer(S, 'g5', 'ج');
  assert.equal(addPlayer(S, 'g6', 'د'), 'اتاق پره.');
  const S2 = lobby3();
  startGame(S2, rand0);
  assert.equal(addPlayer(S2, 'late', 'دیر'), 'بازی شروع شده، نمی‌تونی وسطش بیای.');
});

test('شروع: قاضی ثابت، دست ۱۰ کارته برای بقیه، اول قاضی جمله می‌نویسد', () => {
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

test('دور کامل: داوری با صاحب معلوم، امتیاز و دست پر نمی‌شود', () => {
  const S = lobby3();
  startGame(S, rand0);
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
  assert.equal(S.hands.g1.length, 9); // دست پر نشد
  assert.equal(S.hands.g2.length, 9);
  assert.equal(S.judgeId, 'host'); // قاضی عوض نمی‌شود
});

test('شش دور تا پایان، دست از ۱۰ به ۵ و قاضی ثابت', () => {
  const S = lobby3();
  startGame(S, rand0);
  const judge = S.judgeId;
  for (let r = 1; r <= ROUNDS; r++) {
    assert.equal(S.phase, 'writing');
    assert.equal(S.hands.g1.length, 11 - r);
    submitSentence(S, judge, `جملهٔ راند ${r}`);
    for (const p of S.players.filter((x) => x.id !== judge)) {
      submitCard(S, p.id, S.hands[p.id][0]);
    }
    assert.equal(S.phase, 'judging');
    pickWinner(S, judge, Object.keys(S.subs)[0]);
    advance(S, judge, 'host', rand0);
    assert.equal(S.judgeId, judge);
  }
  assert.equal(S.phase, 'ended');
  assert.equal(S.hands.g1.length, 4); // راند ۶ با ۵ کارت شروع شد
  const total = S.players.reduce((a, p) => a + p.score, 0);
  assert.equal(total, ROUNDS);
  assert.equal(S.players.find((p) => p.id === judge).score, 0);
});

test('نمای مهمان: دست خودش را می‌بیند، کارت بقیه تا قضاوت پنهان است', () => {
  const S = lobby3();
  startGame(S, rand0);
  submitSentence(S, 'host', 'جمله');
  submitCard(S, 'g1', S.hands.g1[0]);
  const v = viewFor(S, 'g2');
  assert.equal(v.myHand.length, 10);
  assert.equal(v.hands, undefined);
  assert.equal(v.deck, undefined);
  assert.equal(v.subs.g1, true); // فقط معلوم است فرستاده
});

test('رفتن قاضی وسط بازی بازی را تمام می‌کند', () => {
  const S = lobby3();
  startGame(S, rand0);
  dropPlayer(S, 'host');
  assert.equal(S.phase, 'ended');
  assert.match(S.endMsg, /قاضی/);
});

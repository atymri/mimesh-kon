import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, SENTENCES, ROUNDS, HAND } from '../src/js/data.js';
import {
  createLobby, addPlayer, toggleReady, dropPlayer, viewFor,
  startGame, submitCard, pickWinner, advance,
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

test('داده: ۱۷ کارت تمیز و ۱۶ جمله، عکس‌ها فایل واقعی‌اند', () => {
  assert.equal(CARDS.length, 17);
  assert.equal(SENTENCES.length, 16);
  for (const c of CARDS) assert.match(c.img, /^assets\/memes\/[a-z-]+\.jpg$/);
});

test('ورود: اتاق پر و وسط بازی رد می‌شود', () => {
  const S = lobby3();
  addPlayer(S, 'g3', 'الف'); addPlayer(S, 'g4', 'ب'); addPlayer(S, 'g5', 'ج');
  assert.equal(addPlayer(S, 'g6', 'د'), 'اتاق پره.');
  const S2 = lobby3();
  startGame(S2, rand0);
  assert.equal(addPlayer(S2, 'late', 'دیر'), 'بازی شروع شده، نمی‌تونی وسطش بیای.');
});

test('شروع: قاضی تصادفی ثابت، دست چهار کارته برای بقیه، قاضی کارت ندارد', () => {
  const S = lobby3();
  assert.equal(startGame(S, rand0), true);
  assert.equal(S.judgeId, 'host');
  assert.equal(S.phase, 'submit');
  assert.equal(S.round, 1);
  assert.equal(S.hands.g1.length, HAND);
  assert.equal(S.hands.g2.length, HAND);
  assert.equal(S.hands.host, undefined);
  assert.ok(S.sentence);
});

test('شروع بدون آماده بودن یا با نفر کم انجام نمی‌شود', () => {
  const S = createLobby('1111', { id: 'host', name: 'م' });
  addPlayer(S, 'g1', 'س');
  assert.equal(startGame(S, rand0), false);
  addPlayer(S, 'g2', 'ر');
  assert.equal(startGame(S, rand0), false); // آماده نیستند
});

test('دور کامل: ارسال، داوری، امتیاز و پر شدن دست', () => {
  const S = lobby3();
  startGame(S, rand0);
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
  assert.equal(S.hands.g1.length, HAND);
  assert.equal(S.judgeId, 'host'); // قاضی عوض نمی‌شود
});

test('شش دور تا پایان و قاضی در همهٔ دورها یک نفر', () => {
  const S = lobby3();
  startGame(S, rand0);
  const judge = S.judgeId;
  for (let r = 1; r <= ROUNDS; r++) {
    for (const p of S.players.filter((x) => x.id !== judge)) {
      submitCard(S, p.id, S.hands[p.id][0]);
    }
    assert.equal(S.phase, 'judging');
    pickWinner(S, judge, Object.keys(S.subs)[0]);
    advance(S, judge, 'host', rand0);
    assert.equal(S.judgeId, judge);
  }
  assert.equal(S.phase, 'ended');
  const total = S.players.reduce((a, p) => a + p.score, 0);
  assert.equal(total, ROUNDS);
});

test('نمای مهمان: دست خودش را می‌بیند، کارت بقیه در دور ارسال پنهان است', () => {
  const S = lobby3();
  startGame(S, rand0);
  submitCard(S, 'g1', S.hands.g1[0]);
  const v = viewFor(S, 'g2');
  assert.equal(v.myHand.length, HAND);
  assert.equal(v.hands, undefined);
  assert.equal(v.deck, undefined);
  assert.equal(v.subs.g1, true);
});

test('رفتن قاضی وسط بازی بازی را تمام می‌کند', () => {
  const S = lobby3();
  startGame(S, rand0);
  dropPlayer(S, 'host');
  assert.equal(S.phase, 'ended');
  assert.match(S.endMsg, /قاضی/);
});

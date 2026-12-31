// منطق خالص بازی؛ بدون DOM و بدون شبکه، تا با node:test تست شود.
// وضعیت (state) روی گوشی میزبان مرجع است و مهمان‌ها آینه‌اش را می‌بینند.
import { CARDS, ROUNDS, HAND, MAXP, MINP } from './data.js';

export function shuffle(a, rand = Math.random) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createLobby(code, host) {
  return {
    phase: 'lobby', code, round: 0, judgeId: null, sentence: '',
    players: [{ id: host.id, name: host.name, ready: true, host: true, score: 0, connected: true }],
    hands: {}, seenHands: {}, subs: {}, winner: null, deck: [],
  };
}

export function playerOf(S, id) {
  return S.players.find((p) => p.id === id);
}

// ورود بازیکن تازه؛ اگر رد شود پیام فارسی برمی‌گردد، وگرنه null.
export function addPlayer(S, id, name) {
  if (playerOf(S, id)) return null;
  if (S.phase !== 'lobby') return 'بازی شروع شده، نمی‌تونی وسطش بیای.';
  if (S.players.filter((p) => p.connected).length >= MAXP) return 'اتاق پره.';
  S.players.push({
    id, name: String(name || 'بازیکن').slice(0, 20),
    ready: false, host: false, score: 0, connected: true,
  });
  return null;
}

export function toggleReady(S, id) {
  const p = playerOf(S, id);
  if (p) p.ready = !p.ready;
  return !!p;
}

// قاضی بعدی به ترتیب ورود: نفر وصلِ بعد از قاضی فعلی؛ رفته‌ها رد می‌شوند.
export function nextJudge(S) {
  const start = S.players.findIndex((p) => p.id === S.judgeId);
  for (let step = 1; step <= S.players.length; step++) {
    const candidate = S.players[(start + step) % S.players.length];
    if (candidate.connected) return candidate.id;
  }
  return S.judgeId;
}

export function dropPlayer(S, id, rand = Math.random) {
  const p = playerOf(S, id);
  if (!p || !p.connected) return false;
  p.connected = false;
  if (S.phase === 'lobby') S.players = S.players.filter((x) => x.id !== id);
  else if (S.phase !== 'ended' && S.players.filter((x) => x.connected).length < 2) {
    S.phase = 'ended'; S.endMsg = 'بازیکن کافی نموند، بازی تموم شد.';
  } else if (id === S.judgeId && S.phase !== 'result' && S.phase !== 'ended') {
    // قاضی رفت؛ نوبتش رد می‌شود و نفر بعدی همان راند قاضی می‌شود.
    S.judgeId = nextJudge(S);
    if (S.phase === 'writing') dealHands(S, rand);
    else {
      delete S.subs[S.judgeId];
      if (S.subOrder) S.subOrder = S.subOrder.filter((o) => o !== S.judgeId);
      maybeJudgePhase(S, rand);
    }
  } else maybeJudgePhase(S, rand);
  return true;
}

// نمای هر بازیکن از وضعیت: دست خودش را می‌بیند، دست بقیه و دسته‌ها پنهان‌اند.
export function viewFor(S, id) {
  const v = JSON.parse(JSON.stringify(S));
  v.myHand = S.hands[id] || [];
  delete v.hands;
  delete v.seenHands;
  delete v.deck;
  if (S.phase === 'submit' || S.phase === 'writing' || S.phase === 'lobby') {
    v.subs = Object.fromEntries(Object.keys(S.subs).map((k) => [k, true]));
  }
  return v;
}

export function activePlayers(S) {
  return S.players.filter((p) => p.connected && p.id !== S.judgeId);
}

// هر راند ۱۰ کارت تازه و رندوم؛ داخل دست و بین دست‌های همان راند تکراری نیست و
// کارت‌های قبلی همان بازیکن در همین بازی تا وقتی کارت ندیده هست برنمی‌گردند.
function dealHands(S, rand) {
  const pool = shuffle(CARDS.map((_, i) => i), rand);
  S.hands = {};
  for (const p of S.players) {
    if (p.id === S.judgeId) continue;
    const seen = new Set(S.seenHands[p.id] || []);
    let hand = pool.filter((card) => !seen.has(card)).slice(0, HAND);
    if (hand.length < HAND) {
      hand = hand.concat(pool.filter((card) => !hand.includes(card)).slice(0, HAND - hand.length));
    }
    hand.forEach((card) => pool.splice(pool.indexOf(card), 1));
    S.hands[p.id] = shuffle(hand, rand);
    S.seenHands[p.id] = [...seen, ...hand];
  }
  S.deck = pool;
}

// راند تازه با قاضی نوبتی و دست تازه شروع می‌شود؛ راند اول قاضی تصادفی را نگه می‌دارد.
export function nextRound(S, rand = Math.random, rotateJudge = true) {
  if (rotateJudge) S.judgeId = nextJudge(S);
  S.round++;
  dealHands(S, rand);
  S.subs = {};
  S.subOrder = [];
  S.winner = null;
  S.sentence = '';
  S.phase = 'writing';
}

// قاضی جملهٔ راند را خودش می‌نویسد و ثبت می‌کند.
export function submitSentence(S, id, text) {
  if (S.phase !== 'writing' || id !== S.judgeId) return false;
  const clean = String(text || '').trim();
  if (!clean || clean.length > 140) return false;
  S.sentence = clean;
  S.phase = 'submit';
  return true;
}

// قاضی راند اول تصادفی است؛ راندهای بعد نوبتی به ترتیب ورود می‌چرخد.
export function startGame(S, rand = Math.random) {
  const ps = S.players.filter((p) => p.connected);
  if (ps.length < MINP || !ps.every((p) => p.ready)) return false;
  S.judgeId = ps[Math.floor(rand() * ps.length)].id;
  S.players.forEach((p) => { p.score = 0; });
  S.hands = {};
  S.seenHands = {};
  S.round = 0;
  nextRound(S, rand, false);
  return true;
}

export function submitCard(S, id, card, rand = Math.random) {
  if (S.phase !== 'submit' || id === S.judgeId || S.subs[id] != null) return false;
  const hand = S.hands[id] || [];
  if (!hand.includes(card)) return false;
  S.hands[id] = hand.filter((c) => c !== card);
  S.subs[id] = card;
  maybeJudgePhase(S, rand);
  return true;
}

export function maybeJudgePhase(S, rand = Math.random) {
  if (S.phase !== 'submit') return;
  const act = activePlayers(S);
  if (act.length && act.every((p) => S.subs[p.id] != null)) {
    S.phase = 'judging';
    S.subOrder = shuffle(Object.keys(S.subs), rand);
  }
}

export function pickWinner(S, judgeId, owner) {
  if (S.phase !== 'judging' || judgeId !== S.judgeId || S.subs[owner] == null) return false;
  S.winner = { owner, card: S.subs[owner] };
  playerOf(S, owner).score++;
  S.phase = 'result';
  return true;
}

// دور بعد یا پایان بازی؛ فقط قاضی یا میزبان می‌تواند جلو ببرد.
export function advance(S, id, hostId, rand = Math.random) {
  if (S.phase !== 'result' || (id !== S.judgeId && id !== hostId)) return false;
  if (S.round >= ROUNDS) { S.phase = 'ended'; S.endMsg = ''; return true; }
  nextRound(S, rand);
  return true;
}

export function resetToLobby(S) {
  S.phase = 'lobby';
  S.players.forEach((p) => { p.ready = p.host; p.score = 0; });
  S.hands = {};
  S.seenHands = {};
  S.judgeId = null;
}

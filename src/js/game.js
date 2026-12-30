// منطق خالص بازی؛ بدون DOM و بدون شبکه، تا با node:test تست شود.
// وضعیت (state) روی گوشی میزبان مرجع است و مهمان‌ها آینه‌اش را می‌بینند.
import { CARDS, SENTENCES, ROUNDS, HAND, MAXP, MINP } from './data.js';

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
    hands: {}, subs: {}, winner: null, deck: [], sentDeck: [],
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

export function dropPlayer(S, id) {
  const p = playerOf(S, id);
  if (!p || !p.connected) return false;
  p.connected = false;
  if (S.phase === 'lobby') S.players = S.players.filter((x) => x.id !== id);
  else if (id === S.judgeId) { S.phase = 'ended'; S.endMsg = 'قاضی از بازی رفت، بازی تموم شد.'; }
  else maybeJudgePhase(S);
  return true;
}

// نمای هر بازیکن از وضعیت: دست خودش را می‌بیند، دست بقیه و دسته‌ها پنهان‌اند.
export function viewFor(S, id) {
  const v = JSON.parse(JSON.stringify(S));
  v.myHand = S.hands[id] || [];
  delete v.hands;
  delete v.deck;
  delete v.sentDeck;
  if (S.phase === 'submit' || S.phase === 'lobby') {
    v.subs = Object.fromEntries(Object.keys(S.subs).map((k) => [k, true]));
  }
  return v;
}

export function activePlayers(S) {
  return S.players.filter((p) => p.connected && p.id !== S.judgeId);
}

function draw(S, n, rand) {
  const out = [];
  while (out.length < n) {
    if (!S.deck.length) {
      const inHands = new Set(Object.values(S.hands).flat());
      S.deck = shuffle(CARDS.map((_, i) => i).filter((i) => !inHands.has(i)), rand);
    }
    out.push(S.deck.pop());
  }
  return out;
}

export function nextRound(S, rand = Math.random) {
  S.round++;
  S.subs = {};
  S.winner = null;
  if (!S.sentDeck.length) S.sentDeck = shuffle(SENTENCES.map((_, i) => i), rand);
  S.sentence = SENTENCES[S.sentDeck.pop()];
  S.phase = 'submit';
}

// قاضی یک نفر به‌صورت تصادفی انتخاب می‌شود و تا آخر بازی قاضی می‌ماند.
export function startGame(S, rand = Math.random) {
  const ps = S.players.filter((p) => p.connected);
  if (ps.length < MINP || !ps.every((p) => p.ready)) return false;
  S.judgeId = ps[Math.floor(rand() * ps.length)].id;
  ps.forEach((p) => { p.score = 0; });
  S.deck = shuffle(CARDS.map((_, i) => i), rand);
  S.sentDeck = shuffle(SENTENCES.map((_, i) => i), rand);
  S.hands = {};
  S.round = 0;
  ps.forEach((p) => { if (p.id !== S.judgeId) S.hands[p.id] = draw(S, HAND, rand); });
  nextRound(S, rand);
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
  activePlayers(S).forEach((p) => {
    S.hands[p.id] = [...(S.hands[p.id] || []), ...draw(S, HAND - (S.hands[p.id] || []).length, rand)];
  });
  nextRound(S, rand);
  return true;
}

export function resetToLobby(S) {
  S.phase = 'lobby';
  S.players.forEach((p) => { p.ready = p.host; p.score = 0; });
  S.judgeId = null;
}

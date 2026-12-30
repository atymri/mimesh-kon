// نقطهٔ ورود و سیم‌کشی: اتاق‌سازی، ورود با کد، پیام‌های میزبان و مهمان.
import { MqttMulti, brokerUrls, topic, randId } from './mqtt.js';
import {
  createLobby, addPlayer, toggleReady, dropPlayer, viewFor,
  startGame, submitCard, pickWinner, advance, resetToLobby,
} from './game.js';
import { renderHome, renderConnecting, connStatus, renderGame } from './ui.js';

const app = document.querySelector('#app');
const me = { id: null, name: localStorage.getItem('mimesh-name') || '' };
let mq = null, isHost = false, roomCode = '';
let S = null; // authoritative on host, mirrored on guest
let selected = null, errMsg = '';
let connTimer = null, aliveTimer = null, lastAlive = 0, claimTimer = null;

function home() {
  renderHome(app, {
    name: me.name,
    errMsg,
    onCreate: () => { if (saveName()) createRoom(); },
    onJoin: (code) => { if (saveName()) joinRoom(code); },
  });
}

function saveName() {
  const n = app.querySelector('#name').value.trim();
  if (!n) { errMsg = 'اول اسمت رو بنویس.'; home(); return false; }
  me.name = n;
  localStorage.setItem('mimesh-name', n);
  errMsg = '';
  return true;
}

function connecting(title) {
  renderConnecting(app, title, () => { S = null; cleanup(); home(); });
}

function createRoom(tries = 0) {
  connecting('داریم اتاق می‌سازیم…');
  roomCode = String(Math.floor(1000 + Math.random() * 9000));
  isHost = true;
  me.id = 'host-' + randId();
  let claimed = false;
  mq = new MqttMulti(brokerUrls(), 'mk-' + me.id,
    { topic: topic(roomCode, 'host-gone'), payload: '{}' },
    (t, payload) => {
      if (t === topic(roomCode, 'alive') && !claimed) {
        clearTimeout(claimTimer);
        mq.close();
        if (tries < 8) createRoom(tries + 1);
        else { errMsg = 'اتاق ساخته نشد، دوباره بزن.'; home(); }
        return;
      }
      if (t === topic(roomCode, 'in') && claimed) {
        try { hostOnMsg(JSON.parse(payload)); } catch (e) {}
      }
    },
    () => {
      mq.sub(topic(roomCode, 'alive'));
      mq.sub(topic(roomCode, 'in'));
      claimTimer = setTimeout(() => {
        claimed = true;
        S = createLobby(roomCode, me);
        const beat = () => mq && mq.pub(topic(roomCode, 'alive'), '1');
        beat();
        aliveTimer = setInterval(beat, 4000);
        render();
      }, 2500);
    },
    () => {
      if (claimed && S) { errMsg = 'اتصالت قطع شد.'; S = null; cleanup(); home(); }
      else if (!claimed) {
        errMsg = 'به سرور بازی وصل نشدیم. اینترنتت رو چک کن و دوباره «ساخت اتاق» رو بزن.';
        cleanup(); home();
      }
    },
    (txt) => connStatus(app, txt));
  clearTimeout(connTimer);
  connTimer = setTimeout(() => {
    if (!claimed) {
      errMsg = 'وصل شدن طول کشید و نشد. اینترنتت رو چک کن و دوباره «ساخت اتاق» رو بزن.';
      cleanup(); home();
    }
  }, 18000);
}

function joinRoom(code) {
  if (!/^\d{4}$/.test(code)) { errMsg = 'کد اتاق چهار رقمه.'; home(); return; }
  roomCode = code;
  isHost = false;
  me.id = 'g-' + randId();
  connecting('داریم وارد اتاق می‌شیم…');
  let joined = false;
  const timer = setTimeout(() => {
    if (!joined) {
      errMsg = (mq && mq.openedCount > 0)
        ? 'اتاقی با این کد پیدا نشد. کد رو چک کن و دوباره بزن.'
        : 'به سرور بازی وصل نشدیم. اینترنتت رو چک کن و دوباره بزن.';
      cleanup(); home();
    }
  }, 18000);
  mq = new MqttMulti(brokerUrls(), 'mk-' + me.id,
    { topic: topic(code, 'in'), payload: JSON.stringify({ t: 'leave', from: me.id }) },
    (t, payload) => {
      if (t === topic(code, 'alive')) { lastAlive = Date.now(); return; }
      if (t === topic(code, 'host-gone')) {
        if (S && S.phase !== 'ended') {
          errMsg = 'میزبان از اتاق رفت و بازی تموم شد.';
          S = null; cleanup(); home();
        }
        return;
      }
      let d;
      try { d = JSON.parse(payload); } catch (e) { return; }
      if (d.t === 'state') { joined = true; clearTimeout(timer); S = d.state; render(); }
      if (d.t === 'reject') { clearTimeout(timer); errMsg = d.msg; S = null; cleanup(); home(); }
    },
    () => {
      mq.sub(topic(code, 'out/' + me.id));
      mq.sub(topic(code, 'alive'));
      mq.sub(topic(code, 'host-gone'));
      lastAlive = Date.now();
      mq.pub(topic(code, 'in'), JSON.stringify({ t: 'join', from: me.id, name: me.name }));
      aliveTimer = setInterval(() => {
        if (joined && S && S.phase !== 'ended' && Date.now() - lastAlive > 14000) {
          errMsg = 'میزبان از اتاق رفت و بازی تموم شد.';
          S = null; cleanup(); home();
        }
      }, 3000);
    },
    () => {
      if (!joined) {
        clearTimeout(timer);
        errMsg = 'به سرور بازی وصل نشدیم. اینترنتت رو چک کن و دوباره بزن.';
        cleanup(); home();
      }
    },
    (txt) => connStatus(app, txt));
}

function cleanup() {
  clearInterval(aliveTimer);
  clearTimeout(claimTimer);
  clearTimeout(connTimer);
  if (mq) mq.close();
  mq = null;
  isHost = false;
}

function leave() {
  if (isHost && S) {
    S.players.filter((p) => !p.host).forEach((p) => mq.pub(
      topic(roomCode, 'out/' + p.id),
      JSON.stringify({ t: 'reject', msg: 'میزبان اتاق رو بست.' }),
    ));
  } else if (mq) {
    mq.pub(topic(roomCode, 'in'), JSON.stringify({ t: 'leave', from: me.id }));
  }
  S = null;
  cleanup();
  home();
}

/* ---- host logic ---- */
function hostOnMsg(d) {
  const id = d.from;
  if (!id || !S) return;
  if (d.t === 'join') {
    const reject = addPlayer(S, id, d.name);
    if (reject) {
      mq.pub(topic(roomCode, 'out/' + id), JSON.stringify({ t: 'reject', msg: reject }));
      return;
    }
    sync();
  }
  if (d.t === 'ready' && toggleReady(S, id)) sync();
  if (d.t === 'submit' && submitCard(S, id, d.card)) sync();
  if (d.t === 'pick' && pickWinner(S, id, d.owner)) sync();
  if (d.t === 'next' && advance(S, id, me.id)) { selected = null; sync(); }
  if (d.t === 'leave' && dropPlayer(S, id)) sync();
}

function sync() {
  if (!isHost) return;
  S.players.filter((p) => !p.host && p.connected).forEach((p) => mq.pub(
    topic(roomCode, 'out/' + p.id),
    JSON.stringify({ t: 'state', state: viewFor(S, p.id) }),
  ));
  render();
}

function sendIntent(d) {
  if (isHost) {
    if (d.t === 'ready' && toggleReady(S, me.id)) sync();
    if (d.t === 'submit' && submitCard(S, me.id, d.card)) sync();
    if (d.t === 'pick' && pickWinner(S, me.id, d.owner)) sync();
    if (d.t === 'next' && advance(S, me.id, me.id)) { selected = null; sync(); }
  } else if (mq) {
    mq.pub(topic(roomCode, 'in'), JSON.stringify({ ...d, from: me.id }));
  }
}

/* ---- render ---- */
function render() {
  if (!S) { home(); return; }
  renderGame(app, {
    S, me, isHost, selected,
    handlers: {
      leave,
      intent: sendIntent,
      start: () => { if (isHost && startGame(S)) { selected = null; sync(); } },
      again: () => { if (isHost) { resetToLobby(S); sync(); } },
      send: () => {
        if (selected != null) { sendIntent({ t: 'submit', card: selected }); selected = null; }
      },
      selectCard: (c) => { selected = c; render(); },
    },
  });
}

home();

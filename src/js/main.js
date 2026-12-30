// نقطهٔ ورود و سیم‌کشی: ساخت اتاق، ورود با کد، لابی و بازی کامل روی سرور خودمان (SignalR).
// وضعیت بازی روی سرور مرجع است؛ این فایل فقط نمای هر بازیکن را از سرور می‌گیرد و intent می‌فرستد.
import { backendUrl } from './config.js';
import { RoomConnection } from './signalr.js';
import { renderHome, renderConnecting, renderWaking, connStatus, renderGame } from './ui.js';

const app = document.querySelector('#app');
const me = { id: null, name: localStorage.getItem('mimesh-name') || '' };
let conn = null;
let S = null; // آخرین نمای وضعیت از سرور
let errMsg = '';
let selected = null; // کارت انتخاب‌شده در دست، قبل از فرستادن
let cancelled = false;

function home() {
  renderHome(app, {
    name: me.name,
    errMsg,
    onCreate: () => { if (saveName()) enterRoom(() => conn.invoke('CreateRoom', me.name), 'داریم اتاق می‌سازیم…'); },
    onJoin: (code) => {
      if (!/^\d{4}$/.test(code)) { errMsg = 'کد اتاق چهار رقمه.'; home(); return; }
      if (saveName()) enterRoom(() => conn.invoke('JoinRoom', code, me.name), 'داریم وارد اتاق می‌شیم…');
    },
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

function isHost() {
  return !!(S && S.players.some((p) => p.id === me.id && p.host));
}

// هر عملیات بازی از سرور جواب می‌گیرد؛ خطا همان پیام فارسی سرور است و روی صفحه می‌نشیند،
// تا هیچ دکمه‌ای بی‌صدا هیچ‌کاری نکند.
async function act(target, ...args) {
  if (!conn) return;
  try {
    const result = await conn.invoke(target, ...args);
    if (!result.ok) {
      errMsg = result.error || 'نشد، دوباره بزن.';
    } else {
      errMsg = '';
      selected = null;
      if (result.state) S = result.state;
    }
    render();
  } catch (e) { /* قطع اتصال را onClose مدیریت می‌کند */ }
}

function render() {
  if (!S) { home(); return; }
  renderGame(app, {
    S, me, isHost: isHost(), selected, errMsg,
    handlers: {
      leave,
      intent: (d) => {
        if (!conn) return;
        if (d.t === 'ready') conn.send('ToggleReady');
        else if (d.t === 'pick') act('PickWinner', d.owner);
        else if (d.t === 'next') act('Advance');
      },
      start: () => act('StartGame'),
      again: () => act('PlayAgain'),
      send: () => { if (selected != null) act('SubmitCard', selected); },
      selectCard: (card) => { selected = selected === card ? null : card; errMsg = ''; render(); },
    },
  });
}

async function enterRoom(action, title) {
  cancelled = false;
  renderConnecting(app, title, () => { cancelled = true; cleanup(); S = null; home(); });
  conn = new RoomConnection(backendUrl(), {
    onRoomUpdated: (state) => {
      // با عوض شدن مرحله، خطای قبلی دیگر معنی ندارد.
      if (!S || S.phase !== state.phase || S.round !== state.round) { errMsg = ''; selected = null; }
      S = state;
      render();
    },
    onClose: () => {
      if (cancelled) return;
      errMsg = 'اتصالت به سرور قطع شد. اینترنتت رو چک کن و دوباره وارد شو.';
      S = null;
      conn = null;
      home();
    },
  });

  const awake = await conn.wake(() => { if (!cancelled) renderWaking(app, () => { cancelled = true; cleanup(); home(); }); });
  if (cancelled) return;
  if (!awake) {
    errMsg = 'سرور بازی بیدار نشد. اینترنتت رو چک کن و دوباره بزن.';
    cleanup(); home(); return;
  }

  connStatus(app, 'وصل شدیم، داریم اتاق رو آماده می‌کنیم…');
  try {
    await conn.connect();
    if (cancelled) { cleanup(); return; }
    const result = await action();
    if (cancelled) { cleanup(); return; }
    if (!result.ok) {
      errMsg = result.error || 'نشد، دوباره بزن.';
      cleanup(); home(); return;
    }
    me.id = result.youId;
    S = result.state;
    errMsg = '';
    selected = null;
    render();
  } catch (e) {
    if (cancelled) return;
    errMsg = 'به سرور بازی وصل نشدیم. اینترنتت رو چک کن و دوباره بزن.';
    cleanup(); home();
  }
}

function cleanup() {
  if (conn) conn.close();
  conn = null;
}

function leave() {
  if (conn) conn.send('LeaveRoom');
  S = null;
  me.id = null;
  selected = null;
  errMsg = '';
  cleanup();
  home();
}

home();

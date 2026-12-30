// نقطهٔ ورود و سیم‌کشی: ساخت اتاق، ورود با کد یا QR، لابی و بازی کامل روی سرور (SignalR).
// وضعیت بازی روی سرور مرجع است؛ این فایل فقط نمای هر بازیکن را از سرور می‌گیرد و intent می‌فرستد.
import { backendUrl } from './config.js';
import { RoomConnection } from './signalr.js';
import { renderHome, renderScan, renderConnecting, renderWaking, connStatus, renderGame } from './ui.js';
import jsQR from './qr-scan.js';
import { codeFromQr } from './qr-link.js';

const app = document.querySelector('#app');
const me = { id: null, name: localStorage.getItem('mimesh-name') || '' };
let conn = null;
let S = null; // آخرین نمای وضعیت از سرور
let errMsg = '';
let selected = null; // کارت انتخاب‌شده در دست، قبل از فرستادن
let draft = ''; // جملهٔ در حال نوشتن قاضی؛ با رندر دوباره پاک نمی‌شود
let cancelled = false;
let homeMode = null; // null | 'join'
let scanStream = null;
let resultTimer = null;
let resultKey = '';

// تم روشن/تاریک با سوییچ ماه/خورشید؛ انتخاب ذخیره می‌شود.
const themeBtn = document.createElement('button');
themeBtn.className = 'toggle';
themeBtn.title = 'روشن / تاریک';
themeBtn.setAttribute('aria-label', 'روشن / تاریک');
function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '☀' : '☾';
  localStorage.setItem('mimesh-theme', dark ? 'dark' : 'light');
}
setTheme(localStorage.getItem('mimesh-theme') === 'dark'
  || (!localStorage.getItem('mimesh-theme')
    && matchMedia('(prefers-color-scheme: dark)').matches));
themeBtn.onclick = () => setTheme(!document.body.classList.contains('dark'));
document.querySelector('.wrap').appendChild(themeBtn);

function home() {
  stopScan();
  renderHome(app, {
    name: me.name,
    errMsg,
    mode: homeMode,
    onCreate: () => { if (saveName()) enterRoom(() => conn.invoke('CreateRoom', me.name), 'داریم اتاق می‌سازیم…'); },
    onJoinMode: () => { if (saveName()) { homeMode = 'join'; errMsg = ''; home(); } },
    onJoin: (code) => joinWithCode(code),
    onScan: () => { if (saveName()) startScan(); },
    onBack: () => { homeMode = null; errMsg = ''; home(); },
  });
}

function joinWithCode(code) {
  const clean = String(code || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
  if (!/^\d{4}$/.test(clean)) { errMsg = 'کد اتاق چهار رقمه.'; homeMode = 'join'; home(); return; }
  if (saveName()) enterRoom(() => conn.invoke('JoinRoom', clean, me.name), 'داریم وارد اتاق می‌شیم…');
}

function saveName() {
  const el = app.querySelector('#name');
  const n = (el ? el.value : me.name).trim();
  if (!n) { errMsg = 'اول اسمت رو بنویس.'; home(); return false; }
  me.name = n;
  localStorage.setItem('mimesh-name', n);
  errMsg = '';
  return true;
}

// اسکن QR با دوربین؛ اگر دوربین یا اجازه نشد، پیام فارسی واضح و ورود با کد همچنان هست.
async function startScan() {
  errMsg = '';
  const video = renderScan(app, { errMsg, onCancel: () => { stopScan(); home(); } });
  if (!navigator.mediaDevices?.getUserMedia) {
    errMsg = 'دوربین روی این مرورگر در دسترس نیست؛ با کد وارد شو.';
    homeMode = 'join'; home(); return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }, audio: false,
    });
  } catch (e) {
    errMsg = 'اجازهٔ دوربین داده نشد؛ با کد وارد شو.';
    homeMode = 'join'; home(); return;
  }
  video.srcObject = scanStream;
  await video.play().catch(() => {});
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const detector = 'BarcodeDetector' in window
    ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
  const tick = async () => {
    if (!scanStream) return;
    try {
      let text = null;
      if (detector) {
        const codes = await detector.detect(video);
        if (codes.length) text = codes[0].rawValue;
      } else if (video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(img.data, img.width, img.height);
        if (found) text = found.data;
      }
      if (text) {
        const code = codeFromQr(text);
        if (code) { stopScan(); joinWithCode(code); return; }
      }
    } catch (e) { /* فریم بعدی */ }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function stopScan() {
  if (scanStream) scanStream.getTracks().forEach((t) => t.stop());
  scanStream = null;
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
      if (target === 'SubmitSentence') draft = '';
      if (result.state) S = result.state;
    }
    render();
  } catch (e) { /* قطع اتصال را onClose مدیریت می‌کند */ }
}

function render() {
  if (!S) { home(); return; }
  renderGame(app, {
    S, me, isHost: isHost(), selected, errMsg, draft,
    joinUrl: `${location.origin}${location.pathname}?room=${S.code}`,
    handlers: {
      leave,
      draft: (v) => { draft = v; },
      intent: (d) => {
        if (!conn) return;
        if (d.t === 'ready') conn.send('ToggleReady');
        else if (d.t === 'pick') act('PickWinner', d.owner);
      },
      start: () => act('StartGame'),
      again: () => act('PlayAgain'),
      send: () => { if (selected != null) act('SubmitCard', selected); },
      sendSentence: () => act('SubmitSentence', draft),
      selectCard: (card) => { selected = selected === card ? null : card; errMsg = ''; render(); },
    },
  });
  maybeAutoAdvance();
}

// نتیجه کوتاه است و خودش می‌رود راند بعد؛ صفحهٔ امتیاز جداگانه‌ای در کار نیست.
// جلو بردن با قاضی یا میزبان است تا اگر یکی قطع شد بازی گیر نکند.
function maybeAutoAdvance() {
  const key = S && S.phase === 'result' ? `${S.code}:${S.round}` : '';
  if (!key) { clearTimeout(resultTimer); resultKey = ''; return; }
  if (key === resultKey) return;
  resultKey = key;
  clearTimeout(resultTimer);
  if (me.id === S.judgeId || isHost()) {
    resultTimer = setTimeout(() => act('Advance'), 3500);
  }
}

async function enterRoom(action, title) {
  cancelled = false;
  homeMode = null;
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
    draft = '';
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
  draft = '';
  errMsg = '';
  cleanup();
  home();
}

// باز شدن لینک QR مستقیم وارد همان اتاق می‌شود؛ اگر اسم ذخیره نباشد اول اسم را می‌پرسد.
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam && /^\d{4}$/.test(roomParam) && me.name) {
  joinWithCode(roomParam);
} else {
  if (roomParam && /^\d{4}$/.test(roomParam)) homeMode = 'join';
  home();
  if (homeMode === 'join') {
    const codeEl = app.querySelector('#code');
    if (codeEl) codeEl.value = roomParam;
  }
}

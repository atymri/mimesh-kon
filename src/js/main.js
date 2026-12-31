// نقطهٔ ورود و سیم‌کشی: اکانت (Identity + JWT)، ساخت اتاق، ورود با کد یا QR،
// لابی و بازی کامل روی سرور (SignalR). بدون ورود، ساخت و ورود به اتاق ممکن نیست.
import { backendUrl } from './config.js';
import { RoomConnection } from './signalr.js';
import {
  renderHomeOut, renderHomeIn, renderSignup, renderLogin, renderCreateMode, renderJoin, renderScan,
  renderProfile, renderEditProfile, renderChangePassword,
  renderConnecting, renderWaking, connStatus, renderGame,
} from './ui.js';
import {
  currentUser, isLoggedIn, refresh, register, login, logout,
  updateProfile, changePassword, shrinkAvatar, freshToken,
} from './auth.js';
import jsQR from './qr-scan.js';
import { codeFromQr } from './qr-link.js';

const app = document.querySelector('#app');
const me = { id: null };
let conn = null;
let S = null;
let errMsg = '';
let errField = '';
let busy = false;
let selected = null;
let judgePick = null;
let selectedSentence = null;
let createMode = 'players';
let draft = '';
let cancelled = false;
let scanStream = null;
let resultTimer = null;
let resultKey = '';
let lastScreenKey = '';
let lastFingerprint = '';
let lastPlayerIds = new Set();
let pendingRoom = null; // کد اتاق از لینک QR، قبل از ورود نگه داشته می‌شود
let reconnecting = false;
let roomGeneration = 0; // تلاش بازگشتِ اتاق قبلی روی اتاق تازه اثر نمی‌گذارد

const signupState = {
  displayName: '', username: '', password: '',
  avatarMeme: null, avatarBlob: null, avatarPreview: null,
  onMeme(m) { this.avatarMeme = m; this.avatarBlob = null; this.avatarPreview = null; },
  async onPhoto(file) {
    this.avatarBlob = await shrinkAvatar(file);
    this.avatarPreview = URL.createObjectURL(this.avatarBlob);
    this.avatarMeme = null;
    showSignup();
  },
};
const loginState = { username: '', password: '' };
const editState = {
  displayName: '', avatarMeme: null, avatarBlob: null, avatarPreview: null,
  onMeme(m) { this.avatarMeme = m; this.avatarBlob = null; this.avatarPreview = null; },
  async onPhoto(file) {
    this.avatarBlob = await shrinkAvatar(file);
    this.avatarPreview = URL.createObjectURL(this.avatarBlob);
    this.avatarMeme = null;
    showEdit();
  },
};
const passwordState = { current: '', next: '' };

// تم روشن/تاریک با سوییچ ماه/خورشید؛ انتخاب ذخیره می‌شود.
const themeBtn = document.createElement('button');
themeBtn.className = 'toggle';
themeBtn.title = 'روشن / تاریک';
themeBtn.setAttribute('aria-label', 'روشن / تاریک');
function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '☀' : '☾';
  themeBtn.setAttribute('aria-pressed', String(dark));
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#1b1e2b' : '#FFF6E5');
  localStorage.setItem('mimesh-theme', dark ? 'dark' : 'light');
}
setTheme(localStorage.getItem('mimesh-theme') === 'dark'
  || (!localStorage.getItem('mimesh-theme')
    && matchMedia('(prefers-color-scheme: dark)').matches));
themeBtn.onclick = () => setTheme(!document.body.classList.contains('dark'));
document.body.appendChild(themeBtn);

function home() {
  stopScan();
  if (!isLoggedIn()) {
    renderHomeOut(app, {
      errMsg,
      onSignup: () => { errMsg = ''; errField = ''; showSignup(); },
      onLogin: () => { errMsg = ''; errField = ''; showLogin(); },
    });
    return;
  }
  renderHomeIn(app, {
    user: currentUser,
    errMsg,
    onQuick: () => enterRoom(() => conn.invoke('QuickPlay'), 'داریم بازیکن پیدا می‌کنیم…'),
    onCreate: () => { errMsg = ''; createMode = 'players'; showCreateMode(); },
    onJoin: () => { errMsg = ''; showJoin(''); },
    onScan: () => { errMsg = ''; startScan(); },
    onProfile: () => { errMsg = ''; showProfile(); },
  });
}

function afterAuth() {
  errMsg = '';
  errField = '';
  if (pendingRoom) {
    const code = pendingRoom;
    pendingRoom = null;
    joinWithCode(code);
  } else home();
}

// اینتر در فرم‌ها همان دکمهٔ اصلی را می‌زند؛ دکمهٔ «ورود» کیبورد موبایل بی‌اثر نمی‌ماند.
function enterSubmits() {
  app.querySelectorAll('input:not([type="file"])').forEach((i) => {
    i.onkeydown = (e) => { if (e.key === 'Enter') app.querySelector('#submit')?.click(); };
  });
}

function showSignup() {
  renderSignup(app, {
    state: signupState, errMsg, errField, busy,
    rerender: showSignup,
    onLogin: () => { errMsg = ''; errField = ''; showLogin(); },
    onSubmit: async () => {
      if (busy) return;
      busy = true; errMsg = ''; errField = ''; showSignup();
      try {
        await register(signupState);
        signupState.password = '';
        busy = false;
        afterAuth();
      } catch (e) {
        busy = false;
        errMsg = e.message; errField = e.field || '';
        showSignup();
      }
    },
  });
  enterSubmits();
}

function showLogin() {
  renderLogin(app, {
    state: loginState, errMsg, busy,
    onSignup: () => { errMsg = ''; errField = ''; showSignup(); },
    onSubmit: async () => {
      if (busy) return;
      busy = true; errMsg = ''; showLogin();
      try {
        await login(loginState.username.trim(), loginState.password);
        loginState.password = '';
        busy = false;
        afterAuth();
      } catch (e) {
        busy = false;
        errMsg = e.message;
        showLogin();
      }
    },
  });
  enterSubmits();
}

function showCreateMode() {
  renderCreateMode(app, {
    mode: createMode,
    errMsg,
    onMode: (mode) => { createMode = mode; showCreateMode(); },
    onSubmit: () => enterRoom(
      () => conn.invoke('CreateRoom', createMode), 'داریم اتاق می‌سازیم…'),
    onBack: () => { errMsg = ''; home(); },
  });
}

function showJoin(code) {
  renderJoin(app, {
    code, errMsg,
    onSubmit: (c) => joinWithCode(c),
    onScan: () => { errMsg = ''; startScan(); },
    onBack: () => { errMsg = ''; home(); },
  });
  enterSubmits();
}

function joinWithCode(code) {
  const clean = String(code || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
  if (!/^\d{4}$/.test(clean)) { errMsg = 'کد اتاق چهار رقمه.'; showJoin(clean); return; }
  if (!isLoggedIn()) { pendingRoom = clean; errMsg = ''; showLogin(); return; }
  enterRoom(() => conn.invoke('JoinRoom', clean), 'داریم وارد اتاق می‌شیم…');
}

function showProfile() {
  renderProfile(app, {
    user: currentUser,
    onEdit: () => {
      editState.displayName = currentUser.displayName;
      editState.avatarMeme = currentUser.avatarKind === 'meme' ? currentUser.avatarMeme : null;
      editState.avatarBlob = null;
      editState.avatarPreview = currentUser.avatarKind === 'upload' ? currentUser.avatarUrl : null;
      errMsg = '';
      showEdit();
    },
    onPassword: () => { passwordState.current = ''; passwordState.next = ''; errMsg = ''; errField = ''; showPassword(); },
    onLogout: async () => {
      await logout();
      errMsg = '';
      home();
    },
    onBack: () => home(),
  });
}

function showEdit() {
  renderEditProfile(app, {
    state: editState, errMsg, busy,
    rerender: showEdit,
    onBack: () => { errMsg = ''; showProfile(); },
    onSubmit: async () => {
      if (busy) return;
      busy = true; errMsg = ''; showEdit();
      try {
        await updateProfile(editState);
        busy = false;
        showProfile();
      } catch (e) {
        busy = false;
        errMsg = e.message;
        showEdit();
      }
    },
  });
  enterSubmits();
}

function showPassword() {
  renderChangePassword(app, {
    state: passwordState, errMsg, errField, busy,
    onBack: () => { errMsg = ''; errField = ''; showProfile(); },
    onSubmit: async () => {
      if (busy) return;
      busy = true; errMsg = ''; errField = ''; showPassword();
      try {
        await changePassword(passwordState.current, passwordState.next);
        passwordState.current = ''; passwordState.next = '';
        busy = false;
        showProfile();
      } catch (e) {
        busy = false;
        errMsg = e.message; errField = e.field || '';
        showPassword();
      }
    },
  });
  enterSubmits();
}

// اسکن QR با دوربین؛ اگر دوربین یا اجازه نشد، پیام فارسی واضح و ورود با کد همچنان هست.
async function startScan() {
  errMsg = '';
  const video = renderScan(app, {
    errMsg,
    onJoin: () => { stopScan(); errMsg = ''; showJoin(''); },
    onBack: () => { stopScan(); home(); },
  });
  if (!navigator.mediaDevices?.getUserMedia) {
    renderScan(app, {
      errMsg: 'دوربین روی این مرورگر در دسترس نیست؛ با کد وارد شو.',
      onJoin: () => { errMsg = ''; showJoin(''); },
      onBack: () => home(),
    });
    return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 }, height: { ideal: 1080 },
      },
      audio: false,
    });
  } catch (e) {
    renderScan(app, {
      errMsg: 'اجازهٔ دوربین داده نشد؛ با کد وارد شو.',
      onJoin: () => { errMsg = ''; showJoin(''); },
      onBack: () => home(),
    });
    return;
  }
  const track = scanStream.getVideoTracks()[0];
  // فوکوس پیوسته اگر گوشی بدهد؛ نداد هم اسکن ادامه دارد.
  track?.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  video.srcObject = scanStream;
  await video.play().catch(() => {});
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let detector = null;
  try {
    if ('BarcodeDetector' in window) detector = new BarcodeDetector({ formats: ['qr_code'] });
  } catch (e) { detector = null; }
  // هر فریم با jsQR خوانده می‌شود و BarcodeDetector هم هم‌زمان تلاش می‌کند؛
  // قبلاً اگر BarcodeDetector بود jsQR اصلاً اجرا نمی‌شد و روی بعضی گوشی‌ها هیچ‌وقت خوانده نمی‌شد.
  const tick = async () => {
    if (!scanStream) return;
    let text = null;
    try {
      if (video.videoWidth) {
        const w = Math.min(video.videoWidth, 960);
        const h = Math.round(video.videoHeight * w / video.videoWidth);
        canvas.width = w; canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const found = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
        if (found) text = found.data;
      }
      if (!text && detector) {
        const codes = await detector.detect(video).catch(() => []);
        if (codes.length) text = codes[0].rawValue;
      }
    } catch (e) { /* فریم بعدی */ }
    if (text) {
      const code = codeFromQr(text);
      if (code) { stopScan(); joinWithCode(code); return; }
    }
    if (scanStream) setTimeout(tick, 60);
  };
  tick();
}

function stopScan() {
  if (scanStream) scanStream.getTracks().forEach((t) => t.stop());
  scanStream = null;
}

function isHost() {
  return !!(S && S.players.some((p) => p.id === me.id && p.host));
}

const inFlight = new Set();
async function act(target, ...args) {
  if (!conn || inFlight.has(target)) return;
  inFlight.add(target);
  try { await actInner(target, ...args); } finally { inFlight.delete(target); }
}

async function actInner(target, ...args) {
  const phaseBefore = S?.phase;
  try {
    // اگر پاسخ سرور نیامد دکمه ساکت نمی‌ماند؛ خطا دیده می‌شود و می‌شود دوباره زد.
    const result = await Promise.race([
      conn.invoke(target, ...args),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000)),
    ]);
    if (!result.ok) {
      // اگر بازی سریع یا میزبان قبلاً از نتیجه جلو رفته، خطای «نمی‌شه رفت دور بعد»
      // نباید روی صفحهٔ بعد ظاهر شود؛ این خطا مال وضعیت قبلی است.
      if (target === 'Advance' && S && S.phase !== 'result') { errMsg = ''; return; }
      errMsg = result.error || 'نشد، دوباره بزن.';
      render();
      return;
    }
    errMsg = '';
    if (target === 'SubmitSentence') { draft = ''; selectedSentence = null; }
    const accepted = result.state ? acceptState(result.state) : false;
    if (accepted && S.phase !== phaseBefore) { selected = null; judgePick = null; selectedSentence = null; }
    // اگر پخش وضعیت تازه‌تر زودتر رسیده و رندر شده، پاسخ قدیمی‌تر دوباره رندر نمی‌شود.
    if (accepted) render();
  } catch (e) {
    // قطع کامل اتصال را onClose مدیریت می‌کند؛ ولی خطای یک عملیات نباید ساکت بماند
    // تا زدن دکمه بی‌اثر به نظر نرسد.
    if (S && conn) { errMsg = 'ثبت نشد؛ اینترنتت رو چک کن و دوباره بزن.'; render(); }
  }
}

// وضعیت‌ها شمارهٔ ترتیبی سرور دارند؛ پیام دیررسیدهٔ قدیمی‌تر وضعیت تازه را بازنویسی نمی‌کند.
function acceptState(state) {
  if (!state) return false;
  if (S && state.code === S.code && state.seq && S.seq && state.seq <= S.seq) return false;
  if (!S || S.phase !== state.phase || S.round !== state.round) {
    errMsg = ''; selected = null; judgePick = null; selectedSentence = null;
    // راند تازه با تکست‌باکس خالی شروع می‌شود؛ جملهٔ راند قبل جا نمی‌ماند.
    if (!S || S.round !== state.round) draft = '';
  }
  S = state;
  return true;
}

function screenKeyOf(state) {
  const iAmJudge = me.id === state.judgeId;
  const sent = state.submitted.includes(me.id);
  const sub = state.phase === 'submit' ? (iAmJudge || sent ? 'wait' : 'choose')
    : state.phase === 'writing' ? (iAmJudge ? 'judge' : 'wait') : '';
  return [state.code, state.phase, state.round, sub].join(':');
}

// اثر انگشتِ همان چیزی که روی این صفحه دیده می‌شود؛ تغییری که دیده نمی‌شود
// (مثل فرستادن کارت بقیه وقتی داری انتخاب می‌کنی) صفحه را از نو نمی‌سازد.
function fingerprintOf(state) {
  const players = state.players.map((p) => [p.id, p.name, p.username, p.avatarUrl,
    p.ready, p.host, p.connected, p.score]);
  const base = [state.phase, state.round, state.judgeId, state.sentence, state.sentenceMode, state.sentenceOptions, errMsg, isHost()];
  if (state.phase === 'submit' && me.id !== state.judgeId && !state.submitted.includes(me.id)) {
    return JSON.stringify([...base, state.myHand]);
  }
  if (state.phase === 'writing' && me.id === state.judgeId) {
    return JSON.stringify([...base]);
  }
  return JSON.stringify([...base, players, [...state.submitted].sort(),
    state.myHand, state.judgingCards, state.winner, state.endMsg, state.quick]);
}

function render() {
  if (!S) { home(); return; }
  const key = screenKeyOf(S);
  const fingerprint = fingerprintOf(S);
  const sameScreen = key === lastScreenKey;
  if (sameScreen && fingerprint === lastFingerprint && app.childElementCount) {
    maybeAutoAdvance();
    return;
  }
  const playerIds = new Set(S.players.map((p) => p.id));
  const newPlayerIds = sameScreen && (S.phase === 'searching' || S.phase === 'lobby')
    ? [...playerIds].filter((id) => !lastPlayerIds.has(id)) : [];
  const appScroll = app.scrollTop;
  const handScroll = app.querySelector('.hand')?.scrollTop ?? 0;
  renderGame(app, {
    S, me, isHost: isHost(), selected, judgePick, selectedSentence, errMsg, draft,
    animate: !sameScreen, newPlayerIds,
    // لینک کوتاه‌تر = QR خلوت‌تر و خواندن سریع‌تر؛ روی لوکال همان مبدأ تست می‌ماند.
    joinUrl: `${/localhost|127\.0\.0\.1/.test(location.hostname)
      ? location.origin + location.pathname : 'https://mimesh-kon.runasp.net/'}?room=${S.code}`,
    handlers: {
      leave,
      draft: (v) => { draft = v; },
      intent: (d) => {
        if (!conn || inFlight.has('ToggleReady')) return;
        if (d.t === 'ready') {
          inFlight.add('ToggleReady');
          conn.send('ToggleReady');
          // پاسخ وضعیت که برسد صفحه از نو ساخته می‌شود؛ تا آن لحظه دابل‌تپ آماده را برنمی‌گرداند.
          setTimeout(() => inFlight.delete('ToggleReady'), 600);
        }
      },
      start: () => act('StartGame'),
      again: () => act('PlayAgain'),
      send: () => {
        if (selected == null) return;
        const card = selected;
        const sendBtn = app.querySelector('#send');
        if (sendBtn) sendBtn.disabled = true;
        // کارت انتخابی اول پرت می‌شود بالا، بعد ثبت می‌شود؛ با reduced-motion بی‌درنگ.
        const hand = app.querySelector('.hand');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (hand && !reduced) {
          hand.classList.add('sending');
          setTimeout(() => act('SubmitCard', card), 480);
        } else act('SubmitCard', card);
      },
      sendSentence: (text) => act('SubmitSentence', typeof text === 'string' ? text : (selectedSentence || draft)),
      refreshSentences: () => { selectedSentence = null; act('RefreshSentenceOptions'); },
      selectSentence: (text) => {
        selectedSentence = text;
        errMsg = '';
        app.querySelectorAll('[data-sentence]').forEach((el) => {
          const on = el.dataset.sentence === text;
          el.classList.toggle('sel', on);
          el.setAttribute('aria-pressed', String(on));
        });
        const btn = app.querySelector('#send-sentence');
        if (btn) btn.disabled = false;
      },
      pick: () => { if (judgePick != null) act('PickWinner', judgePick); },
      // انتخاب بدون رندر دوباره تا انیمیشن پخش کارت‌ها از اول اجرا نشود؛ فقط قاب فنری جابه‌جا می‌شود.
      selectCard: (card) => {
        selected = selected === card ? null : card;
        errMsg = '';
        app.querySelectorAll('[data-card]').forEach((el) => {
          el.classList.toggle('sel', +el.dataset.card === selected);
          el.setAttribute('aria-pressed', String(+el.dataset.card === selected));
        });
        const btn = app.querySelector('#send');
        if (btn) btn.disabled = selected == null;
      },
      selectSlot: (slot) => {
        judgePick = slot;
        errMsg = '';
        app.querySelectorAll('[data-slot]').forEach((el) => {
          el.classList.toggle('sel', +el.dataset.slot === slot);
          el.setAttribute('aria-pressed', String(+el.dataset.slot === slot));
        });
        const btn = app.querySelector('#pick');
        if (btn) btn.disabled = false;
      },
    },
  });
  if (sameScreen) {
    app.scrollTop = appScroll;
    const hand = app.querySelector('.hand');
    if (hand) hand.scrollTop = handScroll;
  }
  lastScreenKey = key;
  lastFingerprint = fingerprint;
  lastPlayerIds = playerIds;
  maybeAutoAdvance();
}

// نتیجه کوتاه است و خودش می‌رود راند بعد؛ صفحهٔ امتیاز جداگانه‌ای در کار نیست.
function maybeAutoAdvance() {
  const key = S && S.phase === 'result' ? `${S.code}:${S.round}` : '';
  if (!key) { clearTimeout(resultTimer); resultKey = ''; return; }
  if (key === resultKey) return;
  resultKey = key;
  clearTimeout(resultTimer);
  // در بازی سریع مدیر سرور جلو می‌برد؛ تایمر فرانت با آن رقابت نمی‌کند.
  if (!S.quick && (me.id === S.judgeId || isHost())) {
    resultTimer = setTimeout(() => act('Advance'), 4600);
  }
}

function makeConnection(generation) {
  return new RoomConnection(backendUrl(), {
    accessToken: () => freshToken(),
    onRoomUpdated: (state) => {
      if (generation === roomGeneration && acceptState(state)) render();
    },
    onClose: () => {
      if (cancelled || generation !== roomGeneration) return;
      // قطعی کوتاه پایان بازی نیست؛ سرور جای بازیکن را نگه می‌دارد و اینجا
      // خودکار به همان اتاق برمی‌گردیم تا نوبت و دست و جمله‌اش از بین نرود.
      if (S?.code) reconnect(generation, S.code);
      else {
        errMsg = 'اتصالت به سرور قطع شد. اینترنتت رو چک کن و دوباره وارد شو.';
        S = null;
        conn = null;
        home();
      }
    },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function reconnect(generation, code) {
  if (reconnecting) return;
  reconnecting = true;
  clearTimeout(resultTimer); resultKey = '';
  renderConnecting(app, 'اتصال قطع شد؛ داریم دوباره وصل می‌شیم…', () => leave());
  // مهلت سرور ۳۰ ثانیه است؛ تلاش بازگشت کمی زودتر تمام می‌شود.
  const deadline = Date.now() + 25000;
  try {
    while (!cancelled && generation === roomGeneration && Date.now() < deadline) {
      await sleep(700);
      if (cancelled || generation !== roomGeneration) return;
      const candidate = makeConnection(generation);
      conn = candidate;
      try {
        await Promise.race([
          candidate.connect(),
          sleep(5000).then(() => { throw new Error('timeout'); }),
        ]);
        const result = await Promise.race([
          candidate.invoke('JoinRoom', code),
          sleep(5000).then(() => { throw new Error('timeout'); }),
        ]);
        if (cancelled || generation !== roomGeneration) { candidate.close(); return; }
        if (!result.ok) throw new Error(result.error || 'rejoin failed');
        me.id = result.youId;
        errMsg = '';
        acceptState(result.state);
        render();
        return;
      } catch (e) {
        candidate.close();
        if (conn === candidate) conn = null;
        // اتاق دیگر نیست؛ تلاش بیشتر فایده ندارد.
        if (String(e?.message || '').includes('پیدا نشد')) break;
      }
      await sleep(1200);
    }
    if (!cancelled && generation === roomGeneration) {
      errMsg = 'اتصالت به سرور قطع شد. اینترنتت رو چک کن و دوباره وارد شو.';
      S = null;
      me.id = null;
      conn = null;
      home();
    }
  } finally {
    reconnecting = false;
  }
}

async function enterRoom(action, title) {
  if (!isLoggedIn()) { errMsg = ''; showLogin(); return; }
  cancelled = false;
  const generation = ++roomGeneration;
  S = null;
  lastScreenKey = ''; lastFingerprint = ''; lastPlayerIds = new Set();
  clearTimeout(resultTimer); resultKey = '';
  renderConnecting(app, title, () => { cancelled = true; cleanup(); S = null; home(); });
  conn = makeConnection(generation);

  const awake = await conn.wake(() => { if (!cancelled) renderWaking(app, () => { cancelled = true; cleanup(); home(); }); });
  if (cancelled || generation !== roomGeneration) return;
  if (!awake) {
    errMsg = 'سرور بازی بیدار نشد. اینترنتت رو چک کن و دوباره بزن.';
    cleanup(); home(); return;
  }

  connStatus(app, 'وصل شدیم، داریم اتاق رو آماده می‌کنیم…');
  try {
    await conn.connect();
    if (cancelled || generation !== roomGeneration) { cleanup(); return; }
    const result = await action();
    if (cancelled || generation !== roomGeneration) { cleanup(); return; }
    if (!result.ok) {
      errMsg = result.error || 'نشد، دوباره بزن.';
      cleanup(); home(); return;
    }
    me.id = result.youId;
    errMsg = '';
    selected = null;
    judgePick = null;
    selectedSentence = null;
    draft = '';
    // اگر پخش وضعیت تازه‌تر قبل از پاسخ رسیده باشد، همان می‌ماند.
    acceptState(result.state);
    render();
  } catch (e) {
    if (cancelled || generation !== roomGeneration) return;
    errMsg = 'به سرور بازی وصل نشدیم. اینترنتت رو چک کن و دوباره بزن.';
    cleanup(); home();
  }
}

function cleanup() {
  if (conn) conn.close();
  conn = null;
}

function leave() {
  cancelled = true;
  roomGeneration++;
  if (conn) conn.send('LeaveRoom');
  S = null;
  me.id = null;
  selected = null;
  judgePick = null;
  selectedSentence = null;
  draft = '';
  errMsg = '';
  lastScreenKey = ''; lastFingerprint = ''; lastPlayerIds = new Set();
  clearTimeout(resultTimer); resultKey = '';
  cleanup();
  home();
}

// شروع: نشست قبلی با رفرش‌توکن برگردانده می‌شود؛ لینک QR بعد از ورود مستقیم وارد اتاق می‌شود.
(async () => {
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam && /^\d{4}$/.test(roomParam)) pendingRoom = roomParam;
  renderConnecting(app, 'داریم وصل می‌شیم…', () => { cancelled = true; home(); });
  await refresh();
  if (cancelled) return;
  afterAuth();
})();

// رندر هر ۱۷ صفحهٔ موکاپ نهایی تأییدشده؛ فقط نمایش و وصل کردن رویدادها به handlerهای main.
// متن حداقل، شمارنده‌ای نیست، هیچ میمی روی دکمه نیست و گالری همهٔ کارت‌ها هم نیست.
// عکس پروفایل از حساب کاربری می‌آید؛ بی‌عکس‌ها پیش‌فرض ساده دارند.
import { cardImg, cardSize, COLLAGE, ROUNDS, MINP } from './data.js';
import { PROFILE_MEMES } from './auth.js';
import qrcode from './qr-gen.js';
import { backendUrl } from './config.js';

export function fa(n) {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const playerOf = (S, id) => S.players.find((p) => p.id === id);
const PH = '<span class="ph"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z"/></svg></span>';
const EYE = '<svg class="on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg><svg class="off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 3.7M6.6 6.9A16.9 16.9 0 0 0 2 12s3.5 7 10 7c1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';

// سرور مسیر عکس را مطلق می‌دهد (/assets/... یا /api/users/.../avatar)؛
// روی GitHub Pages این مسیر به دامنهٔ اشتباه می‌رود، پس همیشه از دامنهٔ بک‌اند خوانده می‌شود.
export function resolveAvatar(url) {
  if (!url) return null;
  return url.startsWith('/') ? backendUrl() + url : url;
}

export function avatarHtml(url, cls = '') {
  const src = resolveAvatar(url);
  return src ? `<img class="${cls}" src="${esc(src)}" alt="">` : PH.replace('class="ph"', `class="ph ${cls}"`);
}

const confetti = () => {
  const colors = ['#FFD23F', '#2EC4B6', '#FF6B6B', '#B79CED'];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: 26 }, (_, i) =>
    `<i style="left:${(i * 37) % 100}%;background:${colors[i % 4]};--dx:${((i * 53) % 90) - 45}px;animation-delay:${(i % 9) * 90}ms"></i>`).join('')}</div>`;
};
const errBox = (errMsg) => (errMsg ? `<div class="errbox" role="alert">${esc(errMsg)}</div>` : '');
const on = (app, id, fn) => { const el = app.querySelector(id); if (el) el.onclick = fn; };

function wireEyes(app) {
  app.querySelectorAll('.pw .eye').forEach((b) => {
    b.onclick = () => {
      const i = b.parentElement.querySelector('input');
      const show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      b.classList.toggle('shown', show);
      b.setAttribute('aria-label', show ? 'پنهان کردن رمز' : 'نمایش رمز');
    };
  });
}

const pwField = (id, label, value = '', err = '') => `
  <label for="${id}">${label}</label>
  <div class="pw"><input id="${id}" class="${err ? 'invalid' : ''}" type="password" value="${esc(value)}"
    dir="ltr" style="text-align:left" autocomplete="${id === 'password' ? 'current-password' : 'new-password'}"
    ${err ? `aria-invalid="true" aria-describedby="${id}-err"` : ''}>
  <button type="button" class="eye" aria-label="نمایش رمز">${EYE}</button></div>
  ${err ? `<p class="hint error" id="${id}-err">${esc(err)}</p>` : ''}`;

const collage = (small = false) => `
  <div class="art ${small ? 'small' : ''}" aria-hidden="true">
    ${COLLAGE.map((c, i) => `<figure class="a${i + 1}"><img src="${cardImg(c)}" ${cardSize(c)} alt="" decoding="async"></figure>`).join('')}
  </div>`;

// QR لینک ورود به همین اتاق؛ اسکنش مستقیم وارد اتاق می‌شود.
export function qrSvg(url) {
  const qr = qrcode(0, 'L');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let cells = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) cells += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
    }
  }
  return `<svg class="qr" viewBox="-4 -4 ${n + 8} ${n + 8}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR ورود به اتاق"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><g fill="#1d1a16">${cells}</g></svg>`;
}

// خانهٔ بدون ورود: بدون فیلد اسم، بدون اسکرول، فقط ساخت اکانت و ورود.
export function renderHomeOut(app, { errMsg, onSignup, onLogin }) {
  app.innerHTML = `
  <div class="logo">میمش <b>کن!</b></div>
  <p class="tagline">جمله از قاضی، <mark>میم از تو!</mark></p>
  ${collage()}
  <div class="spacer"></div>
  ${errBox(errMsg)}
  <button class="btn primary" id="signup">ساخت اکانت</button>
  <button class="btn" id="login">ورود به حساب</button>`;
  on(app, '#signup', onSignup);
  on(app, '#login', onLogin);
}

// خانهٔ بعد از ورود، ترکیب تأییدشده: بازی سریع بزرگ زرد، ساخت اتاق تمام‌عرض،
// ورود با کد و اسکن QR دوتکه؛ بدون اسکرول.
export function renderHomeIn(app, { user, errMsg, onQuick, onCreate, onJoin, onScan, onProfile }) {
  app.innerHTML = `
  <button class="me" id="profile" aria-label="پروفایل">
    ${avatarHtml(user.avatarUrl)}
    <span><span class="n">${esc(user.displayName)}</span>
    <span class="u">@${esc(user.username)}</span></span>
  </button>
  <div class="logo" style="margin-top:var(--s8)">میمش <b>کن!</b></div>
  <p class="tagline">جمله از قاضی، <mark>میم از تو!</mark></p>
  ${collage(true)}
  <div class="spacer"></div>
  ${errBox(errMsg)}
  <button class="btn primary quick" id="quick"><span aria-hidden="true">▶</span> بازی سریع</button>
  <button class="btn" id="create"><span aria-hidden="true">+</span> ساخت اتاق</button>
  <div class="joinRow">
    <button class="btn" id="join"><span aria-hidden="true">#</span> ورود با کد</button>
    <button class="btn" id="scan">اسکن QR</button>
  </div>`;
  on(app, '#quick', onQuick);
  on(app, '#create', onCreate);
  on(app, '#join', onJoin);
  on(app, '#scan', onScan);
  on(app, '#profile', onProfile);
}

// انتخاب عکس پروفایل: آپلود خود کاربر یا یکی از ۱۰ میم، یا پیش‌فرض ساده.
function photoPicker(state) {
  const preview = resolveAvatar(state.avatarPreview)
    || (state.avatarMeme ? `assets/profile/${state.avatarMeme}.jpg` : null);
  return `
  <div class="photoCenter">
    <button type="button" class="photoPick" id="photo" aria-label="انتخاب عکس پروفایل">
      ${preview ? `<img src="${esc(preview)}" alt="عکس پروفایل">` : PH}
      <span class="cam">${CAM}</span>
    </button>
    <span class="opt">عکس پروفایل · دلخواه</span>
    <input type="file" id="photo-file" accept="image/jpeg,image/png,image/webp" hidden>
  </div>
  <div class="memePick"><div class="pickGrid">
    ${PROFILE_MEMES.map((m, i) => `
      <button type="button" data-meme="${m}" class="${state.avatarMeme === m && !state.avatarPreview ? 'sel' : ''}"
        aria-pressed="${state.avatarMeme === m && !state.avatarPreview}" aria-label="پروفایل میم ${fa(i + 1)}"><img src="assets/profile/${m}.jpg" alt="" loading="lazy" decoding="async"></button>`).join('')}
  </div></div>`;
}

function wirePhotoPicker(app, state, rerender) {
  const file = app.querySelector('#photo-file');
  on(app, '#photo', () => file.click());
  file.onchange = () => {
    if (file.files[0]) state.onPhoto(file.files[0]);
  };
  app.querySelectorAll('[data-meme]').forEach((b) => {
    b.onclick = () => { state.onMeme(b.dataset.meme); rerender(); };
  });
}

export function renderSignup(app, { state, errMsg, errField, busy, onSubmit, onLogin, rerender }) {
  app.innerHTML = `
  <h1 style="margin-top:var(--s5)">اکانتت رو بساز</h1>
  ${photoPicker(state)}
  <label for="displayName">اسم</label>
  <input id="displayName" maxlength="30" value="${esc(state.displayName)}" autocomplete="name">
  <label for="username">نام کاربری</label>
  <input id="username" class="${errField === 'username' ? 'invalid' : ''}" maxlength="24"
    value="${esc(state.username)}" dir="ltr" style="text-align:left" autocomplete="username"
    autocapitalize="off" autocorrect="off" spellcheck="false"
    ${errField === 'username' ? 'aria-invalid="true" aria-describedby="username-err"' : ''}>
  ${errField === 'username' ? `<p class="hint error" id="username-err">${esc(errMsg)}</p>` : ''}
  ${pwField('password', 'رمز', state.password, errField === 'password' ? errMsg : '')}
  ${errField !== 'password' ? '<p class="hint">حداقل ۸ حرف.</p>' : ''}
  ${errMsg && !errField ? errBox(errMsg) : ''}
  <div class="spacer"></div>
  <button class="btn primary" id="submit" ${busy ? 'disabled' : ''}>${busy ? 'داریم می‌سازیم…' : 'ساخت اکانت'}</button>
  <button class="link" id="login">ورود</button>`;
  wireEyes(app);
  wirePhotoPicker(app, state, rerender);
  const read = () => {
    state.displayName = app.querySelector('#displayName').value;
    state.username = app.querySelector('#username').value;
    state.password = app.querySelector('#password').value;
  };
  app.querySelectorAll('input').forEach((i) => { i.oninput = read; });
  on(app, '#submit', () => { read(); onSubmit(); });
  on(app, '#login', onLogin);
}

export function renderLogin(app, { state, errMsg, busy, onSubmit, onSignup }) {
  app.innerHTML = `
  <div class="logo" style="margin-top:64px">میمش <b>کن!</b></div>
  <p class="tagline">دوباره سلام! 👋</p>
  <label for="username" style="margin-top:var(--s10)">نام کاربری</label>
  <input id="username" maxlength="24" value="${esc(state.username)}" dir="ltr"
    style="text-align:left" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false">
  ${pwField('password', 'رمز', state.password, errMsg)}
  <div class="spacer"></div>
  <button class="btn primary" id="submit" ${busy ? 'disabled' : ''}>${busy ? 'داریم وارد می‌شیم…' : 'ورود'}</button>
  <button class="link" id="signup">اکانت ندارم، می‌سازم</button>`;
  wireEyes(app);
  const read = () => {
    state.username = app.querySelector('#username').value;
    state.password = app.querySelector('#password').value;
  };
  app.querySelectorAll('input').forEach((i) => { i.oninput = read; });
  on(app, '#submit', () => { read(); onSubmit(); });
  on(app, '#signup', onSignup);
}

// ساخت اتاق با انتخاب حالت جمله؛ پیش‌فرض جمله از بازیکناست.
export function renderCreateMode(app, { mode, errMsg, onMode, onSubmit, onBack }) {
  const opt = (value, title, desc) => `
    <button class="modeOpt ${mode === value ? 'sel' : ''}" data-mode="${value}" aria-pressed="${mode === value}">
      <span class="tick" aria-hidden="true">✓</span>
      <span class="t">${title}</span><span class="d">${desc}</span>
    </button>`;
  app.innerHTML = `
  <div class="small-logo">میمش <b>کن!</b></div>
  <div class="mid">
    <h1 class="centerTitle">جمله از کجا بیاد؟</h1>
    ${errBox(errMsg)}
    <div class="modeOpts">
      ${opt('players', 'جمله از بازیکنا', 'قاضی هر راند خودش جمله می‌نویسه')}
      ${opt('ready', 'جمله آماده', 'بازی جمله می‌ده، قاضی فقط انتخاب می‌کنه')}
    </div>
  </div>
  <button class="btn primary" id="submit">ساخت اتاق</button>
  <button class="link" id="back">برگرد</button>`;
  app.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => onMode(b.dataset.mode); });
  on(app, '#submit', onSubmit);
  on(app, '#back', onBack);
}

export function renderJoin(app, { code, errMsg, onSubmit, onScan, onBack }) {
  app.innerHTML = `
  <h1 style="margin-top:var(--s5)">کد اتاق رو بزن</h1>
  <div class="mid">
    ${errBox(errMsg)}
    <input class="codeInput" id="code" inputmode="numeric" maxlength="4"
      value="${esc(code)}" aria-label="کد اتاق">
    <p class="hint center">کد چهاررقمی رو از میزبان بگیر.</p>
  </div>
  <button class="btn primary" id="submit">ورود به اتاق</button>
  <button class="link" id="scan">اسکن QR</button>
  <button class="link" id="back">برگرد</button>`;
  const input = app.querySelector('#code');
  input.focus();
  on(app, '#submit', () => onSubmit(input.value.trim()));
  on(app, '#scan', onScan);
  on(app, '#back', onBack);
}

export function renderScan(app, { errMsg, onJoin, onBack }) {
  app.innerHTML = `
  <h1 style="margin-top:var(--s5)">QR اتاق رو اسکن کن</h1>
  <div class="scanFrame" id="scan-frame">
    <video id="scan-video" playsinline muted autoplay></video>
  </div>
  ${errMsg ? `<p class="hint error center">${esc(errMsg)}</p>`
    : '<p class="muted center">دوربین رو بگیر روی QR لابی.</p>'}
  <div class="spacer"></div>
  <button class="link" id="join">ورود با کد</button>
  <button class="link" id="back">برگرد</button>`;
  on(app, '#join', onJoin);
  on(app, '#back', onBack);
  return app.querySelector('#scan-video');
}

export function renderProfile(app, { user, onEdit, onPassword, onLogout, onBack }) {
  app.innerHTML = `
  <div class="center" style="margin-top:var(--s8)">
    ${avatarHtml(user.avatarUrl, 'bigav')}
    <h1 style="margin-top:var(--s4)">${esc(user.displayName)}</h1>
    <p class="muted" dir="ltr">@${esc(user.username)}</p>
  </div>
  <div class="sheet" style="margin-top:var(--s8)">
    <button id="edit">ویرایش عکس و اسم</button>
    <button id="password">تغییر رمز</button>
  </div>
  <div class="spacer"></div>
  <button class="btn" id="logout">خروج از حساب</button>
  <button class="link" id="back">برگرد</button>`;
  on(app, '#edit', onEdit);
  on(app, '#password', onPassword);
  on(app, '#logout', onLogout);
  on(app, '#back', onBack);
}

export function renderEditProfile(app, { state, errMsg, busy, onSubmit, onBack, rerender }) {
  app.innerHTML = `
  <h1 style="margin-top:var(--s5)">ویرایش عکس و اسم</h1>
  ${photoPicker(state)}
  <label for="displayName">اسم</label>
  <input id="displayName" maxlength="30" value="${esc(state.displayName)}">
  ${errBox(errMsg)}
  <div class="spacer"></div>
  <button class="btn primary" id="submit" ${busy ? 'disabled' : ''}>ذخیره</button>
  <button class="link" id="back">برگرد</button>`;
  wirePhotoPicker(app, state, rerender);
  on(app, '#submit', () => {
    state.displayName = app.querySelector('#displayName').value;
    onSubmit();
  });
  on(app, '#back', onBack);
}

export function renderChangePassword(app, { state, errMsg, errField, busy, onSubmit, onBack }) {
  app.innerHTML = `
  <h1 style="margin-top:var(--s5)">تغییر رمز</h1>
  ${pwField('current', 'رمز فعلی', state.current, errField === 'currentPassword' ? errMsg : '')}
  ${pwField('next', 'رمز جدید', state.next, errField === 'newPassword' ? errMsg : '')}
  ${errField !== 'newPassword' ? '<p class="hint">حداقل ۸ حرف.</p>' : ''}
  <div class="spacer"></div>
  <button class="btn primary" id="submit" ${busy ? 'disabled' : ''}>ذخیرهٔ رمز تازه</button>
  <button class="link" id="back">برگرد</button>`;
  wireEyes(app);
  on(app, '#submit', () => {
    state.current = app.querySelector('#current').value;
    state.next = app.querySelector('#next').value;
    onSubmit();
  });
  on(app, '#back', onBack);
}

export function renderConnecting(app, title, onCancel) {
  app.innerHTML = `
  <div class="small-logo">میمش <b>کن!</b></div>
  <p class="status" id="conn-status" role="status" style="margin-top:40px">${esc(title)}</p>
  <div class="spacer"></div>
  <button class="btn ghost" id="conn-cancel">بی‌خیال، برگرد</button>`;
  on(app, '#conn-cancel', onCancel);
}

export function connStatus(app, txt) {
  const el = app.querySelector('#conn-status');
  if (el) el.textContent = txt;
}

export function renderWaking(app, onCancel) {
  renderConnecting(app, 'سرور خوابیده بود، داریم بیدارش می‌کنیم…', onCancel);
}

const playerRow = (p, me, statusHtml, hideHost = false, isNew = false) => `
  <div class="player${isNew ? ' newPlayer' : ''}">${avatarHtml(p.avatarUrl)}
    <span>${esc(p.name)}${p.id === me.id ? ' (تو)' : ''}${p.host && !hideHost ? ' <span class="role">میزبان</span>' : ''}
    <span class="u">@${esc(p.username)}</span></span>${statusHtml}</div>`;

export function renderGame(app, { S, me, isHost, selected, judgePick, selectedSentence, errMsg, draft, joinUrl, handlers,
  animate = true, newPlayerIds = [] }) {
  // انیمیشن ورود فقط وقتی صفحه عوض شده؛ رندر دوبارهٔ همان صفحه ساکن است.
  app.classList?.toggle('enter', animate);
  const fresh = new Set(newPlayerIds);
  const judge = S.players.find((p) => p.id === S.judgeId);
  const iAmJudge = me.id === S.judgeId;
  const prompt = `<div class="prompt"><p>${esc(S.sentence)}</p></div>`;
  // در لابی دلیل شروع‌نشدن همان متن بالای دکمه است؛ بنر خطای بالای صفحه تکرارش نمی‌کند.
  let body = S.phase === 'lobby' ? '' : errBox(errMsg);

  if (S.phase === 'searching') {
    body += `
    <div class="mid">
      <h1 class="centerTitle waitPulse">داریم بازیکن پیدا می‌کنیم…</h1>
      <div class="searchList" style="margin-top:var(--s8)">${S.players.filter((p) => p.connected).map((p) =>
        playerRow(p, me, p.id === me.id ? '<span class="st">تو</span>' : '<span class="st">اومد ✓</span>', true, fresh.has(p.id))).join('')}
      </div>
    </div>
    <button class="btn ghost" id="leave">بی‌خیال، برگرد</button>`;
  } else if (S.phase === 'lobby' && S.quick) {
    const ps = S.players.filter((p) => p.connected);
    body += `
    <div class="mid">
      <h1 class="centerTitle waitPulse">همه اومدن!</h1>
      <div class="searchList" style="margin-top:var(--s8)">${ps.map((p) => playerRow(p, me,
        `<span class="st ${p.ready ? '' : 'wait'}">${p.ready ? 'آماده ✓' : 'منتظریم…'}</span>`, true, fresh.has(p.id))).join('')}
      </div>
    </div>
    <button class="btn ghost" id="leave">ترک بازی</button>`;
  } else if (S.phase === 'lobby') {
    const ps = S.players.filter((p) => p.connected);
    const notReady = ps.filter((p) => !p.ready);
    body += `
    <h1>اتاق آماده‌ست!</h1>
    <div class="qrbox">${qrSvg(joinUrl)}<div class="code">${fa(S.code)}</div></div>
    <div>${ps.map((p) => playerRow(p, me,
      `<span class="st ${p.ready ? '' : 'wait'}">${p.ready ? 'آماده ✓' : 'منتظریم…'}</span>`, false, fresh.has(p.id))).join('')}
    </div>
    ${ps.length < MINP || notReady.length
      ? `<p class="status" role="status">${ps.length < MINP
        ? `برای شروع حداقل ${fa(MINP)} نفر لازمه؛ QR رو بده دوستات اسکن کنن.`
        : `منتظر آماده شدن ${notReady.map((p) => esc(p.name)).join('، ')} هستیم.`}</p>` : ''}
    <div class="spacer"></div>
    ${isHost
      ? '<button class="btn red" id="start">شروع بازی</button>'
      : `<button class="btn primary" id="ready" aria-pressed="${!!playerOf(S, me.id)?.ready}">${playerOf(S, me.id)?.ready ? 'آماده نیستم' : 'آماده‌ام'}</button>`}
    <button class="btn ghost" id="leave">ترک اتاق</button>`;
  } else if (S.phase === 'writing') {
    body += iAmJudge && S.sentenceMode === 'ready' && !S.quick ? `
    <div class="mid">
      <h1 class="centerTitle">یه جمله انتخاب کن</h1>
      <div class="modeOpts sentenceOpts">${(S.sentenceOptions || []).map((text) => `
        <button class="modeOpt sent ${selectedSentence === text ? 'sel' : ''}" data-sentence="${esc(text)}" aria-pressed="${selectedSentence === text}">
          <span class="tick" aria-hidden="true">✓</span><span class="t">${esc(text)}</span>
        </button>`).join('')}
      </div>
    </div>
    <button class="btn primary" id="send-sentence" ${selectedSentence ? '' : 'disabled'}>همینه</button>
    <button class="link" id="refresh-sentences">جمله‌های دیگه ↻</button>`
      : iAmJudge && !S.quick ? `
    <div class="mid">
      <h1>جمله‌ت رو بنویس 👑</h1>
      <textarea id="sentence" maxlength="140" aria-label="جملهٔ قاضی" placeholder="یه جملهٔ بامزه بنویس…">${esc(draft || '')}</textarea>
      <button class="btn primary" id="send-sentence">ثبت جمله</button>
    </div>`
      : `
    <div class="center mid">
      ${avatarHtml(judge?.avatarUrl, 'bigav')}
      <h1 style="margin-top:var(--s5)">${esc(judge ? judge.name : 'قاضی')} داره جمله<br>${S.quick ? 'آماده می‌شه…' : S.sentenceMode === 'ready' ? 'انتخاب می‌کنه…' : 'می‌نویسه…'}</h1>
      ${judge ? `<p class="muted" style="margin-top:var(--s2)" dir="ltr">@${esc(judge.username)}</p>` : ''}
    </div>`;
  } else if (S.phase === 'submit') {
    const sent = S.submitted.includes(me.id);
    if (!iAmJudge && !sent) {
      body += `${prompt}
      <p class="handNote">کارت خنده‌دارتر رو انتخاب کن</p>
      <div class="hand ${animate ? 'deal' : ''}">${[0, 1].map((col) =>
        `<div class="handCol">${(S.myHand || []).map((c, i) => [c, i]).filter(([, i]) => i % 2 === col)
          .map(([c, i]) => `<button class="meme ${selected === c ? 'sel' : ''}" data-card="${c}" style="--i:${i};--r:${i % 2 ? -3 : 3}deg" aria-pressed="${selected === c}" aria-label="کارت ${fa(i + 1)}"><img src="${cardImg(c)}" ${cardSize(c)} alt="" loading="lazy" decoding="async"></button>`).join('')}</div>`).join('')}
      </div>
      <button class="btn primary" id="send" style="margin-top:14px" ${selected == null ? 'disabled' : ''}>فرستادن این کارت</button>`;
    } else {
      const others = S.players.filter((p) => p.connected && p.id !== S.judgeId);
      body += `<div class="mid">
        <div class="prompt bigPrompt"><p>${esc(S.sentence)}</p></div>
        <div class="waitList" style="margin-top:var(--s8)">${others.map((p) => playerRow(p, me,
          S.submitted.includes(p.id) ? '<span class="st">فرستاد ✓</span>' : '<span class="st wait">منتظریم…</span>')).join('')}
        </div>
      </div>`;
    }
  } else if (S.phase === 'judging') {
    // کارت‌های فرستاده‌شده همه یک اندازهٔ استانداردند. قاضی ناشناس انتخاب می‌کند و
    // سرور صاحب کارت را به او نمی‌فرستد؛ بازیکن‌ها نام و عکس فرستنده را می‌بینند.
    body += `<div class="mid">
      <div class="prompt bigPrompt"><p>${esc(S.sentence)}</p></div>
      <div class="judgeGrid ${animate ? 'deal' : ''}">${S.judgingCards.map((c, i) => {
        const owner = c.owner ? playerOf(S, c.owner) : null;
        const img = `<img src="${cardImg(c.card)}" alt="" loading="lazy" decoding="async">`;
        const who = !iAmJudge && owner
          ? `<div class="who" style="--i:${i}">${avatarHtml(owner.avatarUrl)}${esc(owner.name)}${owner.id === me.id ? ' (تو)' : ''}</div>` : '';
        return iAmJudge
          ? `<button class="meme uniform ${judgePick === c.slot ? 'sel' : ''}" data-slot="${c.slot}" style="--i:${i}" aria-pressed="${judgePick === c.slot}" aria-label="کارت ناشناس ${fa(i + 1)}">${img}</button>`
          : `<div class="sentCard" style="--i:${i}"><div class="meme uniform">${img}</div>${who}</div>`;
      }).join('')}
      </div>
    </div>
    ${iAmJudge
      ? `<button class="btn primary" id="pick" ${judgePick == null ? 'disabled' : ''}>همینه</button>`
      : '<p class="status waitPulse" role="status">قاضی داره انتخاب می‌کنه…</p>'}`;
  } else if (S.phase === 'result') {
    // نتیجه خود میم واقعی است: جملهٔ قاضی با لاله‌زار روی صفحهٔ سفید بالای تصویر برنده.
    const w = playerOf(S, S.winner.owner);
    body += `${animate ? confetti() : ''}
    <div class="mid">
      <div class="memeSheet">
        <p>${esc(S.sentence)}</p>
        <img src="${cardImg(S.winner.card)}" ${cardSize(S.winner.card)} alt="" decoding="async">
      </div>
      <div class="winner">${avatarHtml(w?.avatarUrl)}${esc(w ? w.name : '')} برد!</div>
      <p class="muted center" style="margin-top:var(--s3)">${S.round >= ROUNDS ? 'نتیجهٔ نهایی…' : 'راند بعد…'}</p>
    </div>`;
  } else if (S.phase === 'ended') {
    // رتبه‌بندی نهایی همه را نشان می‌دهد؛ قاضی هر راند فقط در همان راند امتیاز نمی‌گیرد.
    const ranked = [...S.players].sort((a, b) => b.score - a.score);
    const top = ranked.length ? ranked[0].score : 0;
    const champs = ranked.filter((p) => p.score === top).map((p) => p.name);
    const champNames = champs.length > 2
      ? `${champs.slice(0, -1).join('، ')} و ${champs[champs.length - 1]}`
      : champs.join(' و ');
    const champVerb = champs.length > 1 ? 'قهرمان شدن' : 'قهرمان شد';
    body += `
    <div class="mid"><h1 class="center">${S.endMsg ? esc(S.endMsg)
      : `${esc(champNames)} ${champVerb}! 🏆`}</h1>
    <div style="margin-top:var(--s8)">${ranked.map((p, i) => `
      <div class="rank ${i === 0 ? 'first' : ''}">${avatarHtml(p.avatarUrl)}${esc(p.name)}${p.id === me.id ? ' (تو)' : ''}<span class="pts">${fa(p.score)}</span></div>`).join('')}
    </div>
    </div>
    ${isHost ? '<button class="btn primary" id="again">یه دست دیگه</button>'
      : '<p class="status">اگه میزبان «یه دست دیگه» بزنه، برمی‌گردیم توی لابی.</p>'}
    <button class="btn" id="leave">برگشت به خانه</button>`;
  }

  app.innerHTML = body;
  on(app, '#leave', handlers.leave);
  on(app, '#ready', () => handlers.intent({ t: 'ready' }));
  on(app, '#start', handlers.start);
  on(app, '#again', handlers.again);
  on(app, '#send', handlers.send);
  on(app, '#pick', handlers.pick);
  const ta = app.querySelector('#sentence');
  // ثبت جمله مقدار را همان لحظه از خود تکست‌باکس می‌خواند، نه فقط از draft؛
  // اگر رویداد تایپ روی گوشی جا افتاده باشد دکمه باز هم جملهٔ دیده‌شده را می‌فرستد.
  on(app, '#send-sentence', () => handlers.sendSentence(ta ? ta.value : undefined));
  on(app, '#refresh-sentences', handlers.refreshSentences);
  app.querySelectorAll('[data-sentence]').forEach((el) => {
    el.onclick = () => handlers.selectSentence(el.dataset.sentence);
  });
  if (ta) {
    ta.oninput = () => handlers.draft(ta.value);
    ta.onchange = () => handlers.draft(ta.value);
    // فوکوس فقط هنگام ورود به صفحه؛ رندر دوباره وسط تایپ کیبورد را به‌هم نمی‌ریزد.
    if (animate) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
  app.querySelectorAll('[data-card]').forEach((el) => {
    el.onclick = () => handlers.selectCard(+el.dataset.card);
  });
  app.querySelectorAll('[data-slot]').forEach((el) => {
    el.onclick = () => handlers.selectSlot(+el.dataset.slot);
  });
}

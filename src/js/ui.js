// رندر صفحه‌ها طبق موکاپ تأییدشده؛ فقط نمایش و وصل کردن رویدادها به handlerهای main.
// متن حداقل است، شمارنده‌ای نیست، هیچ میمی روی دکمه نیست و گالری همهٔ کارت‌ها هم نیست.
import { cardImg, COLLAGE, ROUNDS, MINP } from './data.js';
import { avatarDataUri } from './avatar.js';
import { playerOf } from './game.js';
import qrcode from './qr-gen.js';

export function fa(n) {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const errHtml = (errMsg) => (errMsg ? `<div class="err">${esc(errMsg)}</div>` : '');
const avatar = (name, cls = '') => `<img class="${cls}" src="${avatarDataUri(name || 'بازیکن')}" alt="">`;

// QR لینک ورود به همین اتاق؛ اسکنش مستقیم وارد اتاق می‌شود.
export function qrSvg(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let cells = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) cells += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
    }
  }
  return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR ورود به اتاق"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#1d1a16">${cells}</g></svg>`;
}

export function renderHome(app, { name, errMsg, mode, onCreate, onJoinMode, onJoin, onScan, onBack }) {
  const joinBox = mode === 'join' ? `
    <input id="code" class="code" inputmode="numeric" maxlength="4" placeholder="----" aria-label="کد اتاق">
    <button class="btn primary" id="join">ورود</button>
    <button class="btn ghost" id="back">برگرد</button>` : `
    <button class="btn primary" id="create">ساخت اتاق</button>
    <button class="btn" id="join-mode">ورود با کد</button>
    <button class="btn" id="scan">اسکن QR</button>`;
  app.innerHTML = `
  <div class="logo">میمش <b>کن!</b></div>
  <p class="tagline">جمله از قاضی، <mark>میم از تو!</mark></p>
  <div class="art" aria-hidden="true">
    ${COLLAGE.map((c, i) => `<figure class="a${i + 1}"><img src="${cardImg(c)}" alt=""></figure>`).join('')}
  </div>
  <div class="spacer"></div>
  ${errHtml(errMsg)}
  <input id="name" maxlength="20" value="${esc(name)}" placeholder="اسمت چیه؟" aria-label="اسمت چیه؟">
  ${joinBox}`;
  const on = (id, fn) => { const el = app.querySelector(id); if (el) el.onclick = fn; };
  on('#create', onCreate);
  on('#join-mode', onJoinMode);
  on('#scan', onScan);
  on('#back', onBack);
  on('#join', () => onJoin(app.querySelector('#code').value.trim()));
  if (mode === 'join') app.querySelector('#code').focus();
}

export function renderScan(app, { errMsg, onCancel }) {
  app.innerHTML = `
  <h1>QR اتاق رو بگیر جلو دوربین</h1>
  ${errHtml(errMsg)}
  <video class="scan" id="scan-video" playsinline muted></video>
  <div class="spacer"></div>
  <button class="btn ghost" id="scan-cancel">بی‌خیال، برگرد</button>`;
  app.querySelector('#scan-cancel').onclick = onCancel;
  return app.querySelector('#scan-video');
}

export function renderConnecting(app, title, onCancel) {
  app.innerHTML = `
  <div class="small-logo">میمش <b>کن!</b></div>
  <p class="status" id="conn-status" style="margin-top:40px">${esc(title)}</p>
  <div class="spacer"></div>
  <button class="btn ghost" id="conn-cancel">بی‌خیال، برگرد</button>`;
  app.querySelector('#conn-cancel').onclick = onCancel;
}

export function connStatus(app, txt) {
  const el = app.querySelector('#conn-status');
  if (el) el.textContent = txt;
}

// سرور رایگان بعد از بی‌استفاده ماندن می‌خوابد؛ بیدار شدنش را به بازیکن نشان می‌دهیم.
export function renderWaking(app, onCancel) {
  renderConnecting(app, 'سرور خوابیده بود، داریم بیدارش می‌کنیم…', onCancel);
}

const playerRow = (p, me, statusHtml) => `
  <div class="player">${avatar(p.name)}${esc(p.name)}${p.id === me.id ? ' (تو)' : ''}${p.host ? '<span class="role">میزبان</span>' : ''}${statusHtml}</div>`;

export function renderGame(app, { S, me, isHost, selected, errMsg, draft, joinUrl, handlers }) {
  const judge = S.players.find((p) => p.id === S.judgeId);
  const iAmJudge = me.id === S.judgeId;
  const prompt = `<div class="prompt"><p>${esc(S.sentence)}</p></div>`;
  let body = errHtml(errMsg);

  if (S.phase === 'lobby') {
    const ps = S.players.filter((p) => p.connected);
    const notReady = ps.filter((p) => !p.ready);
    body += `
    <h1>اتاق آماده‌ست!</h1>
    <div class="qrbox">${qrSvg(joinUrl)}<div class="code">${fa(S.code)}</div></div>
    <div>${ps.map((p) => playerRow(p, me,
      `<span class="st ${p.ready ? '' : 'wait'}">${p.ready ? 'آماده ✓' : 'منتظریم…'}</span>`)).join('')}
    </div>
    ${ps.length < MINP || notReady.length
      ? `<p class="status">${ps.length < MINP
        ? `برای شروع حداقل ${fa(MINP)} نفر لازمه؛ QR رو بده دوستات اسکن کنن.`
        : `منتظر آماده شدن ${notReady.map((p) => esc(p.name)).join('، ')} هستیم.`}</p>` : ''}
    <div class="spacer"></div>
    ${isHost
      ? `<button class="btn red" id="start">شروع بازی</button>`
      : `<button class="btn primary" id="ready">${playerOf(S, me.id)?.ready ? 'آماده نیستم' : 'آماده‌ام'}</button>`}
    <button class="btn ghost" id="leave">ترک اتاق</button>`;
  } else if (S.phase === 'writing') {
    body += iAmJudge ? `
    <h1>جمله‌ت رو بنویس 👑</h1>
    <textarea id="sentence" maxlength="140" placeholder="یه جملهٔ بامزه بنویس…">${esc(draft || '')}</textarea>
    <button class="btn primary" id="send-sentence">ثبت جمله</button>`
      : `
    <div class="center" style="margin-top:210px">
      ${avatar(judge ? judge.name : '', 'bigav')}
      <h1 style="margin-top:20px;padding-left:0">${esc(judge ? judge.name : 'قاضی')} داره جمله<br>می‌نویسه…</h1>
    </div>`;
  } else if (S.phase === 'submit') {
    const sent = S.subs[me.id] != null;
    if (!iAmJudge && !sent) {
      body += `${prompt}
      <div class="hand">${(S.myHand || []).map((c) =>
        `<button class="meme ${selected === c ? 'sel' : ''}" data-card="${c}" aria-label="کارت میم"><img src="${cardImg(c)}" alt=""></button>`).join('')}
      </div>
      <button class="btn primary" id="send" style="margin-top:14px" ${selected == null ? 'disabled' : ''}>فرستادن این کارت</button>`;
    } else {
      // صفحهٔ ثابت قاضی بعد از ثبت جمله، و همان نما برای بازیکنی که کارتش را فرستاده.
      const others = S.players.filter((p) => p.connected && p.id !== S.judgeId);
      body += `${prompt}
      <div style="margin-top:30px">${others.map((p) => playerRow(p, me,
        S.subs[p.id] != null ? '<span class="st">فرستاد ✓</span>' : '<span class="st wait">منتظریم…</span>')).join('')}
      </div>`;
    }
  } else if (S.phase === 'judging') {
    const order = S.subOrder || Object.keys(S.subs);
    body += `${prompt}
    <div class="hand">${order.map((o) => {
      const owner = playerOf(S, o);
      const inner = `<img src="${cardImg(S.subs[o])}" alt=""><div class="who">${avatar(owner ? owner.name : '')}${esc(owner ? owner.name : '')}</div>`;
      return iAmJudge
        ? `<button class="meme" data-owner="${o}">${inner}</button>`
        : `<div class="meme">${inner}</div>`;
    }).join('')}
    </div>`;
  } else if (S.phase === 'result') {
    const w = playerOf(S, S.winner.owner);
    body += `
    <div class="center" style="margin-top:80px">
      <div class="crown">👑</div>
      <h1 style="padding-left:0">${esc(w ? w.name : '')} برد!</h1>
      <div class="meme win"><img src="${cardImg(S.winner.card)}" alt=""></div>
      <p class="muted">${S.round >= ROUNDS ? 'نتیجهٔ نهایی…' : 'راند بعد…'}</p>
    </div>`;
  } else if (S.phase === 'ended') {
    // قاضی در لیست امتیازها نیست؛ فقط بازیکن‌ها رتبه دارند و قاضی جدا معرفی می‌شود.
    const ranked = S.players.filter((p) => p.id !== S.judgeId)
      .sort((a, b) => b.score - a.score);
    const top = ranked.length ? ranked[0].score : 0;
    const champs = ranked.filter((p) => p.score === top).map((p) => p.name);
    body += `
    <h1 class="center" style="margin-top:30px;padding-left:0">${S.endMsg ? esc(S.endMsg)
      : `${esc(champs.join(' و '))} قهرمان شد! 🏆`}</h1>
    <div style="margin-top:34px">${ranked.map((p, i) => `
      <div class="rank ${i === 0 ? 'first' : ''}">${avatar(p.name)}${esc(p.name)}${p.id === me.id ? ' (تو)' : ''}<span class="pts">${fa(p.score)}</span></div>`).join('')}
    </div>
    ${judge ? `<div class="judgeNote">${avatar(judge.name)}${esc(judge.name)} قاضی این دست بود</div>` : ''}
    <div class="spacer"></div>
    ${isHost ? '<button class="btn primary" id="again">یه دست دیگه</button>'
      : '<p class="status">اگه میزبان «یه دست دیگه» بزنه، برمی‌گردیم توی لابی.</p>'}
    <button class="btn" id="leave">برگشت به خانه</button>`;
  }

  app.innerHTML = body;
  const on = (id, fn) => { const el = app.querySelector(id); if (el) el.onclick = fn; };
  on('#leave', handlers.leave);
  on('#ready', () => handlers.intent({ t: 'ready' }));
  on('#start', handlers.start);
  on('#again', handlers.again);
  on('#send', handlers.send);
  on('#send-sentence', handlers.sendSentence);
  const ta = app.querySelector('#sentence');
  if (ta) {
    ta.oninput = () => handlers.draft(ta.value);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  app.querySelectorAll('[data-card]').forEach((el) => {
    el.onclick = () => handlers.selectCard(+el.dataset.card);
  });
  app.querySelectorAll('[data-owner]').forEach((el) => {
    el.onclick = () => handlers.intent({ t: 'pick', owner: el.dataset.owner });
  });
}

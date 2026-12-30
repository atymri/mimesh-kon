// رندر صفحه‌ها؛ فقط نمایش و وصل کردن رویدادها به handlerهایی که main می‌دهد.
import { cardImg, ROUNDS, MAXP, MINP } from './data.js';
import { playerOf } from './game.js';

export function fa(n) {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function crownSVG() {
  return `<svg class="crown" viewBox="0 0 120 92" xmlns="http://www.w3.org/2000/svg" aria-label="برنده">
<path d="M10 78 L4 26 L38 52 L60 10 L82 52 L116 26 L110 78 Z" fill="#c62f24" stroke="#201512" stroke-width="6" stroke-linejoin="round"/>
<rect x="10" y="74" width="100" height="13" rx="5" fill="#ffc93c" stroke="#201512" stroke-width="5"/>
<circle cx="60" cy="60" r="8" fill="#fff6df" stroke="#201512" stroke-width="4"/>
<circle cx="30" cy="66" r="5.5" fill="#fff6df" stroke="#201512" stroke-width="3.5"/>
<circle cx="90" cy="66" r="5.5" fill="#fff6df" stroke="#201512" stroke-width="3.5"/>
<circle cx="60" cy="10" r="7" fill="#ffc93c" stroke="#201512" stroke-width="4"/>
<circle cx="5" cy="24" r="6" fill="#ffc93c" stroke="#201512" stroke-width="4"/>
<circle cx="115" cy="24" r="6" fill="#ffc93c" stroke="#201512" stroke-width="4"/>
</svg>`;
}

export function renderHome(app, { name, errMsg, onCreate, onJoin }) {
  app.innerHTML = `
  <h1>میمش کن!</h1>
  <p class="sub">جمله رو بخون، خنده‌دارترین میم رو رو کن، قاضی برنده رو انتخاب می‌کنه.</p>
  ${errMsg ? `<div class="err" style="display:block">${esc(errMsg)}</div>` : ''}
  <div class="card">
    <label for="name">اسمت چیه؟</label>
    <input id="name" maxlength="20" value="${esc(name)}" placeholder="مثلاً امیرمهدی">
    <div class="stack">
      <button class="primary" id="create">ساخت اتاق</button>
      <div>
        <label for="code">کد اتاق دوستت</label>
        <input id="code" class="code" inputmode="numeric" maxlength="4" placeholder="----">
        <button id="join">ورود با کد</button>
      </div>
    </div>
    <p class="small center mt">بازی با ${fa(MINP)} تا ${fa(MAXP)} نفره. یک نفر قاضی می‌شه و تا آخر بازی قاضی می‌مونه.</p>
  </div>`;
  app.querySelector('#create').onclick = onCreate;
  app.querySelector('#join').onclick = () => onJoin(app.querySelector('#code').value.trim());
}

export function renderConnecting(app, title, onCancel) {
  app.innerHTML = `
  <div class="top"><div class="logo">میمش کن!</div></div>
  <div class="card center">
    <div class="sentence">${title}</div>
    <p class="small" id="conn-status">در حال وصل شدن…</p>
    <button id="conn-cancel">بی‌خیال، برگرد</button>
  </div>`;
  app.querySelector('#conn-cancel').onclick = onCancel;
}

export function connStatus(app, txt) {
  const el = app.querySelector('#conn-status');
  if (el) el.textContent = txt;
}

// سرور رایگان بعد از بی‌استفاده ماندن می‌خوابد؛ بیدار شدنش را به بازیکن نشان می‌دهیم.
export function renderWaking(app, onCancel) {
  renderConnecting(app, 'سرور در حال بیدار شدن…', onCancel);
  connStatus(app, 'سرور بازی خوابیده بود، داریم بیدارش می‌کنیم. چند ثانیه صبر کن…');
}

export function renderGame(app, { S, me, isHost, selected, handlers }) {
  const myHand = S.myHand || [];
  const judge = S.players.find((p) => p.id === S.judgeId);
  const iAmJudge = me.id === S.judgeId;
  let body = '';
  const head = `<div class="top"><div class="logo">میمش کن!</div><div class="pill">اتاق ${esc(S.code)}</div></div>`;
  if (S.phase === 'lobby') {
    const ps = S.players.filter((p) => p.connected);
    const canStart = isHost && ps.length >= MINP && ps.every((p) => p.ready);
    body = `${head}
    <p class="hint">این کد رو بده به دوستات تا بیان توی اتاق:</p>
    <div class="card"><div class="roomcode">${esc(S.code)}</div>
    ${ps.map((p) => `<div class="player"><div class="avatar">${esc(p.name[0] || '؟')}</div>${esc(p.name)}${p.host ? ' (میزبان)' : ''}${p.id === me.id ? ' (تو)' : ''}<span class="tag ${p.ready ? 'ok' : ''}">${p.ready ? 'آماده' : 'منتظر'}</span></div>`).join('')}
    </div>
    <p class="status">${fa(ps.length)} نفر توی اتاقن. برای شروع حداقل ${fa(MINP)} نفر لازمه و همه باید آماده باشن.</p>
    <div class="stack">
      ${isHost ? `<button class="primary" id="start" ${canStart ? '' : 'disabled'}>شروع بازی</button>`
        : `<button class="primary" id="ready">${playerOf(S, me.id) && playerOf(S, me.id).ready ? 'آماده نیستم' : 'آماده‌ام'}</button>`}
      <button id="leave">ترک اتاق</button>
    </div>`;
  } else if (S.phase === 'started') {
    // فاز ۱: شروع بازی روی سرور ثبت شده؛ دورهای بازی در فاز ۲ روی سرور می‌آیند.
    body = `${head}
    <div class="card center">
      <div class="sentence">بازی شروع شد!</div>
      <p class="small">اتاق ${esc(S.code)} با ${fa(S.players.filter((p) => p.connected).length)} نفر روی سرور شروع شد. دورهای بازی به‌زودی همین‌جا می‌آیند.</p>
      ${S.players.map((p) => `<div class="player"><div class="avatar">${esc(p.name[0] || '؟')}</div>${esc(p.name)}${p.host ? ' (میزبان)' : ''}${p.id === me.id ? ' (تو)' : ''}<span class="tag ${p.connected ? 'ok' : ''}">${p.connected ? 'داخل بازی' : 'قطع شده'}</span></div>`).join('')}
    </div>
    <div class="stack mt"><button id="leave">ترک اتاق</button></div>`;
  } else if (S.phase === 'submit') {
    const done = Object.keys(S.subs).length;
    const total = S.players.filter((p) => p.connected && p.id !== S.judgeId).length;
    body = `${head}
    <div class="pill center" style="align-self:center">دور ${fa(S.round)} از ${fa(ROUNDS)} · قاضی: ${esc(judge ? judge.name : '')}</div>
    <div class="card mt"><div class="sentence">${esc(S.sentence)}</div></div>
    ${iAmJudge ? `<p class="status">تو قاضی‌ای. بازیکن‌ها دارن کارت انتخاب می‌کنن… (${fa(done)} از ${fa(total)})</p>`
      : S.subs[me.id] != null ? `<p class="status">کارتت رفت. منتظر بقیه‌ایم… (${fa(done)} از ${fa(total)})</p>`
        : `<p class="status">خنده‌دارترین کارتت رو انتخاب کن (${fa(done)} از ${fa(total)} فرستادن)</p>
      <div class="grid">${myHand.map((c) => `<button class="meme ${selected === c ? 'sel' : ''}" data-card="${c}"><img src="${cardImg(c)}" alt="کارت میم"></button>`).join('')}</div>
      <button class="primary mt" id="send" ${selected == null ? 'disabled' : ''}>همینو بفرست</button>`}`;
  } else if (S.phase === 'judging') {
    const order = S.subOrder || Object.keys(S.subs);
    body = `${head}
    <div class="card"><div class="sentence">${esc(S.sentence)}</div></div>
    <p class="status">${iAmJudge ? 'کدوم خنده‌دارتره؟ روش بزن.' : 'قاضی داره انتخاب می‌کنه…'}</p>
    <div class="grid">${order.map((o) => `<button class="meme" data-owner="${o}" ${iAmJudge ? '' : 'disabled'}><img src="${cardImg(S.subs[o])}" alt="کارت میم"></button>`).join('')}</div>`;
  } else if (S.phase === 'result') {
    const w = playerOf(S, S.winner.owner);
    body = `${head}
    <div class="card"><div class="sentence">${esc(S.sentence)}</div></div>
    <div class="winner">${crownSVG()}<div class="meme"><img src="${cardImg(S.winner.card)}" alt="کارت برنده"></div></div>
    <p class="status">برندهٔ این دور: ${esc(w ? w.name : '')}</p>
    <div class="card">${[...S.players].sort((a, b) => b.score - a.score).map((p) => `<div class="rank">${esc(p.name)}${p.id === S.judgeId ? ' (قاضی)' : ''}<span class="score">${fa(p.score)}</span></div>`).join('')}</div>
    ${(iAmJudge || isHost) ? `<button class="primary mt" id="next">${S.round >= ROUNDS ? 'دیدن نتیجهٔ نهایی' : 'دور بعد'}</button>` : `<p class="status">منتظر دور بعد…</p>`}`;
  } else if (S.phase === 'ended') {
    const sorted = [...S.players].sort((a, b) => b.score - a.score);
    body = `${head}
    <h1 style="font-size:44px;text-align:center">پایان بازی</h1>
    ${S.endMsg ? `<p class="status">${esc(S.endMsg)}</p>` : ''}
    <div class="card">${sorted.map((p, i) => `<div class="rank">${fa(i + 1)}. ${esc(p.name)}${p.id === S.judgeId ? ' (قاضی)' : ''}<span class="score">${fa(p.score)}</span></div>`).join('')}</div>
    <div class="stack mt">
      ${isHost ? `<button class="primary" id="again">یه دست دیگه</button>` : ''}
      <button id="leave">برگرد خونه</button>
    </div>`;
  }
  app.innerHTML = body;
  const on = (id, fn) => { const el = app.querySelector(id); if (el) el.onclick = fn; };
  on('#leave', handlers.leave);
  on('#ready', () => handlers.intent({ t: 'ready' }));
  on('#start', handlers.start);
  on('#again', handlers.again);
  on('#send', handlers.send);
  on('#next', () => handlers.intent({ t: 'next' }));
  app.querySelectorAll('[data-card]').forEach((el) => {
    el.onclick = () => handlers.selectCard(+el.dataset.card);
  });
  app.querySelectorAll('[data-owner]').forEach((el) => {
    el.onclick = () => handlers.intent({ t: 'pick', owner: el.dataset.owner });
  });
}

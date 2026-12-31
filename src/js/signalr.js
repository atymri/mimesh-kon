// کلاینت سبک SignalR روی WebSocket با پروتکل JSON؛ بدون وابستگی و بدون CDN،
// تا روی شبکهٔ موبایل و بدون بیلد کار کند. فقط همان چیزی که فاز ۱ لازم دارد:
// negotiate، handshake، صدا زدن متد هاب و گرفتن رویداد سرور.
const RS = '\x1e'; // جداکنندهٔ رکورد در پروتکل JSON سیگنال‌آر

export function encodeMessage(obj) {
  return JSON.stringify(obj) + RS;
}

export function decodeMessages(text) {
  return text.split(RS).filter(Boolean).map((part) => JSON.parse(part));
}

export function hubHttpUrl(base) {
  return base.replace(/\/$/, '') + '/hubs/room';
}

export function hubWsUrl(base, connectionToken, accessToken) {
  const http = hubHttpUrl(base);
  const ws = http.startsWith('https://')
    ? 'wss://' + http.slice('https://'.length)
    : 'ws://' + http.slice('http://'.length);
  return ws + '?id=' + encodeURIComponent(connectionToken)
    + (accessToken ? '&access_token=' + encodeURIComponent(accessToken) : '');
}

export class RoomConnection {
  constructor(baseUrl, { onRoomUpdated, onClose, accessToken } = {}) {
    this.baseUrl = baseUrl;
    this.onRoomUpdated = onRoomUpdated;
    this.onClose = onClose;
    this.accessToken = accessToken;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.closedByUs = false;
  }

  // سرور رایگان بعد از بی‌استفاده ماندن می‌خوابد؛ اول /health را می‌زنیم تا بیدار شود.
  // onWaking وقتی صدا زده می‌شود که بیدار شدن طول کشیده و باید به بازیکن نشانش داد.
  async wake(onWaking) {
    const started = Date.now();
    let wakingShown = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(this.baseUrl + '/health', { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) return true;
      } catch (e) { /* سرور هنوز خواب است یا شبکه قطع است؛ دوباره تلاش می‌کنیم */ }
      if (!wakingShown && Date.now() - started > 2500) {
        wakingShown = true;
        onWaking && onWaking();
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
    return false;
  }

  async connect() {
    const token = typeof this.accessToken === 'function'
      ? await this.accessToken() : this.accessToken;
    const res = await fetch(hubHttpUrl(this.baseUrl) + '/negotiate?negotiateVersion=1', {
      method: 'POST',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    if (!res.ok) throw new Error('negotiate failed: ' + res.status);
    const info = await res.json();
    const connectionToken = info.connectionToken || info.connectionId;
    if (!connectionToken) throw new Error('negotiate: no connection token');
    this._accessToken = token;

    await new Promise((resolve, reject) => {
      const ws = new WebSocket(hubWsUrl(this.baseUrl, connectionToken, this._accessToken));
      this.ws = ws;
      let handshaken = false;
      const failTimer = setTimeout(() => {
        if (!handshaken) { try { ws.close(); } catch (e) {} reject(new Error('handshake timeout')); }
      }, 15000);

      ws.onopen = () => {
        ws.send(encodeMessage({ protocol: 'json', version: 1 }));
      };
      ws.onmessage = (ev) => {
        let messages;
        try { messages = decodeMessages(String(ev.data)); } catch (e) { return; }
        for (const msg of messages) {
          if (!handshaken) {
            // اولین پیام جواب handshake است؛ خالی یعنی موفق.
            handshaken = true;
            clearTimeout(failTimer);
            if (msg.error) { reject(new Error(msg.error)); return; }
            this.pingTimer = setInterval(() => {
              if (ws.readyState === 1) ws.send(encodeMessage({ type: 6 }));
            }, 15000);
            resolve();
            continue;
          }
          if (msg.type === 1 && msg.target === 'RoomUpdated') {
            this.onRoomUpdated && this.onRoomUpdated(msg.arguments[0]);
          } else if (msg.type === 3) {
            const pending = this.pending.get(msg.invocationId);
            if (pending) {
              this.pending.delete(msg.invocationId);
              if (msg.error) pending.reject(new Error(msg.error));
              else pending.resolve(msg.result);
            }
          } else if (msg.type === 7) {
            try { ws.close(); } catch (e) {}
          }
          // type 6 پینگ سرور است؛ جواب لازم ندارد.
        }
      };
      ws.onerror = () => {
        if (!handshaken) { clearTimeout(failTimer); reject(new Error('websocket error')); }
      };
      ws.onclose = () => {
        clearInterval(this.pingTimer);
        for (const pending of this.pending.values()) pending.reject(new Error('connection closed'));
        this.pending.clear();
        if (!handshaken) { clearTimeout(failTimer); reject(new Error('websocket closed')); }
        else if (!this.closedByUs) this.onClose && this.onClose();
      };
    });
  }

  invoke(target, ...args) {
    if (!this.ws || this.ws.readyState !== 1) return Promise.reject(new Error('not connected'));
    const invocationId = String(this.nextId++);
    return new Promise((resolve, reject) => {
      this.pending.set(invocationId, { resolve, reject });
      this.ws.send(encodeMessage({ type: 1, invocationId, target, arguments: args }));
    });
  }

  send(target, ...args) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(encodeMessage({ type: 1, target, arguments: args }));
    }
  }

  close() {
    this.closedByUs = true;
    clearInterval(this.pingTimer);
    try { this.ws && this.ws.close(); } catch (e) {}
    this.ws = null;
  }
}

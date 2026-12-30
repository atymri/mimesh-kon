// منسوخ از فاز ۱ بک‌اند: مسیر اصلی بازی دیگر از واسطه‌های MQTT نمی‌رود و روی سرور
// خودمان است (src/js/signalr.js). این فایل فقط برای سابقه و تست‌های پروتکل مانده و
// هیچ‌جای بازی import نمی‌شود؛ در فاز ۲ همراه انتقال منطق بازی به سرور حذف می‌شود.
// transport: MQTT over WebSocket, host is authoritative.
// چند واسطهٔ عمومی هم‌زمان: هرکدام که از شبکهٔ بازیکن برسد بازی روی همان می‌رود.
// پورت ۴۴۳ جلوتر است چون شبکه‌های موبایل پورت‌های غیرمعمول را می‌بندند.
export const BROKERS = [
  'wss://iot.coreflux.cloud:443/mqtt',
  'wss://demo-mqtt-ws.voltrus.id/mqtt',
  'wss://broker.connectmq.com:8084/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/',
];

export function brokerUrls(search = globalThis.location?.search ?? '') {
  const q = new URLSearchParams(search);
  return q.get('mqtt') ? [q.get('mqtt')] : BROKERS;
}

export function topic(code, rest) {
  return 'sandbox/mimesh-kon/' + code + '/' + rest;
}

export function encStr(s) {
  const b = new TextEncoder().encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

export function encLen(n) {
  const o = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    o.push(d);
  } while (n > 0);
  return o;
}

export function packet(type, body) {
  return new Uint8Array([type, ...encLen(body.length), ...body]);
}

// پیام روی همهٔ واسطه‌ها فرستاده می‌شود؛ شناسهٔ یکتا تکراری‌ها را حذف می‌کند،
// پس میزبان و مهمان فقط کافی است یک واسطهٔ مشترک داشته باشند.
export function makeEnvelope(payload, mid = Math.random().toString(36).slice(2, 12)) {
  return JSON.stringify({ mid, body: payload });
}

export function openEnvelope(payload, seen, now = Date.now()) {
  let body = payload;
  try {
    const d = JSON.parse(payload);
    if (d && d.mid) {
      if (seen.has(d.mid)) return null;
      seen.set(d.mid, now);
      body = d.body;
    }
  } catch (e) { /* پیام خام، بدون پاکت */ }
  if (seen.size > 500) {
    const cut = now - 60000;
    for (const [k, v] of seen) if (v < cut) seen.delete(k);
  }
  return body;
}

export class Mqtt {
  constructor(url, clientId, will, onMsg, onOpen, onClose) {
    this.onMsg = onMsg;
    this.onClose = onClose;
    this.buf = new Uint8Array(0);
    this.opened = false;
    this.subs = new Set();
    this.failed = false;
    this.ws = new WebSocket(url, 'mqtt');
    this.ws.binaryType = 'arraybuffer';
    this.connTimeout = setTimeout(() => {
      if (!this.opened) { this.failed = true; try { this.ws.close(); } catch (e) {} }
    }, 10000);
    this.ws.onopen = () => {
      const flags = 0x02 | (will ? 0x04 : 0);
      let body = [...encStr('MQTT'), 4, flags, 0, 30, ...encStr(clientId)];
      if (will) body = [...body, ...encStr(will.topic), ...encStr(will.payload)];
      this.ws.send(packet(0x10, body));
      this.ping = setInterval(() => {
        if (this.ws.readyState === 1) this.ws.send(new Uint8Array([0xc0, 0]));
      }, 20000);
    };
    this.ws.onmessage = (ev) => {
      const data = new Uint8Array(ev.data);
      this.buf = new Uint8Array([...this.buf, ...data]);
      while (this.buf.length >= 2) {
        let mult = 1, len = 0, i = 1;
        while (true) {
          const d = this.buf[i++];
          len += (d & 127) * mult;
          mult *= 128;
          if (!(d & 128)) break;
          if (i > 5) break;
        }
        if (this.buf.length < i + len) break;
        const type = this.buf[0] >> 4, body = this.buf.slice(i, i + len);
        this.buf = this.buf.slice(i + len);
        if (type === 2) {
          clearTimeout(this.connTimeout);
          if (body[1] !== 0) { this.failed = true; try { this.ws.close(); } catch (e) {} return; }
          this.opened = true;
          this.subs.forEach((t) => this.rawSub(t));
          onOpen && onOpen();
        }
        if (type === 3) {
          const tl = (body[0] << 8) | body[1];
          const t = new TextDecoder().decode(body.slice(2, 2 + tl));
          const payload = new TextDecoder().decode(body.slice(2 + tl));
          this.onMsg(t, payload);
        }
      }
    };
    this.ws.onclose = () => {
      clearInterval(this.ping);
      clearTimeout(this.connTimeout);
      this.opened = false;
      if (!this.dead) this.onClose && this.onClose();
    };
    this.ws.onerror = () => { try { this.ws.close(); } catch (e) {} };
  }

  rawSub(t) {
    if (this.ws.readyState === 1) this.ws.send(packet(0x82, [0, 1, ...encStr(t), 0]));
  }

  sub(t) { this.subs.add(t); if (this.opened) this.rawSub(t); }

  pub(t, payload) {
    if (this.ws.readyState === 1) {
      this.ws.send(packet(0x30, [...encStr(t), ...new TextEncoder().encode(payload)]));
    }
  }

  close() {
    this.dead = true;
    clearInterval(this.ping);
    clearTimeout(this.connTimeout);
    try {
      if (this.ws.readyState === 1) this.ws.send(new Uint8Array([0xe0, 0]));
      this.ws.close();
    } catch (e) {}
  }
}

export class MqttMulti {
  constructor(urls, clientId, will, onMsg, onOpen, onClose, onStatus) {
    this.seen = new Map();
    this.queue = [];
    this.openedCount = 0;
    this.dead = false;
    this.firedOpen = false;
    this.onMsg = onMsg;
    this.onOpen = onOpen;
    this.onClose = onClose;
    const willEnv = will
      ? { topic: will.topic, payload: JSON.stringify({ mid: 'will-' + clientId, body: will.payload }) }
      : null;
    this.clients = urls.map((u, i) => new Mqtt(
      u,
      clientId + '-' + i,
      willEnv,
      (t, payload) => {
        const body = openEnvelope(payload, this.seen);
        if (body !== null) this.onMsg(t, body);
      },
      () => {
        this.openedCount++;
        onStatus && onStatus('وصل شدیم، داریم اتاق رو آماده می‌کنیم…');
        const q = this.queue;
        this.queue = [];
        q.forEach(([t, pl]) => this.rawPub(t, pl));
        if (!this.firedOpen) { this.firedOpen = true; this.onOpen && this.onOpen(); }
      },
      () => {
        if (this.dead) return;
        const anyOpen = this.clients.some((c) => c.opened);
        const allDone = this.clients.every((c) => c.failed || c.ws.readyState === 3);
        if (!anyOpen && (this.firedOpen || allDone)) this.onClose && this.onClose();
      },
    ));
  }

  sub(t) { this.clients.forEach((c) => c.sub(t)); }

  rawPub(t, payload) { this.clients.forEach((c) => { if (c.opened) c.pub(t, payload); }); }

  pub(t, payload) {
    const env = makeEnvelope(payload);
    if (this.clients.some((c) => c.opened)) this.rawPub(t, env);
    else this.queue.push([t, env]);
  }

  close() { this.dead = true; this.clients.forEach((c) => c.close()); }
}

export function randId() {
  return Math.random().toString(36).slice(2, 10);
}

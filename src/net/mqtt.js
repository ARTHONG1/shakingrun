// 최소 MQTT 3.1.1 over WebSocket 클라이언트(QoS0). 수학 게임 net.js에서 검증된 패킷 방식을 그대로 쓴다.
// 브라우저와 Node(24+, 전역 WebSocket) 양쪽에서 동작한다.
const te = new TextEncoder(), td = new TextDecoder();
const str = (s) => {
  const b = typeof s === 'string' ? te.encode(s) : s;
  const o = new Uint8Array(2 + b.length);
  o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2);
  return o;
};
export function pkt(t, ...parts) {
  let n = 0; for (const p of parts) n += p.length;
  const L = []; let x = n;
  do { let d = x % 128; x = Math.floor(x / 128); if (x) d |= 128; L.push(d); } while (x);
  const o = new Uint8Array(1 + L.length + n); o[0] = t; o.set(L, 1);
  let k = 1 + L.length; for (const p of parts) { o.set(p, k); k += p.length; }
  return o;
}
const topics = new Map();
const tstr = (t) => topics.get(t) || (topics.set(t, str(t)), topics.get(t));

/** 연결 하나. 끊기면 onClose 한 번 부르고 끝난다(재시도는 Link가 맡는다). */
export function connect(url, { id, will, subs = [], onMsg, onOpen, onClose, timeout = 6000 }) {
  let ws, rx = new Uint8Array(0), up = false, ended = false, pid = 1, ping = 0;
  const c = {
    url, born: Date.now(),
    get up() { return up; },
    publish(topic, bytes) {
      if (up && ws.readyState === 1 && ws.bufferedAmount < 16384) { ws.send(pkt(0x30, tstr(topic), bytes)); return true; }
      return false;
    },
    close() { if (ended) return; try { if (up) ws.send(new Uint8Array([0xe0, 0])); ws.close(); } catch {} finish(); },
  };
  const finish = () => {
    if (ended) return;
    ended = true; up = false;
    clearTimeout(to); clearInterval(ping);
    onClose?.(c);
  };
  const to = setTimeout(() => { try { ws.close(); } catch {} finish(); }, timeout);
  try { ws = new WebSocket(url, 'mqtt'); } catch { setTimeout(finish, 0); return c; }
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => {
    const w = will ? [tstr(will[0]), str(will[1])] : [];
    ws.send(pkt(0x10, str('MQTT'), new Uint8Array([4, will ? 0x06 : 0x02, 0, 60]), str(id), ...w));
  };
  ws.onmessage = (e) => feed(new Uint8Array(e.data));
  ws.onclose = finish;
  ws.onerror = () => { try { ws.close(); } catch {} };

  function feed(b) {
    if (rx.length) { const m = new Uint8Array(rx.length + b.length); m.set(rx); m.set(b, rx.length); b = m; }
    let k = 0;
    while (k + 2 <= b.length) {
      let len = 0, mul = 1, h = k + 1, ok = false;
      for (let i = 0; i < 4 && h < b.length; i++) { const d = b[h++]; len += (d & 127) * mul; mul *= 128; if (!(d & 128)) { ok = true; break; } }
      if (!ok || h + len > b.length) break;
      packet(b[k], b.subarray(h, h + len));
      k = h + len;
    }
    rx = k < b.length ? b.slice(k) : new Uint8Array(0);
  }
  function packet(t, body) {
    const type = t >> 4;
    if (type === 2) { // CONNACK
      if (body[1] !== 0) { ws.close(); return; }
      clearTimeout(to);
      up = true;
      for (const s of subs) subscribe(s);
      ping = setInterval(() => { try { ws.send(new Uint8Array([0xc0, 0])); } catch {} }, 20000);
      onOpen?.(c);
    } else if (type === 3) { // PUBLISH
      const tl = (body[0] << 8) | body[1];
      const q = (t & 6) !== 0;
      const topic = td.decode(body.subarray(2, 2 + tl));
      if (q) ws.send(pkt(0x40, body.subarray(2 + tl, 4 + tl))); // PUBACK
      onMsg?.(topic, body.subarray(2 + tl + (q ? 2 : 0)), c);
    }
  }
  function subscribe(topic) {
    ws.send(pkt(0x82, new Uint8Array([pid >> 8, pid & 255]), tstr(topic), new Uint8Array([0])));
    pid = (pid % 0x7fff) + 1;
  }
  c.subscribe = (topic) => { if (!subs.includes(topic)) subs.push(topic); if (up) subscribe(topic); };
  return c;
}

/**
 * 여러 중계 서버 관리.
 * - mode 'all'(교사): 모든 주소에 동시에 붙어 있고, 각자 끊기면 따로 다시 붙는다. 학생이 어느 서버에 붙든 만난다.
 * - mode 'one'(학생): 앞쪽 주소들을 동시에 시도해 먼저 붙은 하나만 쓰고, 일정 시간 안 되면 뒤쪽(예비 서버)까지 시도한다.
 * maxAge(url): 그 시간이 지나면 rotateOk()가 true일 때 미리 다시 붙는다(Cloud Run 60분 제한 대비).
 */
export class Link {
  constructor({ urls, mode = 'one', subs = [], will, onMsg, onState, staged = 2, stageDelay = 3500, maxAge, rotateOk }) {
    Object.assign(this, { urls, mode, subs, will, onMsg, onState, staged, stageDelay, maxAge, rotateOk });
    this.conns = new Map(); // url → conn
    this.retry = new Map(); // url → 다음 대기(ms)
    this.active = null;
    this.stopped = false;
    this.fails = 0;
    this.timers = new Set();
    this.age = setInterval(() => this.checkAge(), 30000);
    mode === 'all' ? urls.forEach((u) => this.open(u)) : this.race();
  }
  id() { return 'sr' + Math.random().toString(36).slice(2, 10); }
  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); }
  open(url) {
    if (this.stopped || this.conns.has(url)) return;
    const c = connect(url, {
      id: this.id(), will: this.will, subs: [...this.subs],
      onMsg: (t, p, cc) => this.onMsg?.(t, p, cc),
      onOpen: (cc) => this.opened(cc),
      onClose: (cc) => this.closed(cc),
    });
    this.conns.set(url, c);
  }
  opened(c) {
    this.retry.set(c.url, 1000);
    if (this.mode === 'one') {
      if (this.active && this.active !== c) { c.close(); return; }
      this.active = c; this.fails = 0;
      for (const o of this.conns.values()) if (o !== c) o.close();
    }
    this.emit();
  }
  closed(c) {
    if (this.conns.get(c.url) === c) this.conns.delete(c.url);
    if (this.stopped) return;
    if (this.mode === 'all') {
      if (!this.urls.includes(c.url)) return this.emit();
      const r = this.retry.get(c.url) || 1000;
      this.retry.set(c.url, Math.min(15000, r * 2));
      this.later(() => this.open(c.url), r * (0.75 + Math.random() * 0.5));
    } else if (this.active === c) {
      this.active = null;
      this.later(() => this.race(), 300 + Math.random() * 400);
    } else if (!this.active && !this.conns.size) {
      this.fails++;
      this.later(() => this.race(), Math.min(8000, 500 * 2 ** this.fails) * (0.75 + Math.random() * 0.5));
    }
    this.emit();
  }
  race() {
    if (this.stopped || this.active) return;
    // 직전에 잘 붙었던 서버가 있으면 맨 앞에서 시도
    const first = this.urls.slice(0, this.staged), rest = this.urls.slice(this.staged);
    first.forEach((u) => this.open(u));
    if (rest.length) this.later(() => { if (!this.active) rest.forEach((u) => this.open(u)); }, this.stageDelay);
    this.emit();
  }
  checkAge() {
    if (!this.maxAge) return;
    for (const c of this.conns.values()) {
      const lim = this.maxAge(c.url);
      if (lim && c.up && Date.now() - c.born > lim && (!this.rotateOk || this.rotateOk())) c.close();
    }
  }
  publish(topic, bytes) {
    let ok = false;
    if (this.mode === 'one') ok = !!this.active?.publish(topic, bytes);
    else for (const c of this.conns.values()) ok = c.publish(topic, bytes) || ok;
    return ok;
  }
  subscribe(topic) {
    if (!this.subs.includes(topic)) this.subs.push(topic);
    for (const c of this.conns.values()) c.subscribe(topic);
  }
  /** (교사) 주소 추가/빼기: 예비 서버를 필요할 때만 쓴다 */
  add(url) { if (!this.urls.includes(url)) { this.urls.push(url); this.open(url); } }
  drop(url) { this.urls = this.urls.filter((u) => u !== url); this.conns.get(url)?.close(); }
  has(url) { return this.urls.includes(url); }
  /** (학생) 지금 서버를 맨 뒤로 보내고 다른 서버로 옮긴다(선생님 화면이 안 보일 때) */
  rotate() {
    const a = this.active;
    if (!a) return;
    this.urls = this.urls.filter((u) => u !== a.url).concat(a.url);
    a.close();
  }
  get online() { return [...this.conns.values()].filter((c) => c.up).map((c) => c.url); }
  emit() { this.onState?.(this.online, this); }
  stop() {
    this.stopped = true;
    clearInterval(this.age);
    for (const t of this.timers) clearTimeout(t);
    for (const c of [...this.conns.values()]) c.close();
  }
}

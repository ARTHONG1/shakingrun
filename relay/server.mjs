// 흔들흔들 달리기 예비 중계 서버: MQTT 3.1.1(QoS0) over WebSocket의 최소 부분만 구현한다.
// 외부 패키지 없음. 메시지를 저장하지 않고 같은 주제를 구독한 연결에 바로 넘긴다.
// GET /  → 200 ok (상태 확인), 업그레이드 /mqtt → 중계
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = +process.env.PORT || 8080;
const MAX_CONN = +process.env.MAX_CONN || 3000;
const MAX_MSG = 4096;
const PREFIX = 'arthong1/sr1/';
const subs = new Map(); // topic → Set<client>
let conns = 0, msgs = 0;

const srv = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
  // /?r=1234 → 그 방 학생 수(교사 방송 주제 구독자). 교사는 이 값이 0보다 크면 예비 서버에도 붙는다.
  const r = /[?&]r=(\d{4})\b/.exec(req.url || '');
  res.end(r ? String(subs.get(PREFIX + r[1] + '/d')?.size || 0) : `ok ${conns} ${msgs}`);
});

srv.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || conns >= MAX_CONN) return sock.destroy();
  const proto = (req.headers['sec-websocket-protocol'] || '').split(',').map((s) => s.trim());
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n` + (proto.includes('mqtt') ? 'Sec-WebSocket-Protocol: mqtt\r\n' : '') + '\r\n');
  sock.setNoDelay(true);
  client(sock);
});

function client(sock) {
  conns++;
  const me = { topics: new Set(), will: null, ok: false, buf: Buffer.alloc(0), mq: Buffer.alloc(0), frag: [], seen: Date.now(), budget: 200 };
  let dead = false;
  const end = (graceful) => {
    if (dead) return;
    dead = true; conns--;
    clearInterval(tick);
    for (const t of me.topics) { const s = subs.get(t); s?.delete(me); if (s && !s.size) subs.delete(t); }
    if (!graceful && me.will) publish(me.will[0], me.will[1], null);
    sock.destroy();
  };
  // 60초 안에 아무 것도 없으면 정리(클라이언트는 20초마다 PING). 초당 메시지 예산 200개.
  const tick = setInterval(() => { if (Date.now() - me.seen > 90000) end(false); me.budget = 200; }, 1000);
  me.send = (b) => {
    if (dead || sock.writableLength > 1 << 20) return;
    const n = b.length, h = n < 126 ? Buffer.from([0x82, n]) : n < 65536 ? Buffer.from([0x82, 126, n >> 8, n & 255]) : null;
    if (h) sock.write(Buffer.concat([h, b]));
  };
  sock.on('data', (d) => {
    me.buf = me.buf.length ? Buffer.concat([me.buf, d]) : d;
    while (me.buf.length >= 2) {
      const b = me.buf, op = b[0] & 15, fin = b[0] & 128, masked = b[1] & 128;
      let len = b[1] & 127, o = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); o = 4; }
      else if (len === 127) return end(false);
      if (!masked || len > MAX_MSG * 4) return end(false);
      if (b.length < o + 4 + len) return;
      const mask = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) p[i] ^= mask[i & 3];
      me.buf = b.subarray(o + 4 + len);
      if (op === 8) return end(false);
      if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, p.length]), p])); continue; }
      if (op === 0 || op === 2) { me.frag.push(p); if (fin) { mqtt(me, Buffer.concat(me.frag), end); me.frag = []; } }
    }
  });
  sock.on('error', () => end(false));
  sock.on('close', () => end(false));
}

const tstr = (b, o) => { const n = b.readUInt16BE(o); return [b.toString('utf8', o + 2, o + 2 + n), o + 2 + n]; };
function frame(type, body) {
  const L = []; let x = body.length;
  do { let d = x % 128; x = Math.floor(x / 128); if (x) d |= 128; L.push(d); } while (x);
  return Buffer.concat([Buffer.from([type, ...L]), body]);
}
function publish(topic, payload, from) {
  const s = subs.get(topic);
  if (!s) return;
  msgs++;
  const tb = Buffer.from(topic);
  const f = frame(0x30, Buffer.concat([Buffer.from([tb.length >> 8, tb.length & 255]), tb, payload]));
  for (const c of s) c.send(f); // MQTT처럼 보낸 쪽도 구독 중이면 받는다
}

// MQTT 스트림 → 패킷
function mqtt(me, data, end) {
  me.seen = Date.now();
  me.mq = me.mq.length ? Buffer.concat([me.mq, data]) : data;
  let k = 0;
  const b = me.mq;
  while (k + 2 <= b.length) {
    let len = 0, mul = 1, h = k + 1, ok = false;
    for (let i = 0; i < 4 && h < b.length; i++) { const d = b[h++]; len += (d & 127) * mul; mul *= 128; if (!(d & 128)) { ok = true; break; } }
    if (!ok || h + len > b.length) break;
    if (len > MAX_MSG) return end(false);
    if (packet(me, b[k], b.subarray(h, h + len), end) === false) return;
    k = h + len;
  }
  me.mq = k < b.length ? b.subarray(k) : Buffer.alloc(0);
}
function packet(me, t, body, end) {
  const type = t >> 4;
  try {
    if (!me.ok && type !== 1) { end(false); return false; }
    if (type === 1) { // CONNECT
      let [name, o] = tstr(body, 0);
      if (name !== 'MQTT' || body[o] !== 4) { me.send(frame(0x20, Buffer.from([0, 1]))); end(true); return false; }
      const flags = body[o + 1]; o += 4;
      [, o] = tstr(body, o); // client id
      if (flags & 4) {
        const [wt, o2] = tstr(body, o); const wl = body.readUInt16BE(o2);
        if (wt.startsWith(PREFIX)) me.will = [wt, Buffer.from(body.subarray(o2 + 2, o2 + 2 + wl))];
      }
      me.ok = true;
      me.send(frame(0x20, Buffer.from([0, 0])));
    } else if (type === 3) { // PUBLISH
      if (--me.budget < 0) return;
      const [topic, o] = tstr(body, 0);
      const q = (t >> 1) & 3;
      if (!topic.startsWith(PREFIX) || topic.length > 64) return;
      const payload = Buffer.from(body.subarray(o + (q ? 2 : 0)));
      if (q === 1) me.send(frame(0x40, body.subarray(o, o + 2)));
      publish(topic, payload, me);
    } else if (type === 8) { // SUBSCRIBE
      const id = body.subarray(0, 2); let o = 2; const codes = [];
      while (o < body.length) {
        const [topic, o2] = tstr(body, o); o = o2 + 1;
        // 와일드카드는 받지 않는다(방 주제를 엿보는 것 방지). 연결당 주제 8개까지.
        if (topic.startsWith(PREFIX) && !/[#+]/.test(topic) && topic.length <= 64 && me.topics.size < 8) {
          me.topics.add(topic);
          if (!subs.has(topic)) subs.set(topic, new Set());
          subs.get(topic).add(me); codes.push(0);
        } else codes.push(0x80);
      }
      me.send(frame(0x90, Buffer.concat([id, Buffer.from(codes)])));
    } else if (type === 10) { // UNSUBSCRIBE
      let o = 2;
      while (o < body.length) { const [topic, o2] = tstr(body, o); o = o2; me.topics.delete(topic); subs.get(topic)?.delete(me); }
      me.send(frame(0xb0, body.subarray(0, 2)));
    } else if (type === 12) me.send(Buffer.from([0xd0, 0])); // PINGREQ
    else if (type === 14) { end(true); return false; } // DISCONNECT
  } catch { end(false); return false; }
}

srv.listen(PORT, () => console.log(`relay on :${PORT}`));
process.on('SIGTERM', () => srv.close(() => process.exit(0)));

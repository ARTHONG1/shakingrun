// 부하 시험: 가상 학생 N명이 교사 방에 들어와 흔든다(학생 폰과 같은 규칙).
// 사용: node test/bots.mjs 방번호 [인원=35] [중계주소들(쉼표)]  예) node test/bots.mjs 4321 35 ws://localhost:8791/mqtt
// 중계주소를 빼면 공용 무료 브로커를 쓴다. 출발하면 초당 3~7회 흔든다. Ctrl+C로 끝.
import * as P from '../src/net/proto.js';
import { Link } from '../src/net/mqtt.js';

const [room = '4321', nArg = '35', urlArg] = process.argv.slice(2);
const urls = urlArg ? urlArg.split(',') : P.PUBLIC;
const N = +nArg;
const bots = [];
let lastLog = 0;

for (let i = 0; i < N; i++) {
  const b = { id: 0x7000000 + i * 977 + Math.floor(Math.random() * 900), name: `봇${i + 1}`, round: -1, raw: 0, st: 0, listed: false, rank: 0, hz: 3 + Math.random() * 4, acc: 0, sent: -1, sentAt: 0, helloAt: 0 };
  b.link = new Link({
    urls, mode: 'one', staged: 2, stageDelay: 4000, subs: [P.topicDown(room)],
    onMsg: (t, buf) => {
      const m = P.decode(buf); if (!m || m.t !== 10) return;
      b.tag ??= m.tag;
      if (b.tag !== m.tag) return;
      if (m.round !== b.round) { b.round = m.round; b.raw = 0; b.sent = -1; }
      b.st = m.st; const me = m.list.find((p) => p.id === b.id); b.listed = !!me; b.rank = me?.rank || 0;
      if (b.st === 0) b.raw = 0;
    },
  });
  bots.push(b);
}

let prev = performance.now();
setInterval(() => {
  const now = performance.now(), dt = (now - prev) / 1000; prev = now;
  for (const b of bots) {
    if (!b.link.online.length || b.tag == null) continue;
    if (now - b.helloAt > (b.listed ? 10000 : 1500)) { b.helloAt = now; b.link.publish(P.topicUp(room), P.hello(b.id, 0, b.name, b.tag)); }
    if (b.st === 2 && b.round >= 0) { b.acc += b.hz * dt; while (b.acc >= 1) { b.acc--; b.raw++; } }
    if (b.round >= 0 && (b.st >= 2 || b.raw) && ((b.raw !== b.sent && now - b.sentAt >= 500) || now - b.sentAt > 3000)) {
      if (b.link.publish(P.topicUp(room), P.steps(b.id, b.round, b.raw, b.tag))) { b.sent = b.raw; b.sentAt = now; }
    }
  }
  if (now - lastLog > 2000) {
    lastLog = now;
    const on = bots.filter((b) => b.link.online.length).length, listed = bots.filter((b) => b.listed).length;
    const st = ['대기', '준비', '경기', '끝'][bots[0].st];
    console.log(`연결 ${on}/${N} · 명단 ${listed} · ${st} · 1번 봇 ${bots[0].raw}회 ${bots[0].rank}등`);
  }
}, 100);

process.on('SIGINT', () => { for (const b of bots) { b.link.publish(P.topicUp(room), P.bye(b.id, b.tag)); b.link.stop(); } setTimeout(() => process.exit(0), 300); });

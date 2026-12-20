// 네트워크 검증: 메시지 형식 + 로컬 예비 서버로 교사 1·학생 30명 왕복 + 서버 재시작 후 자동 재연결.
import { spawn } from 'node:child_process';
import * as P from '../src/net/proto.js';
import { Link } from '../src/net/mqtt.js';

let srv;
const assert = (c, m) => { if (!c) { console.error('FAIL', m); srv?.kill('SIGKILL'); process.exit(1); } else console.log('ok ', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1) 메시지 형식
const h = P.decode(P.hello(123456789, 2, '김<하>늘12345678'));
assert(h.t === 1 && h.id === 123456789 && h.team === 2 && h.name === '김하늘12345', 'hello 왕복·이름 정리');
const s = P.decode(P.steps(42, 7, 70000));
assert(s.t === 2 && s.raw === 65535 && s.round === 7, 'steps 왕복(상한)');
const list = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, rank: i + 1, team: i % 4, raw: i * 3 }));
const d = P.decode(P.state(3, 2, 42.37, 4, 777, list));
assert(d.t === 10 && d.list.length === 40 && d.tleft === 42.4 && d.tag === 777 && d.list[39].raw === 117, `state 왕복(40명 ${P.state(3, 2, 1, 4, 1, list).length}B)`);
assert(P.decode(new Uint8Array([2, 1, 2, 3])) === null && P.decode(new Uint8Array(9).fill(10)) === null, '깨진 메시지 거부');

// 2) 로컬 예비 서버
const PORT = 8790, URL = `ws://127.0.0.1:${PORT}/mqtt`;
const startSrv = async () => { srv = spawn('node', ['relay/server.mjs'], { env: { ...process.env, PORT }, stdio: 'ignore' }); await sleep(400); };
await startSrv();

const room = '4321', got = new Map();
const teacher = new Link({ urls: [URL], mode: 'all', subs: [P.topicUp(room)], onMsg: (t, b) => { const m = P.decode(b); if (m?.t === 2) got.set(m.id, Math.max(got.get(m.id) || 0, m.raw)); } });
const students = [];
const heard = new Set();
for (let i = 1; i <= 30; i++) {
  students.push(new Link({ urls: [URL], mode: 'one', subs: [P.topicDown(room)], onMsg: (t, b) => { if (P.decode(b)?.t === 10) heard.add(i); } }));
}
await sleep(800);
assert(teacher.online.length === 1 && students.every((l) => l.online.length === 1), '교사 1 + 학생 30 연결');

// 학생마다 누적 횟수를 0.5초마다 5번 보낸다
for (let k = 1; k <= 5; k++) { students.forEach((l, i) => l.publish(P.topicUp(room), P.steps(i + 1, 1, k * (i + 1)))); teacher.publish(P.topicDown(room), P.state(1, 2, 30, 4, 1, list)); await sleep(500); }
await sleep(300);
assert(got.size === 30 && [...got].every(([id, raw]) => raw === 5 * id), '30명 누적 값 모두 도착');
assert(heard.size === 30, '교사 방송을 30명 모두 받음');
const http = await (await fetch(`http://127.0.0.1:${PORT}/?r=${room}`)).text();
assert(http === '30', `방 학생 수 조회(${http})`);
const sp = await (await fetch(`http://127.0.0.1:${PORT}/?r=9999`)).text();
assert(sp === '0', '다른 방은 0');

// 3) 서버가 죽었다 살아나도 모두 다시 붙고, 그 사이 쌓인 누적 값이 그대로 전달된다
srv.kill('SIGKILL');
await sleep(1500);
assert(teacher.online.length === 0, '서버 중단 감지');
await startSrv();
for (let t = 0; t < 40 && !(teacher.online.length && students.every((l) => l.online.length)); t++) await sleep(500);
assert(teacher.online.length === 1 && students.every((l) => l.online.length === 1), '재시작 뒤 31개 연결 자동 복구');
students.forEach((l, i) => l.publish(P.topicUp(room), P.steps(i + 1, 1, 300 + i)));
await sleep(500);
assert([...got].every(([id, raw]) => raw === 299 + id), '끊긴 동안의 누적 값 손실 없음');

// 4) 엉뚱한 주제·와일드카드 구독은 거절
let spy = 0;
const bad = new Link({ urls: [URL], mode: 'one', subs: ['#', 'arthong1/sr1/+/u'], onMsg: () => spy++ });
await sleep(500);
students[0].publish(P.topicUp(room), P.steps(1, 1, 500));
await sleep(300);
assert(spy === 0, '와일드카드 엿보기 차단');

for (const l of [teacher, bad, ...students]) l.stop();
srv.kill();
console.log('모든 네트워크 검사 통과');
process.exit(0);

// 외부 접속 없이 실제 Room·Link·student 모듈의 타이머와 장애를 재현한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, savedRoom } from '../src/net/room.js';
import { reserve } from '../src/net/reserve.js';
import { Link } from '../src/net/mqtt.js';
import * as P from '../src/net/proto.js';
import { Track } from '../src/world/terrain.js';
import { RaceSim } from '../src/sim.js';

function classroom(t) {
  const epoch = 1700000000000;
  t.mock.timers.enable({ apis: ['Date','setTimeout','setInterval'], now:epoch });
  t.mock.method(performance, 'now', () => Date.now()-epoch);
  t.mock.method(Math, 'random', () => 0.45);
  t.mock.method(globalThis, 'fetch', async () => ({ ok:true, text:async () => '0' }));
  let serial = 100;
  t.mock.method(crypto, 'getRandomValues', a => { a[0] = ++serial; return a; });
  const sockets = new Set(), store = new Map(), elements = new Map();
  const options = { silent: null, drop: false, duplicate: false };
  class Socket {
    topics = new Set(); bufferedAmount = 0; readyState = 1;
    constructor(url) {
      this.url = url; sockets.add(this);
      setTimeout(() => this.onopen(), 1);
    }
    send(b) {
      if (b[0] === 16) return this.receive(Uint8Array.of(32,2,0,0));
      if (b[0] === 192) return this.receive(Uint8Array.of(208,0));
      if (![130,48].includes(b[0])) return;
      let i = 1; while (b[i++] & 128) {}
      if (b[0] === 130) i += 2;
      const len = b[i]*256+b[i+1];
      const topic = new TextDecoder().decode(b.subarray(i+2, i+2+len));
      if (b[0] === 130) return this.topics.add(topic);
      if (options.drop || this.url === options.silent) return;
      for (const s of sockets) if (s.url === this.url && s.topics.has(topic)) {
        s.receive(b); if (options.duplicate) s.receive(b);
      }
    }
    receive(b) { setTimeout(() => { if (this.readyState === 1) this.onmessage({ data:b.buffer }); }, 1); }
    close() { sockets.delete(this); this.readyState = 3; }
  }
  const noop = () => {};
  function el(id) {
    if (!elements.has(id)) elements.set(id, { classList:{ add:noop, remove:noop, toggle:noop }, style:{}, firstChild:{ style:{} }, focus:noop, value:'' });
    return elements.get(id);
  }
  Object.assign(globalThis, {
    WebSocket: Socket, window: {}, addEventListener:noop, document:{ body:el('body'), getElementById:el, addEventListener:noop },
    location:new URL('https://classroom.invalid/'), localStorage:{ getItem:k=>store.get(k), setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k) },
  });
  const sim = new RaceSim(new Track(), () => 0, [], 1);
  sim.online = true;
  let teacher = new Room(sim, { session:{ code:'1234', tag:17, name:'3반' } });
  const advance = ms => {
    for (let i = 0; i < ms; i += 50) { t.mock.timers.tick(50); sim.update(.05); teacher.update(); }
  };
  return { advance, teacher, sim, options, el, sockets };
}

test('팀 선택, 재입장, 공동 순위, 막판 누적 합계, 교사 복구와 재경기', t => {
  const {teacher:r, sim:s, advance} = classroom(t);
  assert.equal(r.teams,1);
  assert.equal(r.setTeams(9),false);
  assert.equal(r.setTeams(4),true);
  const enter = (id,team) => r.recv(P.hello(id,team,'학생'+id,17));
  enter(1,4); assert.equal(r.order.length,0);
  enter(1,2); enter(2,2); enter(1,0);
  s.startCountdown(); assert.equal(s.state,'intro');
  enter(3,0); enter(4,3);
  assert.deepEqual(s.players.map(p=>p.teamIdx),[2,2,0,3]);
  assert.equal(r.setTeams(1),false);
  s.duration = 10; s.startCountdown(); advance(6300);
  assert.equal(s.fever,false);
  const step = (id,n) => r.recv(P.steps(id,r.round,n,17));
  step(1,6); step(1,6); step(2,4); step(3,10); step(4,8); advance(900);
  const table = sim => sim.squads.map(q=>[q.teamIdx,q.localSteps,q.rank]);
  assert.deepEqual(table(s),[[0,10,1],[2,10,1],[3,8,3]]);
  assert.equal(s.squads[0].dist,s.squads[1].dist);
  assert.ok(s.squads[0].dist>0);
  advance(7100); assert.equal(s.state,'finish');
  step(2,7); advance(1600); step(2,9); advance(50);
  assert.deepEqual(table(s),[[2,13,1],[0,10,2],[3,8,3]]);
  r.save(); r.link.stop();
  const restored = new Room(new RaceSim(new Track(),()=>0), {session:{...savedRoom(),resume:true}});
  assert.deepEqual(table(restored.sim),table(s));
  restored.sim.reset(); restored.update();
  assert.ok(restored.sim.squads.every(q=>q.dist===0 && q.localSteps===0));
  assert.equal(restored.teams,4); restored.link.stop();
  const old = new Room(new RaceSim(new Track(),()=>0), {session:{...savedRoom(),teamMode:undefined,resume:true}});
  assert.equal(old.teams,1); assert.ok(old.sim.players.every(p=>p.teamIdx===0)); old.link.stop();
});

test('2~8팀·40명 모두 견인 대열에 한 번씩 배치', () => {
  const s = new RaceSim(new Track(),()=>0);
  s.teamMode = true;
  for(let n=2;n<=8;n++) {
    s.reset(); s.setRoster(Array.from({length:40},(_,i)=>({id:i+1,team:i%n,name:`p${i}`})),n);
    s.startCountdown(); for(let j=0;j<240;j++) s.update(.05);
    assert.equal(s.squads.length,n);
    assert.equal(new Set(s.squads.flatMap(q=>q.members)).size,40);
    assert.ok(s.players.every(p=>Number.isFinite(p.x+p.y+p.z+p.yaw)));
    assert.equal(s.squads.reduce((sum,q)=>sum+q.localSteps,0),s.players.reduce((sum,p)=>sum+Math.floor(p.localSteps),0));
  }
});

test('30명 입장, 충돌, 점수 유실·중복·위조, 학생 및 교사 복구', async t => {
  const { advance, teacher, sim, options, el, sockets } = classroom(t);
  const up = P.topicUp('1234'), down = P.topicDown('1234');
  const phones = Array.from({length:29}, (_,i) => new Link({ urls:[P.PUBLIC[i%2]], subs:[down] }));
  await import('../src/student.js?first');
  el('iRoom').value='1234'; el('iName').value='내번호'; el('bJoin').onclick();
  advance(500);
  phones.forEach((l,i) => l.publish(up,P.hello(i+1,0,'별명'+i,17)));
  advance(3500);
  assert.equal(teacher.order.length,30);
  assert.match(el('netT').textContent,/3반.*연결됨/);
  const first = window.__s, id = first.me.id;
  assert.equal(first.me.tag,17);
  teacher.recv(P.hello(800,0,'다른방',18));
  assert.equal(teacher.order.length,30);
  const pending = reserve('1234');
  advance(1500); await Promise.resolve(); advance(3000);
  const alternative = await pending;
  assert.notEqual(alternative.code,'1234'); alternative.link.stop();
  const r1 = reserve('6789'), r2 = reserve('6789');
  advance(2500); await Promise.resolve(); advance(2500);
  const [a,b] = await Promise.all([r1,r2]);
  assert.notEqual(a.code,b.code); a.link.stop(); b.link.stop();
  sim.startCountdown(); advance(6000);
  options.drop = true; first.hit(); first.hit(); advance(700);
  assert.equal(teacher.players.get(id).raw,0);
  options.drop = false; options.duplicate = true;
  phones.forEach((l,i)=>l.publish(up,P.steps(i+1, teacher.round, 4,17)));
  first.hit(); advance(1200);
  assert.equal(teacher.players.get(id).raw,3);
  assert.equal(sim.players.reduce((n,p)=>n+p.localSteps,0),119);
  for (const args of [[0,5,17],[1,65535,17],[1,6,18]]) teacher.recv(P.steps(id,...args));
  assert.equal(teacher.players.get(id).raw,3);
  // 새로고침: 직전 경로가 CONNACK만 보내는 경우. 벽시계와 performance.now의 원점이 다르다.
  options.silent = first.link.active.url; first.link.stop();
  await import('../src/student.js?reload');
  advance(1500); assert.equal(window.__s.link.active.url,options.silent);
  advance(8000);
  assert.notEqual(window.__s.link.active.url,options.silent);
  assert.match(el('netT').textContent,/연결됨/);
  assert.equal(window.__s.me.id,id); assert.equal(window.__s.me.raw,3);
  window.__s.hit(); advance(1200); assert.equal(teacher.players.get(id).raw,4);
  for (const s of sockets) s.bufferedAmount = 8500;
  assert.equal(teacher.link.publish(down,P.state(1,2,10,4,17,[])),false);
  assert.equal(teacher.link.publish(down,P.kick(999,0,17)),true);
  teacher.save(); teacher.link.stop();
  const restored = new Room(new RaceSim(new Track(),()=>0,[],4), {session:{...savedRoom(), resume:true}});
  assert.equal(restored.order.length,30); assert.equal(restored.sim.state,'race');
  assert.equal(restored.simP(id).localSteps,4); assert.equal(restored.studentUrl, teacher.studentUrl);
  for (const l of [...phones, window.__s.link,restored.link]) l.stop();
  assert.equal(sockets.size,0);
});

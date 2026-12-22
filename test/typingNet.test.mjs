import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/net/proto.js';
import { Room, savedRoom } from '../src/net/room.js';
import { RaceSim } from '../src/sim.js';
import { Track } from '../src/world/terrain.js';

import { Items, SLEIGH, COOKIE, BLIZZARD } from '../src/items.js';

const tag = 4097;
const hello = (id, team = 0) => P.hello(id,team,`눈꽃${id}`,tag);
const progress = (id, seq, raw, streak = 0, best = streak, round = 1) => P.typingProgress(id,round,seq,raw,streak,best,tag);

test('타자 진행은 수치만 전송, STATE는 공통 시드·40명 점수·연속 성공 왕복', () => {
  const b = progress(0xffffffff,4000,800,15,321,255);
  assert.equal(b.length,16);
  assert.deepEqual(P.decode(b), { t:6, tag, id:0xffffffff, round:255, seq:4000, raw:800, streak:15, best:321 });
  for (const bad of [b.slice(0,-1), Uint8Array.of(...b,0), progress(1,0,0), progress(1,1,3,2,1), progress(1,2,3,1,4)]) {
    assert.equal(P.decode(bad),null);
  }
  const list = Array.from({length:40}, (_,i) => ({ id:i+1, rank:1, team:i%8, raw:i, seq:i*2, streak:i%5, best:i }));
  for (const duration of [30,60,120,180]) {
    const typing = { grade:9, duration, seed:0xffffffff };
    const packet = P.state(3,2,12.3,8,tag,list,null,duration,typing);
    const m = P.decode(packet);
    assert.deepEqual(m.typing,typing); assert.equal(m.duration,duration); assert.equal(m.math,null);
    assert.deepEqual(m.list,list); assert.equal(packet.length,575);
    assert.equal(P.decode(packet.slice(0,-1)),null);
    for (const [i,value] of [[5,192+8],[329,0],[330,15],[335+2,1],[335+4,1]]) {
      const bad = packet.slice(); bad[i] = value;
      assert.equal(P.decode(bad),null);
    }
  }
  assert.equal(P.decode(P.state(0,0,60,1,tag,[])).typing,null);
});

// 실제 시뮬레이션과 교사 방, 외부 중계 대신 수신 패킷을 모으는 연결.
function classroom(t) {
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  let ms = 0;
  t.mock.method(performance, 'now', () => ms);
  t.mock.method(crypto,'getRandomValues', a => { a[0] = 42; return a; });
  const packets = [], writes = [], events = {};
  const storage = new Map([['sr_teacher','old']]);
  Object.assign(globalThis, {
    location:new URL('https://classroom.invalid/'), history:{ replaceState() {} },
    addEventListener:(type,cb) => { events[type] = cb; },
    localStorage:{
      getItem:k => storage.get(k),
      setItem(k,v) { writes.push(k); storage.set(k,v); },
      removeItem(k) { writes.push(k); storage.delete(k); },
    },
  });
  const link = {
    subscribe() {}, stop() { this.stopped = true; },
    publish(topic,b) {
      assert.equal(topic,P.topicDown('1234'));
      const m = P.decode(b); assert.ok(m); packets.push(m);
    },
  };
  const sim = new RaceSim(new Track(), () => 0, [], 1);
  sim.online = true;
  const room = new Room(sim,{ session:{ code:'1234', tag, link, chooseMode:true },
    items:new Items(sim) });
  const advance = dt => { ms += dt*1000; sim.update(dt); room.items.update(); room.update(); };
  const state = () => packets.findLast(m => m.t===10);
  return { room, sim, packets, state, advance, writes, events, storage };
}

test('급수·시간 검증, 입장 전 선택과 타자 대결은 기존 방 저장을 건드리지 않음', t => {
  const { room:r, sim, state, packets, writes, storage, events } = classroom(t);
  assert.equal(state().choosing,true);
  r.recv(hello(1)); assert.equal(r.players.size,0);
  for (const grade of [0,10,2.5,'7',null]) assert.equal(r.setTeams(1,null,30,{grade}),false);
  for (const time of [15,90,300,'60']) assert.equal(r.setTeams(1,null,time,{grade:7}),false);
  assert.ok(r.setTeams(1,null,30,{grade:7}));
  assert.equal(state().choosing,false); assert.deepEqual(state().typing,{grade:7,seed:0,duration:30});
  assert.equal(sim.typing,r.typing);
  r.setItems(true); assert.equal(r.items.on,true);
  r.recv(hello(1)); r.recv(hello(2)); r.recv(P.bye(2,tag));
  assert.deepEqual(r.order,[1]); assert.equal(r.setTeams(1),false);
  sim.startCountdown(); r.update(); r.recv(hello(3));
  r.save(); r.newRoom(); events.pagehide();
  assert.deepEqual(packets.filter(p=>p.t===11 && p.why===2).map(p=>p.id),[1,3]);
  assert.equal(r.players.size,0); assert.equal(sim.players.length,0);
  assert.equal(packets.at(-1).why,2); assert.equal(r.link.stopped,true);
  assert.deepEqual(writes,[]); assert.equal(storage.get('sr_teacher'),'old');
});

test('타자 경기: 수정·재전송·지연·다른 모드 입력 구분, 종료 즉시 동점 확정, 새 시드로 재대결', t => {
  const { room:r, sim, state, advance, writes, events } = classroom(t);
  r.setTeams(1,null,30,{grade:7}); r.recv(hello(1)); r.recv(hello(2));
  sim.startCountdown(); r.update();
  const seed = state().typing.seed;
  assert.ok(seed); assert.equal(state().st,1);
  r.recv(hello(3)); r.recv(progress(1,1,8));
  assert.equal(r.players.get(1).raw,0); assert.equal(r.players.size,2);
  advance(4); assert.equal(state().st,2); assert.equal(state().typing.seed,seed);
  assert.equal(r.setTeams(2,null,120,{grade:3}),false);
  r.recv(progress(1,1,5,2)); r.recv(progress(1,3,4,0,2));
  for (const bad of [progress(1,3,6,3), progress(1,2,7,3), progress(1,4,3,0,0), progress(1,4,5,2,2,2),
    progress(1,4,65535,3), P.typingProgress(1,1,4,6,3,3,tag+1), P.steps(1,1,6,tag), P.answer(1,1,0,1,tag), P.use(1,1,1,tag)]) r.recv(bad);
  const sp = r.simP(1);
  assert.deepEqual([sp.localSteps,sp.streak,sp.best],[4,0,2]);
  r.recv(progress(2,1,4,2)); advance(.2);
  assert.deepEqual(state().list.find(p=>p.id===1),{ id:1, team:0, rank:1, raw:4, score:4, seq:3, streak:0, best:2 });
  advance(29.8); assert.equal(state().st,3);
  r.recv(progress(1,4,6,3)); assert.equal(r.players.get(1).raw,4);
  assert.deepEqual(state().list.map(p=>p.rank),[1,1]);
  r.recv(hello(1)); r.recv(hello(2));
  sim.reset(); r.update();
  assert.equal(state().round,2); assert.equal(state().typing.seed,0);
  for (const p of state().list) assert.deepEqual([p.seq,p.raw,p.streak,p.best],[0,0,0,0]);
  sim.startCountdown(); r.update(); advance(4);
  assert.notEqual(state().typing.seed,seed);
  r.recv(progress(1,5,9)); assert.equal(r.players.get(1).raw,0);
  r.recv(progress(1,1,2,1,1,3)); assert.equal(r.players.get(1).raw,2);
  events.pagehide(); assert.equal(sim.players.length,0); assert.deepEqual(writes,[]);
});

test('불균등 팀전: 늦은 입장 대기, 연결 복구·이탈 후 합계 유지, 다음 판 명단 정리와 재편성', t => {
  const { room:r, sim, state, advance } = classroom(t);
  r.setTeams(2,null,30,{grade:7});
  r.recv(hello(1,1)); r.recv(hello(2)); r.recv(hello(3));
  assert.ok(r.setTeams(2,null,60,{grade:6}));
  assert.deepEqual(sim.players.map(p=>p.teamIdx),[1,0,0]);
  sim.startCountdown(); r.update(); advance(4);
  r.recv(progress(1,1,10)); r.recv(progress(2,1,15)); r.recv(progress(3,1,2));
  r.recv(P.bye(3,tag)); r.recv(hello(4,1)); r.remove(3);
  assert.deepEqual(r.order,[1,2,3]); assert.equal(r.present(3),false);
  r.recv(hello(3,1)); r.recv(progress(3,2,5));
  assert.equal(r.players.get(3).team,0); assert.equal(r.present(3),true);
  r.recv(P.bye(3,tag)); advance(60);
  assert.deepEqual(sim.squads.map(s=>s.localSteps),[20,10]);
  assert.deepEqual(state().list.map(p=>p.rank),[1,1,2]);
  r.recv(hello(4,1)); r.recv(hello(5)); r.recv(P.bye(5,tag)); assert.equal(r.players.size,3);
  r.recv(hello(2)); sim.reset(); r.update();
  assert.deepEqual(r.order,[2,4]); // 1번은 15초 이상 무응답, 3·5번은 퇴장, 4번은 대기 후 합류
  sim.startCountdown(); r.update();
  assert.deepEqual(state().list.map(p=>p.id),[2,4]); assert.equal(state().st,1);
  sim.reset(); r.update();
  assert.ok(r.setTeams(1,null,30,{grade:9}));
  assert.deepEqual(sim.players.map(p=>p.teamIdx),[0,0]);
  for (let i=5; i<=43; i++) r.recv(hello(i));
  assert.equal(r.players.size,40);
  assert.ok(r.setTeams(8,null,120,{grade:1}));
  assert.deepEqual(sim.squads.map(s=>s.members.length),Array(8).fill(5));
  assert.deepEqual(state().typing,{grade:1,seed:0,duration:120});
});

test('정원 40명: 새로고침으로 바뀐 참가자는 즉시 재대결할 때 빈 자리만 채운다', t => {
  const {room:r,sim}=classroom(t);
  r.setTeams(1,null,30,{grade:7});
  for (let i=1;i<=40;i++) r.recv(hello(i));
  sim.startCountdown(); r.update();
  r.recv(P.bye(1,tag)); r.recv(hello(41)); r.recv(hello(42));
  assert.equal(r.order.length,40); assert.ok(r.players.has(1));
  sim.reset(); r.update(); sim.startCountdown(); r.update();
  assert.equal(r.order.length,40); assert.ok(!r.players.has(1));
  assert.ok(r.players.has(41)); assert.ok(!r.players.has(42));
});

test('선택 후 흔들기 저장과 방 종료는 기존 동작 유지', t => {
  const { room:r, storage } = classroom(t);
  assert.ok(r.setTeams(1,null,30)); r.recv(hello(1));
  assert.equal(savedRoom().players[0].id,1);
  r.newRoom(); assert.equal(storage.has('sr_teacher'),false);
});

test('타자 팀 아이템: 중복 닉네임 거절, 사용·수정·재전송에도 실제 글자 수와 개인별 기여 구분', t => {
  const {room:r,sim,packets,state,advance,writes} = classroom(t);
  r.setTeams(2,null,60,{grade:7});
  r.recv(hello(1)); r.recv(P.hello(2,0,' 눈꽃1 ',tag));
  assert.equal(packets.at(-1).why,4);
  assert.deepEqual(r.order,[1]);
  r.recv(hello(2)); r.recv(hello(3,1));
  sim.startCountdown(); r.update(); advance(4); advance(10); advance(5);
  const use = (id,item) => {
    assert.ok(r.items.held(id));
    r.items.s(id).it = item;
    r.recv(P.use(id,r.round,item,tag,r.items.s(id).gift)); r.recv(P.use(id,r.round,item,tag,r.items.s(id).gift));
  };
  use(1,COOKIE); use(2,SLEIGH); use(3,BLIZZARD);
  r.recv(progress(1,1,4)); r.recv(progress(2,1,10)); r.recv(progress(3,1,12));
  advance(.2);
  assert.deepEqual(state().list.map(p=>[p.id,p.raw,p.score]),[[1,4,7],[2,10,10],[3,12,12]]);
  assert.deepEqual(sim.squads.map(g=>g.localSteps),[17,12]);
  advance(6);
  r.recv(progress(1,2,1)); advance(.2);
  assert.equal(r.simP(1).localSteps,5.5);
  r.recv(progress(1,3,5)); r.recv(progress(1,2,1)); advance(.2);
  assert.equal(r.simP(1).localSteps,8);
  assert.equal(sim.squads[0].localSteps,18);
  sim.reset(); r.update(); assert.deepEqual(writes,[]);
  assert.ok(sim.players.every(p=>!p.raw && !p.localSteps));
});

test('같은 종류의 다음 선물은 이전 사용 패킷이 늦게 도착해도 유지', t => {
  const {room:r,sim,advance,packets} = classroom(t);
  r.setTeams(1,null,60,{grade:7}); r.recv(hello(1));
  r.items.roll = () => COOKIE;
  sim.startCountdown(); r.update(); advance(4); advance(15);
  const held = () => packets.findLast(m=>m.t===12).list[0];
  assert.equal(held().gift,1);
  const first = P.use(1,r.round,COOKIE,tag,held().gift);
  r.recv(first); advance(15);
  assert.equal(held().gift,2);
  r.recv(first);
  assert.equal(r.items.held(1),COOKIE); assert.equal(r.simP(1).localSteps,5);
  r.recv(P.use(1,r.round,COOKIE,tag,held().gift));
  assert.equal(r.items.held(1),0); assert.equal(r.simP(1).localSteps,10);
});

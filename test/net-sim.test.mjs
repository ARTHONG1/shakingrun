// 외부 접속 없이 실제 Room·Link·student 모듈의 타이머와 장애를 재현한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, savedRoom } from '../src/net/room.js';
import { reserve } from '../src/net/reserve.js';
import { Link } from '../src/net/mqtt.js';
import * as P from '../src/net/proto.js';
import { standings, nearby } from '../src/chaseState.js';
import { Track } from '../src/world/terrain.js';
import { RaceSim, MATH_PACE } from '../src/sim.js';
import { TOPICS, question } from '../src/math.js';

import { SHAKE_TIMES, feverSeconds, durationLabel, clockText } from '../src/timing.js';
import { Items, SLEIGH, COOKIE, BLIZZARD, STAR, SHIELD, FX, dropTimes, LAND } from '../src/items.js';

function classroom(t, withItems = false) {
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
    if (!elements.has(id)) elements.set(id, { classList:{ add:noop, remove:noop, toggle:noop }, style:{}, firstChild:{ style:{} }, dataset:{}, children:[], focus:noop, value:'' });
    return elements.get(id);
  }
  el('mathChoices').children = [0,1,2,3].map(i => el('answer'+i));
  Object.assign(globalThis, {
    WebSocket: Socket, window: {}, addEventListener:noop, removeEventListener:noop, document:{ body:el('body'), getElementById:el, addEventListener:noop },
    location:new URL('https://classroom.invalid/'), localStorage:{ getItem:k=>store.get(k), setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k) },
  });
  const sim = new RaceSim(new Track(), () => 0, [], 1);
  sim.online = true;
  let teacher = new Room(sim, { items: withItems ? new Items(sim) : undefined, session:{ code:'1234', tag:17, name:'3반' } });
  const advance = ms => {
    for (let i = 0; i < ms; i += 50) { t.mock.timers.tick(50); sim.update(.05); teacher.items?.update(); teacher.update(); }
  };
  return { advance, teacher, sim, options, el, sockets };
}

test('흔들기 시간별 안내·피버·선물 착지·전송 형식', () => {
  assert.deepEqual(SHAKE_TIMES,[15,30,60,90,120,180]);
  assert.deepEqual(SHAKE_TIMES.map(durationLabel),['15초','30초','1분','1분 30초','2분','3분']);
  assert.deepEqual(SHAKE_TIMES.map(clockText),['0:15','0:30','1:00','1:30','2:00','3:00']);
  assert.deepEqual(SHAKE_TIMES.map(feverSeconds),[3,5,10,10,10,10]);
  assert.deepEqual(SHAKE_TIMES.map(d=>dropTimes(d).length),[1,1,3,5,7,11]);
  for (const d of SHAKE_TIMES) {
    assert.ok(dropTimes(d).at(-1)+LAND < d-feverSeconds(d));
    const data = P.state(1,2,4.2,1,17,[{id:1,team:0,rank:1,raw:9}],null,d);
    const m = P.decode(data);
    assert.equal(m.duration,d); assert.equal(m.tleft,4.2); assert.equal(m.list[0].raw,9);
    assert.equal(data.length,d===60 ? 17 : 18);
  }
  const invalid = P.state(1,2,3,1,17,[],null,15);
  invalid[9] = 14;
  assert.equal(P.decode(invalid),null);
});

for (const teams of [1,3]) test(`흔들기 ${teams===1?'개인':'팀'}전 6가지 시간: 입장 고정·복구·피버·재경기`, t => {
  const { teacher:r, sim:s } = classroom(t);
  for (const d of [0,-1,10,75,300,'90']) assert.equal(r.setTeams(teams,null,d),false);
  for (const d of SHAKE_TIMES) {
    assert.ok(r.setTeams(teams,null,d));
    assert.equal(s.timeLeft,d);
    r.recv(P.hello(1,0,'학생1',17)); r.recv(P.hello(2,teams-1,'학생2',17));
    assert.equal(r.setTeams(teams,null,30),false);
    s.startCountdown(); r.update(); s.update(4); r.update();
    const before = d-feverSeconds(d)-1;
    t.mock.timers.tick(before*1000); s.update(before); r.update();
    assert.equal(s.fever,false);
    t.mock.timers.tick(1500); s.update(1.5); r.update(); r.save();
    assert.equal(s.fever,teams===1);
    const restored = new Room(new RaceSim(new Track(),()=>0),{session:{...savedRoom(),resume:true}});
    assert.equal(restored.sim.duration,d); assert.equal(restored.sim.timeLeft,feverSeconds(d)-0.5);
    assert.equal(restored.sim.fever,teams===1); restored.link.stop();
    s.update(s.timeLeft); r.update(); assert.equal(s.state,'finish');
    s.reset(); r.update(); assert.equal(s.duration,d); assert.equal(s.timeLeft,d); assert.equal(s.fever,false);
    r.remove(1); r.remove(2);
  }
  r.link.stop();
});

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

test('팀 아이템: 개인별 보정·중복 차단·순위 방송·교사 복구·재입장', t => {
  const {teacher:r, sim:s, advance} = classroom(t,true);
  assert.ok(r.setTeams(3,null,15));
  for (const id of [1,2,3,4]) r.recv(P.hello(id,id%2,'학생'+id,17));
  s.startCountdown(); advance(12000);
  assert.ok(s.players.every(p => r.items.held(p.id)));
  assert.deepEqual(s.sorted.map(p => p.id),[2,4,1,3]); // 공동 1등도 팀끼리 묶인다.
  const use = (id,item) => { r.items.s(id).it = item; r.recv(P.use(id,r.round,item,17,r.items.s(id).gift)); };
  use(1,SLEIGH); use(3,COOKIE); use(2,SHIELD); use(4,BLIZZARD);
  r.recv(P.use(3,r.round,COOKIE,17)); // 같은 사용 패킷이 두 번 와도 +15 한 번
  for (const id of [1,2,3,4]) r.recv(P.steps(id,r.round,3,17));
  advance(200);
  assert.deepEqual(s.players.map(p => p.localSteps),[3,3,16.5,3]); // 썰매 ×2와 눈보라 ×0.5 중첩
  assert.deepEqual(s.squads.map(q => [q.teamIdx,q.localSteps]),[[1,19],[0,6]]);
  r.items.s(3).it = STAR;
  r.recv(P.use(3,r.round-1,STAR,17)); r.recv(P.use(3,r.round,STAR,18));
  r.recv(P.bye(3,17)); r.save(); r.link.stop();
  const saved = savedRoom();
  assert.deepEqual(saved.players.map(p => [p.raw,p.score]),[[3,3],[3,3],[3,16.5],[3,3]]);
  t.mock.timers.tick(500);
  const fresh = new RaceSim(new Track(),()=>0), items = new Items(fresh);
  fresh.online = true;
  const restored = new Room(fresh,{items,session:{...saved,resume:true}});
  items.update();
  restored.recv(P.hello(3,0,'복귀',17)); // 기존 팀과 점수 유지
  assert.equal(restored.simP(3).teamIdx,1);
  assert.deepEqual(fresh.squads.map(q => q.localSteps),[19,6]);
  const sent = [];
  restored.link.publish = (_,b) => sent.push(P.decode(b));
  restored.broadcast(); restored.sendItems();
  assert.deepEqual(sent[0].list.map(p => [p.id,p.rank,p.raw]),[[1,1,3],[3,1,16],[2,2,3],[4,2,3]]);
  assert.equal(sent.at(-1).on,true);
  assert.deepEqual(sent.at(-1).list.map(p => [p.item,p.flags]),[[0,FX.boost|FX.slow],[0,FX.shield],[STAR,FX.slow],[0,0]]);
  const step = (id,n) => restored.recv(P.steps(id,restored.round,n,17));
  step(3,3); step(3,4); step(3,4);
  assert.equal(restored.simP(3).localSteps,17);
  restored.recv(P.use(3,restored.round,STAR,17,restored.items.s(3).gift)); step(3,6);
  assert.equal(restored.simP(3).localSteps,20);
  fresh.update(5); items.update();
  assert.equal(fresh.fever,false); assert.equal(items.mult(1),1); assert.equal(items.mult(3),1);
  step(1,5); fresh.update(2); items.update();
  assert.equal(fresh.state,'finish'); assert.equal(fresh.squads[0].localSteps,25);
  assert.deepEqual(fresh.finalRanking.map(p => p.id),[1,3,2,4]);
  fresh.reset(); items.update(); restored.update();
  assert.ok(fresh.players.every(p => !p.localSteps && !items.held(p.id) && !items.flags(p.id)));
  restored.link.stop();
});

test('팀 아이템 설정: 개인전 및 수학·타자와 공유, 끈 상태 복구', t => {
  const {teacher:r} = classroom(t,true);
  assert.ok(r.setTeams(2)); r.setItems(false);
  assert.ok(r.setTeams(1)); assert.equal(r.items.on,false);
  r.setItems(true); assert.ok(r.setTeams(3)); assert.equal(r.items.on,true);
  r.items.s(1).it = STAR;
  assert.ok(r.setTeams(2,{grade:2,topics:[12],tables:[6],level:1,duration:60}));
  r.setItems(true); assert.equal(r.items.on,true);
  assert.ok(r.setTeams(2,null,30,{grade:1})); r.setItems(true); assert.equal(r.items.on,true);
  assert.ok(r.setTeams(2)); assert.equal(r.items.on,true); assert.equal(r.items.held(1),0);
  r.setItems(false); r.link.stop();
  const sim = new RaceSim(new Track(),()=>0);
  const restored = new Room(sim,{items:new Items(sim),session:{...savedRoom(),resume:true}});
  assert.equal(restored.teams,2); assert.equal(restored.items.on,false); restored.link.stop();
});

for (const teams of [1,2]) test(`수학 ${teams===1?'개인':'팀'}전: 등속 달리기, 가속, 늦은 입장, 종료`, t => {
  const {teacher:r,sim:s,advance} = classroom(t);
  assert.ok(r.setTeams(teams,{grade:2,topics:[12],tables:[6],level:1,duration:60}));
  r.recv(P.hello(1,0,'첫째',17)); r.recv(P.hello(2,teams-1,'둘째',17));
  s.startCountdown(); advance(3500);
  assert.ok(s.players.every(p=>p.dist===0 && p.pose==='ready'));
  advance(7000);
  assert.ok(s.players.every(p=>p.dist===s.stateTime*MATH_PACE && p.speed===MATH_PACE && p.localSteps===0 && p.pose==='run'));
  const q = r.players.get(1).quiz, packet = P.answer(1,r.round,q.seq,question(r.math,q.seed).correct,17);
  r.recv(packet); advance(200);
  assert.ok(r.simP(1).speed>MATH_PACE && r.simP(1).dist>r.simP(2).dist);
  advance(4500); r.recv(P.hello(3,teams-1,'셋째',17));
  assert.equal(r.simP(3).dist,r.simP(2).dist);
  assert.ok(Math.abs(r.simP(1).dist-r.simP(2).dist-20)<.01);
  assert.ok(Math.abs(r.simP(1).speed-MATH_PACE)<.01);
  advance(51000);
  assert.equal(s.state,'finish');
  assert.equal(r.simP(2).dist,60*MATH_PACE); assert.equal(r.simP(2).speed,0);
  r.link.stop();
});

for (const teams of [1,4]) test(`수학 ${teams===1?'개인':'팀'}전: 40명 동시 채점, 복습, 복구, 재경기`, t => {
  const {teacher:r, sim:s, advance} = classroom(t);
  const cfg = { grade:2, topics:[TOPICS.find(t=>t.grade===2 && t.tables).id], tables:[6,7,8,9], level:1, duration:180 };
  assert.equal(r.setTeams(teams,{...cfg,tables:[]}),false);
  assert.equal(r.setTeams(teams,{...cfg,tables:[9,6]}),false);
  assert.equal(r.setTeams(teams,{...cfg,topics:[255]}),false);
  assert.ok(r.setTeams(teams,cfg));
  assert.equal(s.duration,180);
  for (let id=1;id<=40;id++) r.recv(P.hello(id,(id-1)%teams,'선수'+id,17));
  s.startCountdown(); advance(4500);
  const pick = (p,wrong=false) => {
    const {seed,seq} = p.quiz;
    const q = question(cfg,seed);
    return P.answer(p.id,r.round,seq,(q.correct + Number(wrong))%4,17);
  };
  const first = r.players.get(1), missed = first.quiz.seed;
  for (const p of r.players.values()) {
    const packet = pick(p,p===first);
    r.recv(packet); r.recv(packet); r.recv(P.steps(p.id,r.round,5,17));
    r.recv(pick(p)); // 정답 직후/오답 확인 중 추가 제출 무시
    assert.equal(p.quiz.seq,1);
    assert.equal(p.raw,p===first?0:1);
  }
  let data;
  const publish = r.link.publish.bind(r.link);
  r.link.publish = (topic,b) => { if(b[0]===10) data=b; return publish(topic,b); };
  advance(250);
  assert.equal(data.length < 1024,true);
  const msg = P.decode(data);
  assert.deepEqual(msg.math,cfg); assert.equal(msg.list.length,40);
  const entry = msg.list.find(p=>p.id===1);
  assert.equal(entry.seq,1); assert.equal(entry.seed,first.quiz.seed);
  assert.ok(entry.wait > 1500 && entry.wait <= 2000);
  assert.equal(P.decode(data.subarray(0,-1)),null);
  assert.equal(P.decode(P.answer(1,r.round,1,4,17)),null);
  assert.equal(P.decode(P.state(1,2,55,1,17,[])).math,null);
  advance(1850);
  if (teams===1) {
    assert.equal(s.sorted[1].rank,1); assert.equal(s.sorted[39].rank,40);
    assert.ok(Math.abs(s.sorted[0].dist-s.stateTime*MATH_PACE-20)<0.1);
  } else {
    assert.deepEqual(s.squads.map(a=>a.localSteps),[10,10,10,9]);
    assert.ok(Math.abs(s.squads[0].dist-s.stateTime*MATH_PACE-200)<0.1);
  }
  for (let i=0;i<3;i++) { r.recv(pick(first)); advance(500); }
  assert.equal(first.quiz.seed,missed); assert.ok(first.quiz.review);
  assert.equal(first.quiz.streak,3); assert.equal(first.raw,3);
  assert.equal(first.quiz.stars,1); assert.equal(r.simP(1).steps,4);
  assert.equal(P.decode(data).list.find(p=>p.id===1).stars,1);
  assert.equal(teams===1 ? s.sorted[0].steps : s.squads[0].localSteps,teams===1 ? 4 : 13);
  r.save(); r.link.stop();
  const fresh = new RaceSim(new Track(),()=>0); fresh.online = true;
  const restored = new Room(fresh,{session:{...savedRoom(),resume:true}});
  assert.deepEqual(restored.math,cfg);
  assert.deepEqual(restored.players.get(1).quiz,first.quiz);
  assert.equal(restored.simP(1).streak,3);
  assert.equal(restored.simP(1).stars,1);
  assert.ok(Math.abs(restored.simP(1).dist - fresh.stateTime*MATH_PACE - (teams===1 ? 80 : 260)) < 1e-6);
  fresh.stateTime = 179; fresh.update(0.1); assert.equal(fresh.fever,false);
  const answer = pick(first);
  restored.recv(answer); assert.equal(restored.simP(1).localSteps,4);
  fresh.update(1); restored.update(); assert.equal(fresh.state,'finish');
  fresh.reset(); restored.update(); fresh.startCountdown(); restored.update(); fresh.update(4.1); restored.update();
  restored.recv(answer);
  assert.equal(restored.simP(1).stars,0); assert.equal(restored.simP(1).dist,0);
  assert.equal(restored.simP(1).localSteps,0); assert.equal(restored.players.get(1).quiz.seq,0);
  restored.link.stop();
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

test('수학 휴대폰: 첫 답안 유실 후 자동 재전송, 중복 차단, 오답 안내와 새 경기', async t => {
  const { advance, teacher, sim, options, el } = classroom(t);
  const cfg = { grade:5, topics:[36,37,38], tables:[2], level:2, duration:300 };
  assert.ok(teacher.setTeams(1,cfg));
  await import('../src/student.js?math');
  el('iRoom').value='1234'; el('iName').value='분수'; el('bJoin').onclick();
  advance(3500);
  const phone = window.__s, p = teacher.players.get(phone.me.id);
  sim.startCountdown(); advance(5500);
  const buttons = el('mathChoices').children;
  const check = () => {
    const q = question(cfg,p.quiz.seed);
    assert.equal(el('mathPrompt').textContent,q.prompt);
    assert.deepEqual(buttons.map(b=>b.textContent),q.choices);
    assert.ok(buttons.every(b=>!b.disabled));
    return q.correct;
  };
  const i = check();
  options.drop = true; buttons[i].onclick(); advance(350);
  assert.equal(p.raw,0); assert.ok(buttons.every(b=>b.disabled));
  options.drop = false; options.duplicate = true; advance(1600);
  assert.equal(p.raw,1); assert.equal(p.quiz.seq,1); assert.equal(phone.me.raw,1);
  const j = check(); buttons[(j+1)%4].onclick(); advance(1800);
  assert.equal(el('mathFeedback').textContent,'정답은 '+buttons[j].textContent);
  assert.ok(buttons.every(b=>b.disabled));
  advance(600); check(); assert.equal(p.raw,1); assert.equal(p.quiz.streak,0);
  for (let n=1; n<=6; n++) {
    buttons[check()].onclick(); advance(750);
    assert.equal(p.quiz.stars,Math.floor(n/3));
    assert.equal(el('mathStars').textContent,`★ ${Math.floor(n/3)}`);
    assert.equal(phone.me.raw,1+n);
  }
  buttons[(check()+1)%4].onclick(); advance(2300);
  assert.equal(p.quiz.streak,0); assert.equal(p.quiz.stars,2);
  assert.equal(sim.players[0].steps,9); assert.equal(el('mathPhone').dataset.star,'off');
  sim.reset(); advance(1500); assert.equal(phone.me.raw,0);
  assert.equal(el('mathStars').textContent,'★ 0');
  sim.startCountdown(); advance(5500); check(); assert.equal(p.quiz.seq,0);
  phone.link.stop(); teacher.link.stop();
});

test('방 바꾸기·초대 코드·QR 복귀: 정원 40명에서도 동일 선수, 미전송분만 반영, 새 판은 0점', async t => {
  const { teacher, sim, el, advance } = classroom(t);
  await import('../src/student.js?rejoin');
  el('iRoom').value = '1234'; el('iName').value = '눈꽃'; el('bJoin').onclick(); advance(3000);
  const phone = window.__s, id = phone.me.id;
  for (let i = 1; i < P.MAX_PLAYERS; i++) teacher.recv(P.hello(i,0,'친구'+i,17));
  sim.startCountdown(); advance(6000);
  phone.hit(); advance(1200); phone.hit(); el('bLeave').onclick(); advance(250);
  assert.equal(teacher.players.get(id).raw,1);
  assert.equal(phone.me,null); assert.equal(el('iRoom').value,''); assert.equal(el('iName').value,'');
  el('iRoom').value = '1234'; el('iRoom').oninput(); advance(2500);
  assert.equal(phone.me.id,id); assert.equal(phone.me.raw,2); assert.equal(teacher.players.get(id).raw,2);
  assert.equal(teacher.order.length,40); assert.ok(teacher.present(id));
  phone.link.stop(); location.search = '?join=1';
  await import('../src/student.js?cleanJoin');
  assert.equal(window.__s.me,null); assert.equal(el('iRoom').value,'');
  el('iRoom').value = '1234'; el('iRoom').oninput(); advance(2500);
  assert.equal(window.__s.me.id,id); assert.equal(window.__s.me.raw,2);
  el('bLeave').onclick(); sim.reset(); advance(500); sim.startCountdown(); advance(5500);
  location.search = '?r=1234&k=17'; await import('../src/student.js?qrResume'); advance(2500);
  assert.equal(window.__s.me.id,id); assert.equal(window.__s.me.raw,0); assert.equal(teacher.players.get(id).raw,0);
  teacher.remove(id); advance(1000);
  assert.equal(window.__s.me,null); assert.ok(!localStorage.getItem('sr_me'));
  teacher.link.stop();
});

test('같은 코드라도 다른 방 식별자·만료된 기록·명단에서 빠진 선수는 복귀하지 않음', async t => {
  const { teacher, advance, el } = classroom(t);
  teacher.recv(P.hello(88,0,'눈꽃',17));
  for (const patch of [{tag:18},{at:Date.now()-10800000},{id:99}]) {
    const saved = {room:'1234',tag:17,id:88,at:Date.now(),name:'눈꽃',raw:11,round:1,...patch};
    localStorage.setItem('sr_me',JSON.stringify(saved)); location.search = '?r=1234&k=17';
    await import('../src/student.js?invalid='+Object.keys(patch)[0]); advance(3000);
    assert.equal(window.__s.me,null); assert.equal(el('iName').value,''); assert.deepEqual(teacher.order,[88]);
    window.__s.link.stop();
  }
  teacher.link.stop();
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


test('노트북 수학: 전원 점수와 황금별로 순위를 정하고 근처 레인만 유지', () => {
  const list = Array.from({length:40}, (_,i) => ({id:i+1,team:i%8,raw:i,stars:0}));
  const mine = list[17]; mine.stars = 1;
  const solo = standings({list,teams:1}, mine);
  assert.deepEqual([solo.rank, solo.tied, solo.own.points, solo.gap],[22,true,18,21]);
  const first = nearby(solo,new Map(),false);
  assert.equal(first.length,9); assert.equal(first[0].key,mine.id);
  const lanes = new Map(first.map(r=>[r.key,{lane:r.lane}]));
  const low = nearby(solo,lanes,true);
  assert.equal(low.length,5);
  assert.deepEqual(low.map(r=>r.lane),[0,-1,1,-2,2]);
  for (const r of low) assert.equal(r.lane,lanes.get(r.key).lane);
  const team = standings({list,teams:8}, mine);
  assert.deepEqual([team.rank,team.own.points,team.rows[0].points,team.gap],[7,86,115,29]);
  assert.equal(nearby(team,new Map(),false).length,3);
  assert.equal(nearby(team,new Map(),true).length,2);
});

test('수학 아이템: 실제 정답과 황금별 고정, 감속 반점 누적과 쿠키, 복구', t => {
  const {teacher:r,sim,advance} = classroom(t,true);
  const cfg = {grade:2,topics:[12],tables:[6],level:1,duration:60};
  assert.ok(r.setTeams(2,cfg));
  for (const id of [1,2,3]) r.recv(P.hello(id,id===3?1:0,'눈'+id,17));
  sim.startCountdown(); advance(19500);
  const use = (id,item) => {
    assert.ok(r.items.held(id));
    r.items.s(id).it = item;
    r.recv(P.use(id,r.round,item,17,r.items.s(id).gift)); r.recv(P.use(id,r.round,item,17,r.items.s(id).gift));
  };
  use(1,COOKIE); use(2,SLEIGH); use(3,BLIZZARD);
  for (let i=0;i<3;i++) {
    for (const {id,quiz:q} of r.players.values()) r.recv(P.answer(id,r.round,q.seq,question(cfg,q.seed).correct,17));
    advance(500);
  }
  assert.deepEqual(sim.players.map(p=>[p.raw,p.stars,p.localSteps,p.steps]),[[3,1,2.5,3],[3,1,3,4],[3,1,3,4]]);
  let state;
  r.link.publish=(_,b)=>{ if(b[0]===10) state=P.decode(b); };
  r.broadcast(); r.save();
  assert.deepEqual(state.list.map(p=>[p.raw,p.score,!!p.half]),[[3,3,true],[3,4,false],[3,4,false]]);
  const fresh = new RaceSim(new Track(),()=>0);
  const restored = new Room(fresh,{items:new Items(fresh),session:{...savedRoom(),resume:true}});
  assert.equal(restored.items.on,true); assert.equal(restored.simP(1).raw,3);
  assert.deepEqual(fresh.squads.map(g=>g.localSteps),[7,4]);
  restored.link.stop(); r.link.stop();
});

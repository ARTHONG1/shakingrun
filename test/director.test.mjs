import assert from 'node:assert/strict';
import { Items, FLY, dropTimes } from '../src/items.js';
import { mulberry32 } from '../src/noise.js';
import { createRush } from '../src/world/rush.js';
import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { Track, makeHeightFn } from '../src/world/terrain.js';
import { RaceSim, demoRoster } from '../src/sim.js';
import { CameraDirector, SHOT_KEYS } from '../src/director.js';

const track = new Track(), height = makeHeightFn(track);
function setup(n) {
  const sim = new RaceSim(track, height, demoRoster(n,4));
  const camera = new PerspectiveCamera(50,16/9,0.3,6000);
  const director = new CameraDirector(camera,sim,height);
  return {sim, camera, director};
}
const point = new Vector3();
function inFrame(cam,p) {
  point.set(p.x,p.y+1.3,p.z).project(cam);
  return Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z)) <= 1;
}
function checkFeatured(d) {
  assert.ok(d.featured.length <= 4);
  for (const p of d.featured) {
    assert.ok(d.sim.players.includes(p));
    assert.ok(inFrame(d.cam, p));
    const head = point.set(p.x,p.y+1.85,p.z).project(d.cam).y;
    assert.ok(Math.abs(point.x) <= 0.54 && head <= 0.53);
    assert.ok(head - point.set(p.x,p.y+0.1,p.z).project(d.cam).y >= 0.2);
  }
}
for (const n of [0,1,40]) {
  const {sim,camera,director:d} = setup(n);
  sim.startCountdown();
  const seen = new Set();
  for (let i=0; i< (n ? 68*60 : 60); i++) {
    sim.update(1/60); d.update(1/60,i/60); seen.add(d.shot);
    const {x,y,z} = camera.position;
    assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
    assert.ok(y >= height(x,z)+0.99);
    if (sim.state === 'race') {
      if (sim.stateTime<4.5) assert.equal(d.shot,'chase');
      if (sim.timeLeft <= 3.6) assert.equal(d.shot,'front');
      else if (sim.fever && n === 1) assert.equal(d.shot,'fpv');
      checkFeatured(d);
      if (n===1 || d.shot === 'chase' || d.shot === 'front')
        assert.ok(inFrame(camera,sim.sorted[0]),`${n} runners, ${d.shot} at ${sim.stateTime}: ${point.toArray()}`);
    }
  }
  if(n) for(const key of ['crane','chase','side','front','fpv','winner']) assert.ok(seen.has(key),key);
  for (const key of SHOT_KEYS) {
    d.manual(key); d.update(1/60,70);
    assert.equal(d.shot,key); assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
  }
}
// 긴 견인 대열과 빈번한 선두 교체에서도 썰매가 화면 밖으로 밀려나지 않아야 한다.
for (let n = 2; n <= 8; n++) {
  const {sim,camera,director} = setup(0);
  camera.aspect = 4/3;
  sim.teamMode = true;
  sim.setRoster(demoRoster(40,n),n);
  sim.startCountdown();
  for (let i=1; i<=64*30; i++) {
    sim.update(1/30); director.update(1/30,i/30);
    checkFeatured(director);
    if (sim.state === 'race' && ['chase','front'].includes(director.shot)) assert.ok(inFrame(camera,sim.squads[0]),
      `${n} teams, ${director.shot} at ${sim.stateTime}: ${point.toArray()}`);
  }
}
console.log('Camera: 40 runners, 2–8 teams, lead sled framing OK');
// 수학은 기본 속도로 달리다가 같은 프레임에 정답이 몰릴 수 있다.
for (const count of [1,2,4,8]) {
  const {sim,camera,director} = setup(0);
  camera.aspect = 4/3;
  sim.online = true; sim.math = {}; sim.teamMode = count > 1;
  sim.setRoster(demoRoster(40,count),count); sim.startCountdown();
  for (let i=1; i<=64*30; i++) {
    if (sim.state === 'race' && i%60 === 0) {
      sim.players.forEach((p,j) => { if ((i/60+j*3)%7 < 4) p.localSteps++; });
    }
    sim.update(1/30); director.update(1/30,i/30);
    if (sim.state !== 'race') continue;
    const lead = count===1 ? sim.sorted[0] : sim.squads[0];
    checkFeatured(director);
    if (['chase','front'].includes(director.shot)) assert.ok(inFrame(camera,lead), `math ${count}, ${director.shot} at ${i}: ${point.toArray()}`);
  }
}
console.log('Camera: 40 math racers, simultaneous answers and overtakes OK');
const {sim,camera,director:d} = setup(8);
sim.state = 'race'; sim.stateTime=6;
d.cutTo('chase'); d.shotTime=4; d.update(1/60,6);
sim.sorted = [sim.players[7],sim.players[0],...sim.players.slice(1,7)];
d.update(1/60,6.1); assert.equal(d.shot,'duel');
for(const p of sim.sorted.slice(0,2)) assert.ok(inFrame(camera,p));
d.special('santa',1); d.focusOn(sim.sorted[0],2); d.update(0.01,6.2); assert.equal(d.shot,'santa');
d.manual('top'); d.special('santa',1); d.update(0.01,6.3); assert.equal(d.shot,'top');
d.auto=true; d.focusOn(sim.sorted[0],0.5); d.update(0.01,6.4); assert.equal(d.shot,'focus');
d.update(0.5,6.9); assert.notEqual(d.shot,'focus');
console.log('Camera: 0/1/40, manual shots, leader framing, pass, Santa, focus and finish OK');

// 독립적으로 30 Hz 화면에서 한 컷 안의 연속 1초를 센다. 멀리 보인 인원, 썰매는 제외.
function broadcast({ teams = 1, math = false, uneven = false, calm = false, tied = false, runaway = false, items = false, seed = 20261221 }) {
  const sim = new RaceSim(track,height,[],teams,seed);
  const camera = new PerspectiveCamera(50,teams > 1 ? 4/3 : 16/9,0.3,6000);
  const d = new CameraDirector(camera,sim,height);
  const roster = demoRoster(40,teams);
  if (uneven) roster.forEach((p,i) => { p.team = Math.max(0,i-32); });
  sim.duration = 180; sim.teamMode = teams > 1; sim.online = math || tied || runaway;
  if (math) sim.math = {};
  sim.setRoster(roster,teams); sim.reset(); sim.startCountdown(); d.reduced = calm;
  const first = new Map(), streak = new Map(), shots = new Set();
  d.onCut = key => { streak.clear(); shots.add(key); };
  let groupFrames = 0, emptyFrames = 0;
  const drops = items && new Items(sim, {auto:true});
  let flights = 0, deliveries = 0;
  if (drops) {
    drops.rnd = mulberry32(seed);
    drops.listen(ev => {
      if (ev.type === 'santa') {
        d.special('santa', FLY); flights++;
        assert.equal(d.shot,'santa');
      } else if (ev.type === 'release' || ev.type === 'gift') {
        d.followGift(ev.gifts,ev.type === 'gift');
        if (ev.type === 'gift') {
          assert.equal(d.shot,'gift');
          assert.ok(d.group.length && d.group.every(p => drops.held(p.id)));
          deliveries++;
        }
      }
    });
  }
  for (let i=1; i<=174*30; i++) {
    if (sim.state === 'race') {
      if (runaway) sim.players.forEach((p,j) => { p.localSteps += (j === 0 ? 8 : j%6 * 0.65)/30; });
      if (tied) sim.players.forEach(p => { p.localSteps += 0.1; });
      if (math && i%60 === 0) sim.players.forEach((p,j) => {
        if ((i/60+j*3)%7 < 4) { p.localSteps++; p.boost = 1; }
        if (j%4 === 0 && i%180 === 0) { p.stars++; p.starTime = 1.8; }
      });
      if (items && i%30 === 0) d.focusOn(sim.players[0],2.2);
    }
    sim.update(1/30); if (drops) drops.update(); d.update(1/30,i/30);
    if (sim.state !== 'race' || sim.stateTime < 4.5) continue;
    checkFeatured(d);
    if (calm) { assert.equal(d.roll,0); assert.equal(d.rush,0); assert.equal(d.flow.lengthSq(),0); }
    if (['santa','gift','watch','top'].includes(d.shot)) assert.equal(d.flow.lengthSq(),0);
    if (d.featured.length >= 2) groupFrames++;
    // 산타 단독 비행은 빈 선수 컷이 아니다. 횟수와 실제 수령자 연결은 별도 검증한다.
    if (!d.featured.length && d.shot !== 'santa') emptyFrames++;
    for (const p of sim.players) {
      if (!d.featured.includes(p)) { streak.delete(p); continue; }
      streak.set(p,(streak.get(p)||0)+1);
      if (streak.get(p) >= 30 && !first.has(p.id)) first.set(p.id,sim.stateTime);
    }
  }
  const mode = `${teams} ${math?'math':'shake'}${uneven?' uneven':''}${calm?' calm':''}${tied?' tied':''}${items?' items':''}${runaway?' runaway':''}`;
  console.log(`${mode}: ${first.size}/40 by ${Math.max(...first.values()).toFixed(1)}s, grouped ${(groupFrames/30).toFixed(1)}s, empty ${(emptyFrames/30).toFixed(1)}s, ${[...shots].join(' ')}`);
  assert.equal(first.size,40,mode);
  assert.equal(d.coverage.missing(sim.players),0);
  assert.ok(groupFrames > 30*15 && emptyFrames < 30*30, mode);
  if (calm) assert.ok(!shots.has('fpv') && !shots.has('snow'));
  if (math) assert.ok(shots.has('relay'));
  if (teams > 1) assert.ok(shots.has('sled'));
  if (items) {
    assert.equal(flights, dropTimes(sim.duration).length);
    assert.equal(deliveries, flights);
  }
  return first;
}
for (const opts of [{},{teams:2},{teams:8},{teams:8,uneven:true},{math:true},{teams:8,math:true},{tied:true,calm:true},{items:true},{runaway:true}]) broadcast(opts);

// 같은 ID를 가진 새 객체로 재경기. 15초 판에서 못 나온 친구가 다음 판 첫 주인공이다.
{
  const {sim,director:d} = setup(40);
  sim.duration = 15; sim.online = true;
  const union = new Set();
  let first;
  for (let round=0; round<6; round++) {
    sim.reset(); sim.setRoster([]); sim.setRoster(demoRoster(40,4)); sim.startCountdown();
    let anchor;
    for (let i=0; i<20*30; i++) {
      sim.update(1/30); d.update(1/30,i/30);
      if (sim.state === 'race' && sim.timeLeft > 3.6 && d.group.length) anchor ??= d.group[0].id;
    }
    if (!round) first = anchor;
    else assert.ok(!union.has(anchor));
    for (const [id,e] of d.coverage.people) if (e.seconds) union.add(id);
    if (!round) assert.ok(union.size >= 3 && union.size <= 11);
  }
  assert.ok(union.size >= 24);
  console.log(`Six 15s retries: ${union.size}/40 unique`);
  d.resetCoverage(); assert.equal(d.coverage.people.size,0);
  sim.reset(); sim.startCountdown();
  for (let i=0;i<10*30;i++) { sim.update(1/30); d.update(1/30,i/30); }
  assert.equal(d.group[0].id,first);
}

// 6초 지목은 수동 고정에서도 시작 가능하고 이벤트보다 우선한다. 재입장·재배정 시 ID 기록 유지.
{
  const {sim,director:d,camera} = setup(40);
  sim.startCountdown();
  const tick = n => { for (let i=0;i<n;i++) { sim.update(1/30); d.update(1/30,i/30); } };
  tick(14*30); d.manual('side'); tick(90); assert.equal(d.shot,'side'); assert.deepEqual(d.featured,[]);
  const p = sim.sorted.at(-1);
  d.watch(p); tick(100); d.special('santa',4); tick(75);
  assert.equal(d.shot,'watch'); assert.ok(inFrame(camera,p)); assert.ok(d.coverage.entry(p).seconds > 1);
  tick(10); assert.ok(d.auto); assert.notEqual(d.shot,'watch');
  const prior = d.coverage.entry(p).seconds;
  d.watch(p); sim.setRoster(demoRoster(40,4).filter(q => q.id !== p.id)); tick(1);
  assert.ok(!d.featured.includes(p));
  sim.teamMode = true; sim.setRoster(demoRoster(40,8),8); tick(1);
  const again = sim.players.find(q => q.id === p.id);
  assert.notEqual(again,p); assert.equal(d.coverage.entry(again).seconds,prior);
  d.watch(sim.squads[3]); tick(60);
  assert.equal(d.shot,'sled');
  assert.ok(d.featured.length && d.featured.every(q => d.group[0].teamIdx === q.teamIdx));
  d.manual('top'); tick(210); assert.equal(d.shot,'top'); assert.equal(d.auto,false);
  assert.equal(d.flow.lengthSq(),0);
}

// 같은 썰매 구도라도 순위표에서 교사가 지목한 6초 동안은 잔상 없이 보여 준다.
{
  const {sim,director:d} = setup(40);
  sim.teamMode = true; sim.setRoster(demoRoster(40,8),8); sim.reset(); sim.startCountdown();
  for (let i=0; i<15*30; i++) {
    sim.update(1/30);
    if (i === 7*30) d.watch(sim.squads[3]);
    d.update(1/30,i/30);
    if (d.hold) {
      assert.equal(d.shot,'sled'); assert.equal(d.flow.lengthSq(),0);
    }
    if (i === 8*30) assert.ok(d.hold && d.group[0].speed > 1);
    if (i === 14*30) assert.ok(!d.hold && d.shot === 'sled' && d.flow.lengthSq() > 0);
  }
}

// 짧은 경기에서도 출발·피니시 사이에 원경과 근경이 실제로 교차해야 한다.
for (const n of [6,40]) for (const team of [false,true]) {
  const {sim,camera,director:d} = setup(0);
  camera.aspect = 1020/990;
  sim.teamMode = team; sim.online = true; sim.duration = 30;
  sim.setRoster(demoRoster(n,3),3); sim.reset(); sim.startCountdown();
  const shots = new Set(), anchors = new Set();
  let grouped = 0, high = 0, low = Infinity;
  const rush = new Set(), lens = new Map();
  const speed = [7.2,5.4,4.8,6.6,4.3,5.2];
  for (let i=0; i<34*30; i++) {
    if (sim.state === 'race') sim.players.forEach((p,j) => p.localSteps += speed[j%6]/30);
    sim.update(1/30); d.update(1/30,i/30);
    if (sim.state !== 'race') continue;
    shots.add(d.shot); checkFeatured(d);
    if (d.flow.lengthSq() > 0.01) {
      rush.add(d.shot);
      const [min,max] = lens.get(d.shot) || [Infinity,0];
      lens.set(d.shot,[Math.min(min,camera.fov),Math.max(max,camera.fov)]);
      if (d.shot === 'rail') assert.equal(d.flow.x,0);
      if (d.shot === 'front') assert.ok(d.flow.x < 0);
    }
    if (!d.group.length) continue;
    const p = d.group[0], elevation = camera.position.y - p.y;
    if (d.shot === 'top') {
      assert.ok(inFrame(camera,p)); assert.deepEqual(d.featured,[]);
      high = Math.max(high,elevation);
    } else {
      anchors.add(p.id);
      if (d.shot === 'rail') low = Math.min(low,elevation);
      if (d.featured.length >= 2) grouped++;
    }
  }
  for (const key of ['chase','top','rail','crane','fpv','cable','front']) assert.ok(shots.has(key),key);
  for (const key of ['chase','rail','crane','fpv','front']) {
    assert.ok(rush.has(key),key);
    const [min,max] = lens.get(key);
    assert.ok(max-min > 3, `${key} lens ${min}-${max}`);
  }
  assert.ok(!rush.has('top'));
  assert.ok(high > 20 && low < 4 && grouped >= 30 && anchors.size >= 4);
  console.log(`30s ${n} ${team?'team':'solo'}: ${[...shots].join(' ')}, ${anchors.size} anchors`);
}
// 초단기전에서는 출발 화면보다 산타가 먼저다. 지급 대상이 바뀌면 실제 수령자로 전환한다.
{
  const {sim,camera,director:d} = setup(6);
  sim.duration = 15; sim.state = 'race'; sim.stateTime = 3;
  d.update(1/30,3); d.special('santa', FLY); d.update(1/30,3);
  assert.equal(d.shot,'santa');
  const [p,q] = sim.players;
  const position = new Vector3(p.x+4,p.y+10,p.z+12);
  d.fx = { falls:[{ id:p.id, position, progress:0.5 }] };
  sim.stateTime = 6.2;
  d.followGift([{id:p.id}]); d.update(1/30,6.2);
  assert.equal(d.shot,'gift'); assert.equal(d.group[0],p);
  assert.ok(point.copy(position).project(camera).setZ(0).length() < 0.01);
  d.fx.falls = []; sim.stateTime = 7.8;
  d.followGift([{id:q.id}],true); d.update(1/30,7.8);
  assert.equal(d.group[0],q); assert.ok(inFrame(camera,q));
  sim.stateTime = 9.7; d.update(1/30,9.7);
  assert.notEqual(d.shot,'gift'); assert.equal(d.hold,null);
}

// 40명이 한 화면에 들어와도 버퍼 이내. 재생·동작 줄이기와 최저 화질에서는 잔상이 남지 않는다.
{
  const scene = new Scene(), camera = new PerspectiveCamera();
  const effect = createRush(scene,track,camera), snow = scene.getObjectByName('strideSnow');
  const players = Array.from({length:40},(_,i)=>Object.freeze({
    x:i%6,y:0,z:i%5,yaw:0,phase:i,pose:'run',speed:7,
  }));
  for (const mesh of scene.children) assert.ok(mesh.count <= mesh.instanceMatrix.count);
  assert.ok(scene.getObjectByName('iceStandards').count > 300);
  assert.ok(scene.getObjectByName('guideLights').count > 1500);
  effect.update(players,0,true);
  assert.equal(snow.count,40*64);
  assert.ok(snow.instanceMatrix.array.every(Number.isFinite));
  effect.update(players,3,true); assert.equal(snow.count,40*24);
  effect.update(players,5,true); assert.equal(snow.count,0);
  effect.update(players,0,false); assert.equal(snow.count,0);
}

// 중계 망원: 고정석은 제자리에서 팬만 하고, 선도차는 함께 달린다. 둘 다 주자를 놓치지 않는다.
{
  const {sim,camera,director:d} = setup(40);
  sim.duration = 120; sim.startCountdown();
  const speed = [7.2,5.4,4.8,6.6,4.3,5.2], eye = new Vector3(), seen = {tower:0,tele:0,duel:0};
  let shot, frames = 0, stay = 0, ride = 0, narrow = Infinity, lost = 0, total = 0;
  for (let i=0; i<128*30; i++) {
    if (sim.state === 'race') sim.players.forEach((p,j) => p.localSteps += speed[j%6]/30);
    sim.update(1/30); d.update(1/30,i/30);
    if (sim.state !== 'race') continue;
    checkFeatured(d);
    if (d.shot !== shot) { shot = d.shot; frames = 0; if (shot in seen) seen[shot]++; }
    if ((shot === 'tower' || shot === 'tele') && !d.reframe && d.group.length) {
      total++; if (!inFrame(camera,d.group[0])) lost++;
      narrow = Math.min(narrow,camera.fov);
      assert.ok(camera.fov >= 10 && camera.fov <= 62, `${shot} lens ${camera.fov}`);
      assert.ok(camera.position.y >= height(camera.position.x,camera.position.z)+0.99);
      const moved = camera.position.distanceTo(eye)*30;
      if (++frames > 15 && moved < 300) { if (shot === 'tower') stay = Math.max(stay,moved); else ride = Math.max(ride,moved); }
    }
    eye.copy(camera.position);
  }
  console.log('broadcast lens:', seen, `tower ${stay.toFixed(2)} m/s, tele ${ride.toFixed(2)} m/s, fov ${narrow.toFixed(1)}, lost ${lost}/${total}`);
  assert.ok(seen.tower >= 2 && seen.tele >= 2);
  assert.ok(stay < 2.5, `tower moved ${stay}`); assert.ok(ride > 2);
  assert.ok(narrow < 30); assert.equal(lost,0);
}

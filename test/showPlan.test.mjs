import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAKE_TIMES } from '../src/timing.js';
import { dropTimes } from '../src/items.js';
import { destination, showPlan, Achievements } from '../src/showPlan.js';

test('한 경기 한 편 · 교대와 교사 지정',()=>{
  assert.deepEqual([1,2,3,4,5].map(i=>destination('auto',i)),['avalanche','express','whale','kingdom','avalanche']);
  assert.equal(destination('whale',2),'whale');
  assert.equal(destination('off',3),null);
  assert.equal(showPlan(60,false,null).feature,null);
  const short = showPlan(30,true,'whale');
  assert.ok(short.available(short.feature.end) >= 3);
});

test('출발·산타 비행부터 수령·결승은 보호한다',()=>{
  for (const sec of [...SHAKE_TIMES,36]) for (const items of [true,false]) {
    const {feature:f,available} = showPlan(sec,items,'express');
    assert.equal(available(sec-5),0);
    if (items) for (const t of dropTimes(sec)) {
      assert.equal(available(t),0);
      assert.equal(available(t+7.4),0);
      if (f) assert.ok(f.end<=t-.2 || f.start>=t+7.5);
    }
    if (items && sec===15) { assert.equal(f,null); continue; }
    assert.ok(f.start>=4.5 && f.end<=sec-5 && f.end-f.start>=4);
    assert.equal(available(f.start),0);
    assert.equal(available(f.end-.01),0);
    assert.ok(available(f.start-1)<=1.001);
  }
});

test('정답만 합산 · 별과 팀 순위 제외 · 같은 학생 중복 방지',()=>{
  const p = {id:1,raw:2,localSteps:6,rank:5,stars:8,streak:2};
  const sim = {math:true,teamMode:true,duration:30,players:[p],stateTime:1};
  const a = new Achievements(sim);
  a.update(sim);
  assert.equal(a.total,2);
  assert.ok(!a.achieved);
  sim.stateTime = 2; p.rank = 1; p.raw++; p.localSteps++;
  a.update(sim);
  assert.equal(a.reason(sim,p),'');
  assert.equal(a.achieved,true);
  p.streak = 3;
  assert.match(a.reason(sim,p),/3연속/);
  a.shown.add(p.id);
  assert.equal(a.reason(sim,p),'');
  assert.ok(!new Achievements(sim).achieved);
});

test('추월은 자기 기록이 늘어야 하고, 한꺼번에 들어온 걸음은 꾸준함이 아니다',()=>{
  const p = {id:0,localSteps:2.8,rank:8};
  const sim = {duration:60,players:[p],stateTime:1};
  const a = new Achievements(sim);
  a.update(sim);
  assert.equal(a.total,2);
  p.rank = 4;
  assert.equal(a.reason(sim,p),'');
  p.localSteps += 3;
  assert.match(a.reason(sim,p),/추월/);
  p.rank = 8; sim.stateTime = 12;
  a.update(sim);
  assert.equal(a.reason(sim,p),'');
  for (let i=0;i<4;i++) { p.localSteps++; sim.stateTime++; a.update(sim); }
  assert.match(a.reason(sim,p),/질주/);
});

import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { Track, makeHeightFn } from '../src/world/terrain.js';
import { RaceSim, demoRoster } from '../src/sim.js';
import { Highlights } from '../src/highlights.js';
import { createPhotoFinish, SHUTTER } from '../src/photoFinish.js';
import { ADVENTURES } from '../src/showPlan.js';

function setup(n,teams) {
  const track = new Track();
  const sim = new RaceSim(track,makeHeightFn(track),[],teams);
  sim.teamMode = teams>1;
  sim.setRoster(demoRoster(n,teams));
  sim.duration = 15;
  sim.startCountdown();
  sim.update(.05,4);
  return {sim, track, scene:new Scene(), camera:new PerspectiveCamera(52,1.6,.3,6000)};
}

test('네 모험과 각성·학급 축하: 양 끝 차선·최저 화질·편안한 시점에서도 유효한 카메라와 선수 원본 보존',async()=>{
  const ctx = setup(40,8);
  const {sim,scene} = ctx;
  const eye = new Vector3(), look = new Vector3();
  const snapshot = () => sim.players.map(p=>[p.id,p.rank,p.x,p.y,p.z,p.localSteps,p.speed]);
  const initial = snapshot();
  for (const name of [...ADVENTURES,'celebration']) {
    const module = await import(`../src/world/${name}.js`);
    const {root,update} = (module.createScene ?? module.createCelebration)(ctx);
    assert.equal(root.parent,scene);
    assert.equal(root.visible,false);
    root.visible = true;
    for (const x of [-7,0,7]) for (const [level,calm] of [[0,false],[5,false],[5,true]]) {
      for (let i=0;i<=20;i++) for (const kind of name==='celebration'?['hero','miracle']:[null]) {
        const args=[i/20,x,level,calm,eye,look];
        const fov = kind ? update(kind,...args) : update(...args);
        assert.ok(fov>10 && fov<125 && Number.isFinite(eye.length()+look.length()) && eye.distanceTo(look)>.1,name);
      }
    }
    assert.deepEqual(snapshot(),initial);
    root.visible = false;
  }
});

test('실제 마지막 동작만 감속하고 셔터를 유지한다. 기록이 없거나 멈춘 경우에도 결승 배치로 촬영한다',()=>{
  for (const [n,teams] of [[6,1],[40,8]]) {
    const ctx = setup(n,teams), {sim,scene}=ctx;
    const highlights = new Highlights(), frames=[];
    const photo = createPhotoFinish({...ctx,highlights,renderer:{domElement:{width:800,height:500}},renderRace:(_,f)=>{
      frames.push(f.time); assert.equal(f.players.length,n);assert.notEqual(f.players[0],sim.players[0]);
    }});
    assert.ok(!photo.start());
    while (sim.state==='race') { highlights.capture(sim); sim.update(.05); }
    const scores=sim.players.map(p=>p.localSteps);
    assert.ok(photo.start());
    for (const t of [0,.6,SHUTTER,SHUTTER+.3]) photo.render(.05,t);
    assert.equal(frames.length,3);
    assert.ok(frames[0]<frames[1] && frames[1]<frames[2] && frames[2]-frames[0]<.65);
    assert.deepEqual(sim.players.map(p=>p.localSteps),scores);
    photo.stop();assert.equal(scene.getObjectByName('photo-gold').visible,false);
    highlights.reset();
    for (const p of sim.players) p.speed = 0;
    assert.ok(photo.start(true));
    photo.render(.05,SHUTTER); photo.render(.05,SHUTTER + .3);
    assert.equal(frames.length,4);
    assert.equal(frames.at(-1),sim.duration);
    assert.deepEqual(sim.players.map(p=>p.localSteps),scores);
    photo.stop(); photo.dispose();
  }
});

test('다음 예고 장면까지 남은 시간을 알려 준다', () => {
  for (const duration of [30,60,90,120,180]) for (const items of [true,false]) {
    const plan = showPlan(duration,items,'whale');
    for (let t = 4.5; t < duration-5.2; t += .1) {
      const wait = plan.next(t);
      assert.ok(wait >= 0 && t+wait <= duration-5+1e-6,`${duration} ${t}`);
      // 비어 있는 시간에는 빈 구간의 길이와 같다.
      if (plan.available(t) > 0) assert.ok(Math.abs(wait-plan.available(t)) < 1e-6,`${duration} ${items} ${t}`);
    }
    if (plan.feature) assert.ok(Math.abs(plan.next(plan.feature.start-.5)-.5) < .26);
  }
});

import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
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
      else if (sim.fever) assert.equal(d.shot,'fpv');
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
    if (sim.state === 'race') assert.ok(inFrame(camera,sim.squads[0]),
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
    assert.ok(inFrame(camera,lead), `math ${count}, ${director.shot} at ${i}: ${point.toArray()}`);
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

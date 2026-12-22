import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';
import { createPrints } from '../src/world/prints.js';

const runner = id => ({ id, x:id, y:0, z:0, yaw:0, phase:0, pose:'run', speed:5 });
function setup(players = [runner(0)]) {
  const scene = new Scene(), camera = new PerspectiveCamera();
  const sim = { state:'race', stateTime:0, players, squads:[], teamMode:false, teamCount:0 };
  const prints = createPrints(scene, camera);
  let time = 0;
  const step = (level = 0, playback = null) => { time += .1; sim.stateTime += .1; prints.update(sim, time, level, playback); };
  return { sim, prints, step };
}
const stride = sim => { for (const p of sim.players) p.phase += Math.PI; };

test('달릴 때 한 걸음에 하나씩 찍고, 멈추면 찍지 않는다', () => {
  const { sim, prints, step } = setup();
  step(); assert.equal(prints.mesh.count, 0);
  for (let i = 0; i < 5; i++) { stride(sim); step(); }
  assert.equal(prints.mesh.count, 5);
  step(); step(); assert.equal(prints.mesh.count, 5);
  sim.players[0].speed = 0; stride(sim); step();
  assert.equal(prints.mesh.count, 5);
});

test('40명이 오래 달려도 자국 수는 버퍼 크기를 넘지 않는다', () => {
  const { sim, prints, step } = setup(Array.from({ length:40 }, (_, i) => runner(i)));
  for (let i = 0; i < 200; i++) { stride(sim); step(); }
  assert.equal(prints.mesh.count, prints.mesh.instanceMatrix.count);
});

test('다음 경기를 시작하면 지난 자국을 지운다', () => {
  const { sim, prints, step } = setup();
  step(); stride(sim); step(); assert.equal(prints.mesh.count, 1);
  sim.stateTime = -.1; step(); assert.equal(prints.mesh.count, 0);
});

test('가장 낮은 화질과 다시 보기에서는 숨긴다', () => {
  const { prints, step } = setup();
  step(); assert.equal(prints.mesh.visible, true);
  step(5); assert.equal(prints.mesh.visible, false);
  step(0, {}); assert.equal(prints.mesh.visible, false);
});

test('팀 썰매는 두 줄 자국을 남긴다', () => {
  const { sim, prints, step } = setup([]);
  const sled = { teamIdx:0, members:[1], x:0, y:0, z:0 };
  Object.assign(sim, { teamMode:true, teamCount:4, squads:[sled] });
  step(); sled.z = 2; step();
  assert.equal(prints.mesh.count, 2);
});

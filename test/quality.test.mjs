import test from 'node:test';
import assert from 'node:assert/strict';
import { Quality } from '../src/quality.js';
const feed = (q,hz,sec) => { for(let i=0;i<hz*sec;i++) q.sample(1/hz); };
test('30Hz: no improvement after a probe does not exhaust the ladder', () => {
  const q = new Quality(); feed(q,30,35);
  assert.equal(q.level,2); assert.ok(q.capped);
  feed(q,18,6); assert.equal(q.level,5);
  feed(q,60,8); assert.equal(q.level,5);
  feed(q,60,1); assert.equal(q.level,4);
});
test('stable preference sets a ceiling; hidden/resize discard incomplete samples', () => {
  const q = new Quality(true); feed(q,60,22); assert.equal(q.level,3);
  feed(q,20,1); q.sample(5,true); feed(q,20,1); assert.equal(q.level,3);
  q.reset(); feed(q,20,1); assert.equal(q.level,3);
  q.setStable(false); feed(q,60,9); assert.equal(q.level,0);
});
test('repeated long frames matter even with high average FPS', () => {
  const q = new Quality();
  for (let i=0;i<2;i++) { feed(q,100,.8); q.sample(.1); q.sample(.1); }
  assert.equal(q.stalls,2); assert.equal(q.level,2);
  for (let i=0;i<2;i++) { feed(q,100,.7); for(let j=0;j<6;j++) q.sample(.05); }
  assert.equal(q.p95,50); assert.equal(q.level,3);
});

import { RaceSim, demoRoster } from '../src/sim.js';
import { Track } from '../src/world/terrain.js';
test('race clock counts real time even when rendering drops frames', () => {
  const s = new RaceSim(new Track(), () => 0, demoRoster(1,1), 1);
  s.online = true; s.duration = 15; s.startCountdown();
  s.update(.05, 5); assert.equal(s.timeLeft, 14);
  s.update(.05, 16); assert.equal(s.state, 'finish'); assert.equal(s.stateTime, 2);
});

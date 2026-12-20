import assert from 'node:assert/strict';
import { ShakeCounter } from '../src/motion.js';
const z = z => ({ x: 0, y: 0, z });
const x = x => ({ x, y: 0, z: 9.8 });
function pulses(high, low, gap, expected) {
  const counter = new ShakeCounter();
  let n = 0;
  for (let i = 0; i < 20; i++) {
    n += counter.sample(high, gap*i);
    n += counter.sample(low, gap*(i + 0.5));
  }
  assert.equal(n, expected, JSON.stringify({high,low,gap}));
}
pulses(z(21), z(9.8), 230, 20);
pulses(z(32), z(12), 230, 20);
pulses(z(21), z(9.8), 150, 20);
pulses(z(21), z(9.8), 125, 20);
pulses(x(18), x(-18), 230, 20);
pulses(z(9.8), z(9.8), 250, 0);
pulses(z(30), z(29.8), 200, 1);
pulses(z(21), z(9.8), 70, 10);
const gentle = new ShakeCounter();
let total = 0;
for (let i = 0; i < 300; i++) total += gentle.sample(x(7*Math.sin(i*2*Math.PI/15)), i*1000/60);
assert.equal(total, 20);
// 잡음, 정지, 회전(중력 크기는 일정), 누락·중복 표본
const c = new ShakeCounter();
for (let i = 0; i < 500; i++) {
  assert.equal(c.sample({x:9.8*Math.sin(i/20),y:Math.sin(i),z:9.8*Math.cos(i/20)},i*16),false);
}
for (const a of [null, z(NaN), z(null), z(Infinity)]) assert.equal(c.sample(a,9000),false);
assert(c.sample(z(22), 9000));
assert(!c.sample(z(9.8), 9000));
assert(!c.sample(z(22), 9300));
c.reset(); assert(c.sample(z(22), 9301));
// 10초간 부드러운 왕복 파형. 한 주기에 한 번, 방향/기기 주기가 달라도 동일하게.
for (const hz of [20,30,50,60,100,120]) for (const rate of [2,4,5,6,7,8]) {
  if (rate > 6 && hz < 50) continue;
  for (const axis of ['x','y','z']) {
    c.reset(); let count = 0;
    for (let i = 0; i < hz*10; i++) {
      const a = z(9.8);
      a[axis] += 18*Math.sin(i/hz*rate*2*Math.PI);
      count += c.sample(a,i*1000/hz);
    }
    assert.equal(count, rate*10, `${axis} ${hz}Hz ${rate}/s`);
  }
}
// 사선 입력: 첫 표본이 왕복의 어느 구간에 걸리더라도 연속 동작을 놓치지 않는다.
for (const hz of [20,30,50,60,120]) for (const rate of [4,5,6,7,8]) {
  if (rate > 6 && hz < 50) continue;
  for (let phase = 0; phase < 10; phase++) {
    c.reset(); let count = 0;
    for (let i = 0; i < hz*10; i++) {
      const v = 18*Math.sin(2*Math.PI*(i/hz*rate + phase/10));
      count += c.sample({x:.6*v, y:0, z:9.8+.8*v}, i*1000/hz);
    }
    assert(Math.abs(count-rate*10) <= 1, `사선 ${hz}Hz ${rate}/s 위상 ${phase}: ${count}`);
  }
}
console.log('흔들기: 강한 연속·빠른 연속 20/20, 3축·주기·잡음·중복 검증 통과');

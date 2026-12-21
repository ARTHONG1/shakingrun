import test from 'node:test';
import assert from 'node:assert/strict';
import { Highlights } from '../src/highlights.js';
import { awardLayout } from '../src/awards.js';
import { RaceSim, demoRoster } from '../src/sim.js';
import { Track } from '../src/world/terrain.js';
import { STAR } from '../src/items.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < .001, `${a} != ${b}`);
const clips = (h, sim) => h.clips(awardLayout(sim).groups, sim);
function race(n = 1) {
  const players = demoRoster(n, 1).map((p, i) => ({ ...p, pose: 'run', speed: 5, localSteps: n - i }));
  return { state: 'race', players, squads: [], stateTime: 0 };
}
function record(h, s, from, to, action) {
  for (let i = from; i <= to; i++) {
    const t = s.stateTime = i / 10;
    s.players.forEach((p,j) => Object.assign(p, { dist: 5*t+j, x: 3*t+j, y: t, z: -t, phase: 7*t }));
    action?.(t, ...s.players);
    h.capture(s);
  }
}

test('실제 시간·좌표·보폭과 ±π 방향을 보간하고 점수와 효과는 미리 공개하지 않는다', () => {
  const h = new Highlights(), s = race();
  s.math = true;
  record(h, s, 0, 20, (t,p) => {
    p.yaw = t < 1 ? Math.PI - .1 : -Math.PI + .1;
    if (t === 1) Object.assign(p, { localSteps: 3, streak: 3, stars: 1, starTime: 1.8, boost: 1 });
  });
  const before = structuredClone(s);
  const [c] = clips(h,s);
  assert.equal(c.kind, '황금별 획득');
  near(c.duration, 2);
  const frame = c.sample(.95), p = frame.players[0];
  near(frame.time, .95); near(p.x, 2.85); near(p.y, .95); near(p.z, -.95); near(p.phase, 6.65);
  near(p.yaw, Math.PI); assert.equal(p.stars, 0); assert.equal(p.boost, 0);
  assert.equal(c.sample(1), frame);
  assert.equal(p.streak, 3); near(p.starTime, 1.8); assert.equal(p.pose, 'run');
  p.x = 1000;
  assert.deepEqual(s, before);
  near(c.sample(10).time, 2); near(c.sample(-1).time, 0);
});

test('지속한 추월만 채택하고 오래된 장면을 보관한다', () => {
  for (const mode of ['held', 'brief', 'late']) {
    const h = new Highlights(), s = race(2);
    record(h,s,0,250,(t,p) => {
      p.dist += Math.min(2, Math.max(0, (t-3)*2));
      if (mode === 'brief' && t >= 4) p.dist -= 2;
      if (mode === 'late' && t === 3.5) p.localSteps += 30;
    });
    const winner = clips(h,s).find(c => c?.focus === 0);
    assert.equal(winner.kind.includes('추월'), mode === 'held');
    if (mode === 'held') assert.ok(winner.sample(0).time < 3.5 && winner.sample(2).time >= 4.5);
  }
});

test('아이템 사용·연속 정답은 이전 표본과 대조하고 동점·0점은 대표를 만들지 않는다', () => {
  const h = new Highlights(), s = race(3);
  record(h,s,0,120,t => { if (t === 5) h.event({ type: 'use', id: 1, item: STAR }); });
  const result = clips(h,s);
  assert.deepEqual(result.map(c => c.focus), [1,0,2]);
  assert.equal(result[1].kind, '크리스마스 별');
  for (const c of result) for (const other of result) if (c !== other) assert.ok(Math.abs(c.sample(0).time - other.sample(0).time) >= 1.9);
  s.players[1].localSteps = 3;
  assert.equal(clips(h,s)[0], null);
  s.players.forEach(p => p.localSteps = 0);
  assert.deepEqual(clips(h,s), [null]);
  const math = race(); math.math = true;
  record(h,math,0,120,(t,p) => { if (t === 4) { p.localSteps++; p.streak = 2; } });
  assert.equal(clips(h,math)[0].kind, '연속 정답');
});

test('공백·위치 도약·명단 변경·시간 역행과 새 판은 이어 붙이지 않는다', () => {
  const h = new Highlights(), s = race();
  record(h,s,0,12); record(h,s,60,72);
  record(h,s,73,84,(_,p) => p.x += 100);
  assert.deepEqual(clips(h,s), [null]);
  record(h,s,85,120);
  assert.ok(clips(h,s)[0].sample(0).time >= 8.5);
  s.rosterVersion = 2;
  assert.deepEqual(clips(h,s), [null]);
  record(h,s,121,160); record(h,s,0,1);
  assert.deepEqual(clips(h,s), [null]);
  h.reset(); assert.equal(h.bytes, 0);
});

test('40명·8팀 실제 시뮬레이션: 순서·썰매·연결·메모리 한도와 종료 후 보존', () => {
  const track = new Track();
  for (const teams of [1,8]) {
    const h = new Highlights(), s = new RaceSim(track, () => 0, [], teams);
    s.teamMode = teams > 1; s.duration = 30;
    s.setRoster(demoRoster(40,teams)); s.resume('race',0);
    const frames = new Map();
    h.capture(s);
    const bytes = h.bytes;
    assert.ok(bytes > 0 && bytes < 8*1024*1024);
    for (let i = 0; i < 650; i++) {
      if (s.state === 'race') frames.set(Math.round(s.stateTime*20), [...s.players,...s.squads].map(p => [p.id,p.teamIdx,p.x,p.yaw,p.speed]));
      s.update(.05); h.capture(s);
    }
    assert.equal(h.bytes, bytes);
    const groups = awardLayout(s).groups, cuts = h.clips(groups,s);
    assert.equal(cuts.length, 3);
    cuts.forEach((c,i) => {
      const entry = groups[i].entries[0];
      assert.ok((entry.members ?? [entry]).includes(s.players[c.focus]));
      near(c.duration, 2);
      for (const t of [0,1,2,.5]) {
        const { players, squads, time } = c.sample(t);
        assert.equal(players.length,40); assert.equal(squads.length, s.squads.length);
        const original = frames.get(Math.round(time*20));
        [...players,...squads].forEach((p,j) => {
          const [id,team,x,yaw,speed] = original[j];
          assert.equal(p.id,id); assert.equal(p.teamIdx,team);
          near(p.x,x); near(p.yaw,yaw); near(p.speed,speed);
        });
        for (const q of squads) assert.deepEqual(q.members,players.filter(p => p.teamIdx === q.teamIdx));
        assert.notEqual(players[0],s.players[0]);
        if (teams > 1) assert.ok(squads.some(q => q.members.includes(players[c.focus])));
      }
    });
  }
});

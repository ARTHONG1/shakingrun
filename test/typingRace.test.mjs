import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';
import { RaceSim, demoRoster } from '../src/sim.js';
import { Track } from '../src/world/terrain.js';
import { createRush } from '../src/world/rush.js';
import { awardLayout, typingGap, typingScore } from '../src/awards.js';
import { honors } from '../src/honors.js';
import { Achievements } from '../src/showPlan.js';
import { Highlights } from '../src/highlights.js';

const track = new Track();
function race(n, teams = 1) {
  const sim = new RaceSim(track, () => 0, [], teams);
  sim.typing = { grade:7, seed:123, duration:30 };
  sim.duration = sim.timeLeft = sim.typing.duration;
  sim.teamMode = teams > 1;
  sim.setRoster(demoRoster(n, teams));
  sim.startCountdown(); sim.update(.05, 4);
  assert.equal(sim.state, 'race');
  return sim;
}

test('타자 개인전: 지운 글자 반영, 연속 성공·피버·거리와 무관한 공동 순위와 재대결 초기화', () => {
  const s = race(3), [a,b,c] = s.players;
  s.multOf = () => assert.fail('아이템 배수 호출');
  a.localSteps = b.localSteps = 8;
  b.streak = 5; c.localSteps = 9;
  s.update(.05, 26);
  // 수신이 밀린 8~9점은 속도 상한에 맞춰 여러 프레임에 걸쳐 따라잡는다.
  for (let i = 0; i < 25; i++) s.update(.05);
  assert.equal(s.fever, false);
  assert.equal(a.dist, b.dist);
  assert.ok(c.dist > a.dist);
  assert.equal(typingGap(s), '1점 차');
  c.localSteps = 7; b.streak = 0;
  s.update(.05);
  assert.deepEqual(s.sorted.map(p => p.rank), [1,1,3]);
  assert.equal(typingGap(s), '공동 1위');
  s.update(.05,4);
  assert.deepEqual(s.finalRanking.map(p => p.steps), [8,8,7]);
  assert.deepEqual(awardLayout(s).groups.map(g => g.members.length), [2]);
  assert.deepEqual(honors(s), [{title:'최장 연속 성공 · 5연속', names:[b.name]}]);
  s.reset();
  assert.equal(s.finalRanking, null);
  assert.ok(s.players.every(p => !p.steps && !p.localSteps && !p.gain && !p.streak && !p.best));
  assert.deepEqual(honors(s), []);
});

test('타자 팀전: 인원이 달라도 100점이 80점보다 앞선다. 이탈·추가 참가로 명단 불변', () => {
  const s = race(9,2), [a,b] = s.squads;
  a.members[0].localSteps = 100; b.members[0].localSteps = 80;
  a.members[0].best = b.members[0].best = 4;
  s.setRoster(demoRoster(8,2)); s.setRoster(demoRoster(10,2));
  s.update(.05);
  assert.equal(s.players.length,9);
  assert.deepEqual([a.localSteps,b.localSteps],[100,80]);
  assert.equal(typingGap(s),'20점 차');
  assert.ok(a.members.every(p => p.rank === 1));
  assert.ok(b.members.every(p => p.rank === 2));
  a.members[0].localSteps -= 22;
  s.update(.05);
  assert.equal(typingGap(s), '2점 차');
  assert.equal(a.rank,2);
  assert.equal(awardLayout(s).groups[0].members.length,4);
  a.members[0].localSteps += 2;
  s.update(.05,30);
  assert.deepEqual(awardLayout(s).groups.map(g => [g.rank,g.entries.length]), [[1,2]]);
  assert.equal(honors(s).length,1);
  assert.equal(honors(s)[0].names.length,2);
  s.reset();
  assert.ok(s.squads.every(q => !q.localSteps && !q.gain && !q.dist));
  s.setRoster(demoRoster(8,2)); assert.equal(s.players.length,8);
});

test('개인별 정수 부분을 합산하고 전원 동점도 판정한다', () => {
  const s = race(7,2);
  s.players[0].localSteps = s.players[2].localSteps = 1.5;
  s.players[1].localSteps = 1;
  s.update(.05,30);
  assert.deepEqual(s.squads.map(q => typingScore(q.localSteps)), ['2점','1점']);
  assert.equal(typingGap(s),'1점 차');
  assert.deepEqual(awardLayout(s).groups[0].entries,[s.squads[0]]);
  const all = race(40,8);
  all.update(.05,30);
  assert.deepEqual(awardLayout(all).groups.map(g => [g.rank,g.members.length]), [[1,40]]);
  assert.deepEqual(honors(all),[]);
});

test('금빛 궤적 3연속, 날개 5연속은 시각 보상뿐이며 해제·리플레이에 반영된다', () => {
  const s = race(1), p = s.players[0];
  const scene = new Scene(), camera = new PerspectiveCamera();
  const rush = createRush(scene,track,camera), stats = new Achievements(s);
  const h = new Highlights();
  const draw = (players,typing=true) => {
    camera.position.copy(players[0]); camera.position.y += 5;
    rush.update(players,0,false,typing);
    return scene.getObjectByName('typingRewards').count;
  };
  p.localSteps = 6;
  for (let i=0;i<=20;i++) {
    p.streak = i < 5 ? 2 : i < 10 ? 3 : 5;
    s.update(.05,.1); h.capture(s);
    assert.equal(draw(s.players),i < 5 ? 0 : i < 10 ? 12 : 22);
    assert.equal(!!stats.reason(s,p),i >= 10);
    assert.equal(p.steps,6);
  }
  p.streak = 0;
  assert.equal(draw(s.players),0);
  const [clip] = h.clips(awardLayout(s).groups,s);
  assert.equal(clip.kind,'날개 각성');
  assert.equal(draw(clip.sample(1.5).players),22);
  assert.equal(draw(clip.sample(1.5).players,false),0);
  h.reset(); assert.equal(h.bytes,0);
});

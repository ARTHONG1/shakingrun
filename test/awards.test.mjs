import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awardLayout } from '../src/awards.js';

const players = scores => scores.map((localSteps, i) => Object.freeze({ name: `선수${i}`, localSteps }));

test('동점은 같은 단상에 서며 선수 인스턴스 순서를 보존한다', () => {
  const roster = players([7, 9.1, 1, 9.8]);
  const { cast, groups } = awardLayout({ players: roster });
  assert.deepEqual(groups.map(g => g.rank), [1, 3]);
  assert.deepEqual(cast.map(p => p.rank), [3, 1, 4, 1]);
  assert.deepEqual(cast.map(p => p.name), roster.map(p => p.name));
  assert.equal(groups[0].members.length, 2);
});

test('수학은 황금별을 합산하고 1~2명일 때 빈 단상을 만들지 않는다', () => {
  const roster = [{ localSteps: 3, stars: 2 }, { localSteps: 4, stars: 1 }];
  for (const n of [1, 2]) {
    const { groups } = awardLayout({ math: true, players: roster.slice(0, n) });
    assert.deepEqual(groups.map(g => g.rank), [1]);
  }
});

test('40명 공동 수상과 전원 0점은 대표 없이 전원 배치한다', () => {
  for (const score of [0, 10]) {
    const plan = awardLayout({ players: players(Array(40).fill(score)) });
    assert.equal(plan.photo, !score);
    assert.equal(plan.groups[0].rank, score ? 1 : 0);
    assert.equal(new Set(plan.groups[0].members.map(p => `${p.x},${p.z}`)).size, 40);
  }
});

test('불균형 팀 공동 순위에서 팀 합계를 사용하고 응원석까지 중복 없이 배치한다', () => {
  const roster = players(Array(40).fill(1));
  const squads = [12, 12, 4, 1, 1, 1, 1, 1].map((localSteps, i) => ({ localSteps, members: i ? [roster[i - 1]] : roster.slice(7) }));
  const plan = awardLayout({ players: roster, teamMode: true, squads });
  assert.deepEqual(plan.groups.map(g => [g.rank, g.members.length]), [[1, 34], [3, 1]]);
  assert.equal(plan.terraces[0].members.length, 5);
  assert.equal(new Set(plan.cast.map(p => `${p.x},${p.z}`)).size, 40);
});

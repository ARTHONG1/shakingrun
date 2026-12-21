import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../src/sequence.js';
const groups = [2,1,3].map(rank=>({ rank,entries:[{}] }));
const tape = { clips:gs=>gs.map(()=>({duration:2})) };
test('발표는 3→2→1, 단체 구도는 그대로, 18초 안에 결과',()=>{
  const cuts = compose({groups},tape,{duration:60},false);
  assert.deepEqual(cuts.map(c=>c.group?.rank),[3,3,2,2,1,1,undefined]);
  assert.deepEqual(groups.map(g=>g.rank),[2,1,3]);
  assert.equal(cuts[0].start,2.2);
  assert.ok(Math.abs(cuts.at(-1).end-18)<1e-6);
  assert.ok(compose({groups},tape,{duration:30},false).at(-1).end<=9);
});
test('공동 수상 대표를 뽑지 않고, 기록 없는 경우나 편안한 시점은 재생 생략',()=>{
  const tied = {groups:[{ rank:1,entries:[{},{}] },groups[2]]};
  assert.deepEqual(compose(tied,tape,{duration:60},false).map(c=>c.phase),['replay','hero','hero','finale']);
  assert.deepEqual(compose(tied,null,{},true).map(c=>c.phase),['hero','hero']);
  assert.deepEqual(compose({groups:[{rank:0}]},null,{},false),[]);
  assert.deepEqual(compose(tied,{clips:()=>[]},{},false).map(c=>c.phase),['hero','hero','finale']);
});

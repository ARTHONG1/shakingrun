import test from 'node:test';
import assert from 'node:assert/strict';
import { honors } from '../src/honors.js';
import { grade, startQuiz } from '../src/net/quiz.js';
import { question } from '../src/math.js';
const math = {grade:1,topics:[1],level:1,tables:[2],duration:60};
test('다시 도전상과 최장 연속 정답은 실제 채점 결과를 쓰고 오답 뒤에도 유지', () => {
  const q = startQuiz(1);
  const answer = (ok) => grade(math,q,(question(math,q.seed).correct+(ok?0:1))%4,Date.now());
  answer(false); answer(true); answer(true); answer(true);
  assert.equal(q.review,true); answer(true); answer(false);
  assert.equal(q.retries,1); assert.equal(q.best,4); assert.equal(q.streak,0);
  const players = [{name:'별',id:1},{name:'달',id:2}];
  const room = {players:new Map([[1,{quiz:q}],[2,{quiz:{best:4,retries:0}}]])};
  assert.deepEqual(honors({math,players},room), [{title:'다시 도전상',names:['별']},{title:'집중력상 · 4연속',names:['별','달']}]);
  room.players.delete(2); assert.deepEqual(honors({math,players},room),[]);
});
test('한마음상은 전원 참여, 경기당 두 종류, 미득점과 단독 흔들기 제외', () => {
  const players = [{name:'별',id:1,localSteps:4},{name:'달',id:2,localSteps:0}];
  const sim = {teamMode:true,players,squads:[{name:'눈',members:players}]};
  assert.deepEqual(honors(sim),[]); players[1].localSteps = 1;
  assert.deepEqual(honors(sim),[{title:'한마음상',names:['눈']}]);
  const room = {players:new Map(players.map(p=>[p.id,{quiz:{best:4,retries:1}}]))};
  assert.equal(honors({...sim,math},room).length,2);
  assert.deepEqual(honors({...sim,teamMode:false}),[]);
});

import { RaceSim, demoRoster } from '../src/sim.js';
import { Track } from '../src/world/terrain.js';
test('개인 흔들기 동점과 마지막 수신 점수 반영', () => {
  const s = new RaceSim(new Track(),()=>0,demoRoster(3,1),1);
  s.online = true;
  [1,5,5].forEach((n,i)=>s.players[i].localSteps=n);
  s.resume('race',s.duration-.01); s.update(.02);
  assert.deepEqual(s.finalRanking.map(p=>p.rank),[1,1,3]);
  s.players[0].localSteps=6; s.update(.02);
  assert.deepEqual(s.finalRanking.map(p=>p.rank),[1,2,2]);
});

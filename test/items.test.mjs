// 아이템전 검증: 메시지 형식 + 산타 시간표 + 선물 분배 + 아이템 효과·방어·재사용 대기 (three.js 없이)
import * as P from '../src/net/proto.js';
import { Items, dropTimes, SLEIGH, COOKIE, SNOWBALL, BLIZZARD, SHIELD, STAR, RES, FX, RELEASE, LAND } from '../src/items.js';

const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } else console.log('ok ', m); };

// 1) 메시지 형식
const u = P.decode(P.use(4000000000, 9, STAR));
assert(u.t === 4 && u.id === 4000000000 && u.round === 9 && u.item === STAR, 'use 왕복');
const list = Array.from({ length: 40 }, (_, i) => ({ id: 1e6 + i, item: i % 7, flags: i % 16 }));
const it = P.decode(P.items(3, true, list));
assert(it.t === 12 && it.on && it.round === 3 && it.list.length === 40 && it.list[39].item === 39 % 7 && it.list[39].flags === 39 % 16, `items 왕복(40명 ${P.items(3, true, list).length}B)`);
assert(P.decode(P.items(0, false, [])).list.length === 0, 'items 빈 목록');
const ev = P.decode(P.event(5, P.EV.hit, SNOWBALL, [11, 22, 33]));
assert(ev.t === 13 && ev.kind === P.EV.hit && ev.item === SNOWBALL && ev.ids.join() === '11,22,33', 'event 왕복');
assert(P.decode(new Uint8Array([12, 0, 1, 2, 0, 0])) === null && P.decode(new Uint8Array([4, 1, 2, 3, 4, 5])) === null, '깨진 아이템 메시지 거부');

// 2) 산타 시간표
assert(dropTimes(60).join() === '10,25,40', 'dropTimes(60) = 10·25·40');
assert(dropTimes(30).join() === '10', 'dropTimes(30) = 10');
assert(dropTimes(90).join() === '10,25,40,55,70', 'dropTimes(90)');

// 가짜 경기
function fakeSim(n) {
  const players = Array.from({ length: n }, (_, i) => ({ id: i + 1, localSteps: 100 - i, rank: i + 1 }));
  return { state: 'intro', stateTime: 0, duration: 60, players, sorted: players };
}
function run(sim, items, to) { while (sim.stateTime < to) { sim.stateTime = Math.round((sim.stateTime + 0.05) * 100) / 100; items.update(); } }

// 3) 선물 분배: 산타 → 놓기 → 착지 때 절반 정도가 받는다
{
  const sim = fakeSim(20), items = new Items(sim), evs = [];
  items.listen((e) => evs.push(e));
  items.update(); sim.state = 'race'; sim.stateTime = 0; items.update();
  run(sim, items, 10.01);
  assert(evs.some((e) => e.type === 'santa'), '10초에 산타 등장');
  run(sim, items, 10 + RELEASE + 0.01);
  const rel = evs.find((e) => e.type === 'release');
  assert(rel && rel.gifts.length === 10, `선물 놓기: 20명 중 ${rel?.gifts.length}명`);
  assert(sim.players.every((p) => !items.held(p.id)), '착지 전에는 아무도 안 가짐');
  run(sim, items, 10 + LAND + 0.01);
  const got = sim.players.filter((p) => items.held(p.id));
  assert(got.length === 10, `착지 때 10명이 받음(${got.length})`);
  run(sim, items, 25 + LAND + 0.1);
  const got2 = sim.players.filter((p) => items.held(p.id)).length;
  assert(got2 === 20, `두 번째 산타는 빈손인 친구에게만(${got2}명 보유)`);
  run(sim, items, 59);
  assert(evs.filter((e) => e.type === 'santa').length === 3, '60초 경기에 산타 3번');
  sim.state = 'finish'; items.update();
  assert(sim.players.every((p) => !items.held(p.id)), '경기 끝나면 아이템 정리');
}

// 4) 순위 보정: 꼴찌일수록 별·썰매, 1등은 눈덩이 없음
{
  const items = new Items(fakeSim(20)), cnt = (rank) => { const c = new Array(7).fill(0); for (let i = 0; i < 4000; i++) c[items.roll(rank, 20)]++; return c; };
  const first = cnt(1), last = cnt(20);
  assert(first[SNOWBALL] === 0 && first[STAR] === 0, `1등: 눈덩이·별 없음 (${first.join(',')})`);
  assert(last[STAR] > 600 && last[SLEIGH] > first[SLEIGH] && last[SHIELD] < first[SHIELD], `꼴찌: 별·썰매 많고 방패 적음 (${last.join(',')})`);
}

// 5) 효과
{
  const sim = fakeSim(6), items = new Items(sim);
  items.update(); sim.state = 'race'; sim.stateTime = 1; items.update();
  const give = (id, item) => (items.s(id).it = item);
  give(3, SLEIGH); assert(items.use(3, SLEIGH) && items.mult(3) === 2 && items.flags(3) & FX.boost, '썰매: ×2');
  sim.stateTime = 6.5; assert(items.mult(3) === 1, '썰매 5초 뒤 끝');
  give(4, COOKIE); const before = sim.players[3].localSteps; items.use(4, COOKIE);
  assert(sim.players[3].localSteps === before + 15, '쿠키: +15');
  give(5, STAR); items.use(5, STAR);
  give(4, SNOWBALL);
  assert(!items.use(4, SHIELD) && items.held(4) === SNOWBALL, '폰이 믿는 아이템이 다르면 무시');
  let e; items.listen((x) => (e = x));
  items.use(4, SNOWBALL);
  assert(e.hits[0].id === 3 && e.hits[0].res === RES.hit && items.mult(3) === 0.5, '눈덩이: 바로 앞 친구 느려짐');
  give(1, SHIELD); items.use(1, SHIELD);
  give(6, BLIZZARD); items.use(6, BLIZZARD);
  const res = Object.fromEntries(e.hits.map((h) => [h.id, h.res]));
  assert(res[1] === RES.shield && res[2] === RES.hit && res[3] === RES.hit && !(items.flags(1) & FX.shield), `눈보라: 1등 방패로 막음·2·3등 느려짐 ${JSON.stringify(res)}`);
  give(6, SNOWBALL); assert(!items.use(6, SNOWBALL) && items.held(6) === SNOWBALL, '공격 재사용 대기 5초');
  sim.stateTime += 5.1; give(5, STAR); items.use(5, STAR); assert(items.use(6, SNOWBALL) && e.hits[0].id === 5 && e.hits[0].res === RES.star, '별: 무적이라 튕김');
  give(1, SNOWBALL); items.use(1, SNOWBALL); assert(e.hits[0].id === 2, '1등의 눈덩이는 2등에게');
  sim.stateTime += 10; assert(items.mult(2) === 1 && items.mult(5) === 1, '효과 시간 끝나면 원래대로');
  items.setOn(false); give(2, STAR); assert(items.held(2) === 0 && !items.use(2, STAR), '아이템전 끄면 사용 불가');
  // 새로고침 복구
  const s2 = fakeSim(6), it2 = new Items(s2);
  items.setOn(true); give(2, STAR); items.s(3).shield = true; it2.load(items.dump());
  assert(it2.held(2) === STAR && it2.flags(3) & FX.shield, 'dump/load 복구');
}

// 6) 팀전: 이미 가진 아이템은 보존하고 착지 때 빈손인 팀원 모두에게 준다.
{
  const sim = fakeSim(6), items = new Items(sim), events = [];
  Object.assign(sim, { teamMode: true, squads: [{}, {}], state: 'race' });
  sim.players.forEach((p,i) => { p.teamIdx = Math.floor(i / 3); p.rank = p.teamIdx + 1; });
  items.listen(e => events.push(e));
  items.s(1).it = COOKIE; items.s(2).it = SHIELD;
  items.roll = (rank,n) => n === 2 ? (rank === 1 ? SLEIGH : STAR) : 0;
  run(sim, items, 10 + RELEASE + 0.01);
  assert(events.at(-1).gifts.length === 4, '팀전: 보유자 둘을 빼고 전원에게 선물 놓기');
  items.use(1, COOKIE);
  sim.players.push({ id: 7, teamIdx: 1, rank: 2, localSteps: 0 });
  run(sim, items, 10 + LAND + 0.01);
  assert(sim.players.map(p => items.held(p.id)).join() === [SLEIGH, SHIELD, SLEIGH, STAR, STAR, STAR, STAR].join(), '팀 순위별 지급: 착지 전 사용·늦은 입장도 포함, 기존 방패 유지');
  assert(new Set(events.at(-1).gifts.map(g => g.id)).size === 6, '팀전: 중복 지급 없음');
  const attack = (id, item) => {
    items.s(id).it = item; items.use(id, item);
    return events.at(-1).hits.map(h => h.id).join();
  };
  items.use(2, SHIELD);
  assert(attack(3,SNOWBALL) === '4' && (items.flags(2) & FX.shield), '선두 팀 눈덩이: 앞 팀원과 방패 건너뛰기');
  assert(attack(7,SNOWBALL) === '3', '후위 팀 눈덩이: 가까운 상대 한 명만 공격');
  assert(attack(1,BLIZZARD) === '4,5,6' && (items.flags(2) & FX.shield), '눈보라: 선두 팀이 써도 같은 팀은 제외하고 상대 세 명만 공격');
}

console.log('모든 아이템 검사 통과');

import { dropTimes } from './items.js';

export const ADVENTURES = ['avalanche','express','whale','kingdom'];
export function destination(choice, round) {
  if (choice === 'off') return null;
  return ADVENTURES.includes(choice) ? choice : ADVENTURES[(Math.max(1,round)-1)%4];
}

// 경기 시계 기준으로만 편성한다. 비행·착지·수령 자막부터 예약하고, 그 사이에 모험 한 편.
export function showPlan(duration, items, kind) {
  const finish = duration - 5;
  const reserved = items ? dropTimes(duration).map(t => [t-.2,t+7.5]) : [];
  let feature = null, best = Infinity, start = 4.5;
  if (kind) for (const [end,next] of [...reserved,[finish,duration]]) {
    // 30초 아이템전은 산타와 결승 사이 7.5초를 모험과 목표 달성에 분배한다.
    const shortRelay = duration === 30 && items;
    const span = Math.min(end-start, shortRelay ? 4.35 : duration < 36 ? 7.2 : 9);
    if (span >= 4 && (!shortRelay || start > 10)) {
      const mid = Math.min(end-span/2, Math.max(start+span/2,duration*.44));
      const cost = Math.abs(mid-duration*.44) + (9-span)*2;
      if (cost < best) {
        feature = {kind, start:Math.max(start,mid-span/2), end:Math.min(end,mid+span/2)};
        best = cost;
      }
    }
    start = Math.max(start,next);
  }
  if (feature) reserved.push([feature.start,feature.end]);
  function available(t) {
    let end = finish;
    for (const [a,b] of reserved) {
      if (t >= a && t < b) return 0;
      if (t < a) end = Math.min(end,a);
    }
    return Math.max(0,end-t);
  }
  // 다음 예고 장면(산타·모험·결승)까지 남은 시간
  function next(t) {
    let start = Infinity;
    for (const a of [...reserved.map(r => r[0]),finish]) if (a > t) start = Math.min(start,a);
    // 산타 예약은 0.2초 일찍 열린다. 그 틈에도 화면을 바꾸지 않는다.
    for (const [a,b] of reserved) if (a !== feature?.start && t >= a && t < a+.25 && b > t) start = t;
    return start-t;
  }
  return {feature, available, next};
}

// 합산은 표시용. 수학 별 보너스와 팀 점수는 더하지 않는다.
const score = (sim,p) => sim.math && p.raw != null ? p.raw : Math.floor(p.localSteps);
export class Achievements {
  constructor(sim) {
    this.goal = Math.max(1,sim.players.length) * Math.ceil(sim.duration * (sim.math ? .1 : 1.18));
    this.next = 0;
    this.history = new Map();
    this.shown = new Set();
  }
  update(sim) {
    if (sim.typing) return; // 임시 글자 점수는 합산 목표·기적 연출에 쓰지 않는다.
    const t = sim.stateTime;
    this.total = 0;
    for (const p of sim.players) {
      const n = score(sim,p);
      this.total += n;
      if (t < this.next) continue;
      const h = this.history.get(p.id) ?? [];
      while (h.length && t-h[0].t > 6) h.shift();
      h.push({t,n,rank:p.rank});
      this.history.set(p.id,h);
    }
    if (t >= this.next) this.next = t+1;
    if (this.total >= this.goal) this.achieved = true;
  }
  reason(sim,p) {
    if (this.shown.has(p.id) || !score(sim,p)) return '';
    if (sim.typing) return p.streak >= 5 ? `${p.streak}연속 성공` : '';
    if (sim.math && p.streak >= 3) return `${p.streak}연속 정답`;
    const h = this.history.get(p.id);
    if (!h?.length) return '';
    if (!sim.teamMode && h.some(s => s.t >= 1 && s.n < score(sim,p) && s.rank-p.rank >= 3)) return '세 계단 이상 추월';
    if (h.length >= 5 && h.slice(-4).every((s,i) => s.n > h[h.length-5+i].n)) return sim.math ? '꾸준한 정답 행진' : '멈추지 않는 질주';
    return '';
  }
}

import { Vector3 } from 'three';

// 동률 추첨은 참가 순서·순위·시뮬레이션 난수와 독립시킨다.
function ticket(id, round) {
  let x = 2166136261 ^ round;
  for (const c of String(id)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

// 팀원들의 dist는 모두 썰매 값이다. 실제 줄/이웃 판별에는 반드시 월드 좌표를 쓴다.
const head = new Vector3(), foot = new Vector3();
function visible(cam, p, sim) {
  head.set(p.x, p.y + 1.85, p.z).project(cam);
  foot.set(p.x, p.y + 0.1, p.z).project(cam);
  // 좌우 순위표·QR과 위아래 타이머·자막 여백. 세로 화면의 10% 이상.
  if (Math.abs(head.z) > 1 || Math.abs(foot.z) > 1 || Math.abs(head.x) > 0.54 ||
      Math.abs(foot.x) > 0.58 || head.y > 0.53 || foot.y < -0.64 || head.y - foot.y < 0.2) return false;

  // 렌더러 readback 없이 카메라→얼굴 시선과 다른 몸/썰매의 원기둥을 검사한다.
  const eye = cam.position, dx = eye.x - p.x, dz = eye.z - p.z, len2 = dx*dx + dz*dz;
  const face = p.y + 1.65;
  function blocks(q, radius, height) {
    const x = q.x - p.x, z = q.z - p.z;
    const t = (x*dx + z*dz) / len2;
    return t > 0 && t < 1 && face + t * (eye.y - face) < q.y + height &&
      (x - t*dx)**2 + (z - t*dz)**2 < radius*radius;
  }
  for (const q of sim.players) {
    if (q !== p && (blocks(q, 0.37, 2.1) || (q.x-p.x)**2 + (q.z-p.z)**2 < 0.08)) return false;
  }
  if (sim.teamMode) for (const sled of sim.squads) if (blocks(sled, 1.25, 2.2)) return false;
  return true;
}

export class Coverage {
  constructor() {
    this.round = 0;
    this.people = new Map();
    this.teams = new Map();
    this.recent = [];
    this.streak = new Map();
  }

  begin(players) {
    this.round++;
    this.teams.clear();
    this.recent.length = 0;
    this.streak.clear();
    // ID 기록만 이어받는다. 짧은 판에서 여러 번 빠진 학생부터 복구한다.
    const last = this.people;
    this.people = new Map();
    for (const p of players) {
      const prev = last.get(p.id), entry = this.entry(p);
      entry.previous = prev?.seconds || 0;
      entry.missed = prev && !prev.seconds ? prev.missed + 1 : 0;
    }
  }

  entry(p) {
    let e = this.people.get(p.id);
    if (!e) {
      e = { seconds: 0, last: -1, previous: 0, missed: 0, attempts: 0, tie: ticket(p.id, this.round) };
      this.people.set(p.id, e);
    }
    return e;
  }

  missing(players) {
    let n = 0;
    for (const p of players) if (!this.entry(p).seconds) n++;
    return n;
  }

  // 컷 경계에서만 정렬한다. 실패한 컷도 두 장면 뒤에 다른 각도로 재시도한다.
  select(sim, event = null, preferred = null) {
    let pool = sim.players;
    const fresh = pool.filter(p => !this.entry(p).seconds);
    if (preferred) pool = [preferred];
    else if (event) pool = pool.filter(event);
    else if (fresh.length) pool = fresh;
    const recent = p => this.recent.some(ids => ids.includes(p.id));
    const compare = (a, b) => {
      const x = this.entry(a), y = this.entry(b);
      return recent(a) - recent(b) || x.last - y.last || x.seconds - y.seconds ||
        y.missed - x.missed || x.previous - y.previous || x.attempts - y.attempts;
    };
    let line = sim.players, desired = 0;
    if (sim.teamMode) {
      const squads = sim.squads.filter(s => s.members.some(p => pool.includes(p)));
      const visits = s => this.teams.get(s.teamIdx) || 0;
      const [s] = squads.sort((a,b) => visits(a) - visits(b) || ticket(a.team, this.round) - ticket(b.team, this.round));
      line = s.members;
      pool = pool.filter(p => line.includes(p));
      desired = [1, 0.5, 0][visits(s) % 3] * (line.length - 1);
    }
    // 미등장자가 뭉쳐 있을 때 먼저 잡아 대열이 흩어지기 전 함께 비춘다.
    const fit = new Map();
    for (const p of pool) {
      if (sim.teamMode) fit.set(p, Math.abs(line.indexOf(p) - desired));
      else {
        let neighbors = 0;
        for (const q of pool) if (p !== q && distance(p,q) < 5 && Math.abs(p.speed - q.speed) < 3) neighbors++;
        fit.set(p, -Math.min(3, neighbors));
      }
    }
    const tie = (a,b) => this.entry(a).tie - this.entry(b).tie;
    const [anchor] = [...pool].sort((a,b) => compare(a,b) || fit.get(a) - fit.get(b) || tie(a,b));
    const score = q => distance(anchor,q) + Math.min(5, Math.abs(anchor.speed - q.speed)) * 0.55 +
      (this.entry(q).seconds ? 2 : 0) + (this.entry(q).previous ? 1 : 0) + (recent(q) ? 2 : 0) - (event?.(q) ? 2 : 0);
    const near = line.filter(q => q !== anchor && distance(q, anchor) < (sim.teamMode ? 4 : 7.5));
    near.sort((a,b) => score(a) - score(b) || compare(a,b) || tie(a,b));
    const group = [anchor];
    for (const q of near) {
      if (group.every(p => distance(p,q) <= 8)) group.push(q);
      if (group.length === 4) break;
    }
    return group;
  }

  cut(group, teamMode) {
    this.streak.clear();
    this.recent.unshift(group.map(p => p.id));
    this.recent.length = Math.min(this.recent.length, 2);
    const [p] = group;
    this.entry(p).attempts++;
    if (teamMode) this.teams.set(p.teamIdx, (this.teams.get(p.teamIdx) || 0) + 1);
  }

  measure(sim, cam, group, dt, featured) {
    featured.length = 0;
    for (const p of group) {
      if (!visible(cam, p, sim)) { this.streak.delete(p.id); continue; }
      featured.push(p);
      const before = this.streak.get(p.id) || 0;
      const t = before + Math.min(dt, 0.1);
      this.streak.set(p.id, t);
      if (t < 1 - 1e-6) continue;
      const e = this.entry(p);
      e.seconds += before < 1 - 1e-6 ? t : t - before;
      e.last = sim.stateTime;
    }
  }
}

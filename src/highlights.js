import { SLEIGH, COOKIE, STAR, ITEMS } from './items.js';

// 경기 시계 기준 10Hz. 같은 시각을 고른 여러 후보가 프레임을 함께 소유한다.
const HISTORY = 61, SHOT = 21, EPS = 1e-6;
const fields = ['x', 'y', 'z', 'yaw', 'phase', 'speed', 'dist', 'lat', 'vel',
  'glow', 'boost', 'starTime', 'steps', 'localSteps', 'stars', 'streak', 'rank', 'raw'];
const SPEED = fields.indexOf('speed'), DIST = fields.indexOf('dist'), GLOW = fields.indexOf('glow');
const STEPS = fields.indexOf('steps'), SCORE = fields.indexOf('localSteps');
const RAW = fields.indexOf('raw');
const STARS = fields.indexOf('stars'), STREAK = fields.indexOf('streak');
const POSE = fields.length, ITEM = POSE + 1, ORDER = ITEM + 1;
export const STRIDE = ORDER + 1;
const poses = ['run', 'ready', 'idle', 'win'];

function emptyCut() {
  return { score: 0, time: -Infinity, frames: Array(SHOT).fill(null) };
}

// 순위 숫자만 바뀐 것은 제외. 같은 상대를 실제로 따라잡고 1초 이상 앞서야 한다.
function passed(history, start, mid, end, who, targets, math) {
  if (history[start].time < 2) return false;
  const a = who.index * STRIDE, before = history[start].data, after = history[end].data;
  for (let i = 0; i < targets.length; i++) {
    const b = targets[i].index * STRIDE;
    const gap = before[b + DIST] - before[a + DIST];
    if (gap < .2 || gap > 5 || after[a + DIST] - after[b + DIST] < .4 || before[b + SPEED] < .5) continue;
    let held = true;
    for (let j = start + 1; j <= end; j++) {
      const now = history[j].data, prev = history[j - 1].data;
      if ((j >= mid && now[a + DIST] <= now[b + DIST]) ||
          (!math && who.solo && (now[a + SCORE] - prev[a + SCORE] > 12 || now[b + SCORE] - prev[b + SCORE] > 12))) {
        held = false;
        break;
      }
    }
    if (held) return true;
  }
  return false;
}

// 끝 프레임에서 거꾸로 평가한다. 한 컷에 준비 동작과 가속 뒤의 움직임을 모두 담는다.
function rate(tape, who, end, out) {
  const h = tape.history, time = h[end].time;
  let start = end;
  while (start > end - SHOT + 1 && h[start - 1] && time - h[start - 1].time <= 2.06) start--;
  out.score = 0;
  if (time - h[start].time < 1.85) return;
  let mid = end;
  while (time - h[mid].time < 1 - EPS) mid--;
  const offset = who.index * STRIDE, a = h[start].data, m = h[mid].data, b = h[end].data;
  const travel = b[offset + DIST] - a[offset + DIST];
  if (travel < .5) return;
  const accel = m[offset + SPEED] - a[offset + SPEED];
  let kind = who.solo ? '힘찬 질주' : '썰매 질주';
  let bonus = 0, contributors = 0, focus = who.members[0], best = -1;
  for (let i = 0; i < who.members.length; i++) {
    const member = who.members[i], p = member * STRIDE;
    let value = 0, label = '';
    for (let j = start + 1; j <= end; j++) {
      const d = h[j].data, prev = h[j - 1].data;
      const center = Math.abs(h[j].time - time + 1.2);
      let points = 0, text = '';
      if (tape.typing && d[p + STREAK] > prev[p + STREAK] && d[p + STREAK] >= 3) {
        const wings = d[p + STREAK] >= 5;
        points = wings ? 160 : 110; text = wings ? '날개 각성' : '금빛 궤적';
      } else if (tape.math && d[p + STARS] > prev[p + STARS]) {
        points = 140; text = '황금별 획득';
      } else if (tape.math && d[p + RAW] > prev[p + RAW]) {
        const streak = d[p + STREAK];
        points = streak >= 2 ? 100 + Math.min(streak, 20) : 80;
        text = streak >= 2 ? '연속 정답' : '정답 가속';
      } else if (d[p + ITEM]) {
        points = 75; text = ITEMS[d[p + ITEM]].n;
      }
      if (points - center * 25 > value) { value = points - center * 25; label = text; }
    }
    const gain = Math.floor(b[p + SCORE]) - Math.floor(a[p + SCORE]);
    if (gain > 0) contributors++;
    // 팀의 자막과 초점은 같은 선수의 사건이어야 한다.
    if (value > bonus || (value === bonus && gain > best)) {
      if (value) kind = label;
      bonus = value; best = gain; focus = member;
    }
  }
  if (!who.solo && contributors > 1) {
    if (!bonus) kind = '함께 끈 썰매';
    bonus += 60 + contributors * 3;
  }
  if (passed(h, start, mid, end, who, tape.targets, tape.math)) {
    if (!bonus || (!tape.math && !tape.typing)) kind = who.solo ? '접전 끝 추월' : '썰매 추월';
    bonus += 120;
  }
  if (!bonus && h[mid].fever) { kind = '피버 질주'; bonus = 55; }
  if (!bonus && accel > 2) kind = '힘찬 가속';
  out.kind = kind;
  out.focus = focus;
  out.score = bonus + Math.min(40, travel) + Math.min(15, Math.max(0, accel));
  out.time = h[start].time;
  out.start = start;
}

class Tape {
  constructor(sim) {
    this.sim = sim;
    this.version = sim.rosterVersion;
    this.math = !!sim.math;
    this.typing = !!sim.typing;
    this.team = !!sim.teamMode;
    this.players = sim.players.slice();
    this.squads = sim.squads?.slice() ?? [];
    this.actors = this.players.concat(this.squads); // 썰매는 매 프레임 재정렬되므로 고정 슬롯 사용
    this.targets = (this.team ? this.squads : this.players).map(entry => ({
      entry, index: this.actors.indexOf(entry), solo: !this.team,
      members: this.team ? entry.members.map(p => this.players.indexOf(p)) : [this.players.indexOf(entry)],
      cuts: [emptyCut(), emptyCut()],
    }));
    this.history = Array(HISTORY).fill(null);
    this.pending = new Uint8Array(this.players.length);
    this.scratch = {};
    this.tick = -1;
    this.last = -Infinity;
    // 6초 순환 기록 + 입상 가능한 대상별 최대 두 컷. 반환된 슬롯은 다시 쓴다.
    const count = HISTORY + this.targets.length * 2 * SHOT;
    const width = this.actors.length * STRIDE;
    const data = new Float32Array(count * width);
    this.bytes = data.byteLength + this.pending.byteLength;
    this.pool = Array.from({ length: count }, (_, i) => ({
      data: data.subarray(i * width, (i + 1) * width), refs: 0, time: 0, fever: false,
    }));
    this.free = count;
  }

  matches(sim) {
    if (this.sim !== sim || this.version !== sim.rosterVersion || this.team !== !!sim.teamMode ||
        this.math !== !!sim.math || this.typing !== !!sim.typing || sim.players.length !== this.players.length ||
        (sim.squads?.length ?? 0) !== this.squads.length) return false;
    for (let i = 0; i < this.players.length; i++) if (sim.players[i] !== this.players[i]) return false;
    for (let i = 0; i < this.squads.length; i++) if (!sim.squads.includes(this.squads[i])) return false;
    return true;
  }

  release(frame) {
    if (frame && --frame.refs === 0) this.pool[this.free++] = frame;
  }

  consider(who) {
    const next = this.scratch;
    rate(this, who, HISTORY - 1, next);
    if (!next.score) return;
    // 가까운 후보끼리만 경쟁시켜 다른 시간대의 차선책도 남긴다.
    const a = who.cuts[0], b = who.cuts[1];
    const cut = next.time - a.time < 1.95 ? a : next.time - b.time < 1.95 ? b : a.score <= b.score ? a : b;
    if (cut.score >= next.score) return;
    cut.score = next.score; cut.time = next.time; cut.focus = next.focus; cut.kind = next.kind;
    for (let i = 0; i < SHOT; i++) {
      this.release(cut.frames[i]);
      const frame = this.history[next.start + i] ?? null;
      if (frame) frame.refs++;
      cut.frames[i] = frame;
    }
  }

  record(time) {
    this.last = time;
    const tick = Math.floor(time * 10 + EPS);
    if (tick === this.tick) return;
    this.tick = tick;
    const h = this.history, prev = h[HISTORY - 1];
    this.release(h[0]);
    h.copyWithin(0, 1);
    const frame = this.pool[--this.free];
    frame.refs = 1; frame.time = time; frame.fever = !!this.sim.fever;
    h[HISTORY - 1] = frame;
    const data = frame.data;
    let gap = prev && time - prev.time > .25;
    for (let i = 0; i < this.actors.length; i++) {
      const p = this.actors[i], k = i * STRIDE;
      for (let j = 0; j < fields.length; j++) data[k + j] = p[fields[j]] ?? (j === RAW ? p.localSteps ?? 0 : 0);
      data[k + POSE] = Math.max(0, poses.indexOf(p.pose));
      data[k + ITEM] = this.pending[i] || 0;
      if (i >= this.players.length) data[k + ORDER] = this.sim.squads.indexOf(p);
      if (prev) {
        const limit = 3 + 2 * (time - prev.time) * Math.max(data[k + SPEED], prev.data[k + SPEED]);
        if (Math.abs(data[k + DIST] - prev.data[k + DIST]) > limit ||
            Math.abs(data[k] - prev.data[k]) > limit || Math.abs(data[k + 1] - prev.data[k + 1]) > limit ||
            Math.abs(data[k + 2] - prev.data[k + 2]) > limit) gap = true;
      }
    }
    this.pending.fill(0);
    if (gap) {
      // 탭 복귀·위치 재동기화: 이미 완성된 컷만 살리고 공백 너머로 보간하지 않는다.
      for (let i = 0; i < HISTORY - 1; i++) { this.release(h[i]); h[i] = null; }
    }
    for (let i = 0; i < this.targets.length; i++) this.consider(this.targets[i]);
  }
}

function playback(tape, cut) {
  const frames = cut.frames.filter(Boolean);
  const start = frames[0].time, duration = frames.at(-1).time - start;
  const actors = tape.actors.map(p => ({ id: p.id, num: p.num, name: p.name, team: p.team, teamIdx: p.teamIdx,
    skin: p.skin, color: p.color?.clone?.() ?? p.color, pulling: !!p.pulling, length: p.length, row: p.row }));
  const players = actors.slice(0, tape.players.length), squads = actors.slice(players.length);
  for (let i = 0; i < squads.length; i++) squads[i].members = tape.targets[i].members.map(j => players[j]);
  const result = { players, squads, time: start };
  // 한 컷 안에서는 반환 객체를 재사용한다. 점수·순위와 효과 시작은 다음 표본보다 앞당기지 않는다.
  function sample(seconds) {
    const time = result.time = start + Math.max(0, Math.min(seconds, duration));
    let index = 0;
    while (index + 1 < frames.length && frames[index + 1].time <= time + EPS) index++;
    const left = frames[index], right = frames[index + 1] ?? left;
    const t = left === right ? 0 : Math.max(0, (time - left.time) / (right.time - left.time));
    for (let i = 0; i < actors.length; i++) {
      const p = actors[i], k = i * STRIDE;
      for (let j = 0; j < fields.length; j++) {
        const a = left.data[k + j], b = right.data[k + j];
        let d = b - a;
        if (fields[j] === 'yaw' && Math.abs(d) > Math.PI) d = Math.atan2(Math.sin(d), Math.cos(d));
        p[fields[j]] = j >= STEPS || (j >= GLOW && d > 0) ? a : a + d * t;
      }
      p.pose = poses[left.data[k + POSE]];
      if (i >= players.length) squads[left.data[k + ORDER]] = p;
    }
    return result;
  }
  return { duration, focus: cut.focus, kind: cut.kind, sample };
}

export class Highlights {
  constructor() { this.reset(); }
  reset() { this.tape = null; }
  get bytes() { return this.tape?.bytes ?? 0; }

  event(ev) {
    const t = this.tape;
    if (!t || ev.type !== 'use' || (ev.item !== SLEIGH && ev.item !== COOKIE && ev.item !== STAR)) return;
    for (let i = 0; i < t.players.length; i++) if (t.players[i].id === ev.id) t.pending[i] = ev.item;
  }

  capture(sim) {
    if (sim.state === 'finish') return;
    if (sim.state !== 'race' || !sim.players.length || sim.players.length > 40 || (sim.squads?.length ?? 0) > 8 ||
        !Number.isFinite(sim.stateTime)) return this.reset();
    if (!this.tape?.matches(sim) || sim.stateTime < this.tape.last) this.tape = new Tape(sim);
    this.tape.record(sim.stateTime);
  }

  clips(groups, sim) {
    const t = this.tape, result = groups.map(() => null);
    if (!t?.matches(sim)) return result;
    const chosen = [];
    // 우승자의 장면부터 확보하되 반환 순서는 awardLayout 그대로 둔다.
    for (const g of [...groups].sort((a, b) => a.rank - b.rank)) {
      if (!g.rank || g.entries.length !== 1) continue;
      const who = t.targets.find(x => x.entry === g.entries[0]);
      if (!who) continue;
      const options = who.cuts.filter(c => c.score);
      // 피버 등 전원이 같은 두 구간을 골랐다면 최근 6초에서도 다른 컷을 찾는다.
      for (let end = HISTORY - 1; end >= SHOT - 1 && t.history[end]; end -= SHOT - 1) {
        const c = {};
        rate(t, who, end, c);
        if (c.score) { c.frames = t.history.slice(c.start, end + 1); options.push(c); }
      }
      let best = null, high = -Infinity;
      for (const c of options) {
        let score = c.score;
        for (const time of chosen) score -= 250 * Math.max(0, 2 - Math.abs(c.time - time));
        if (score > high) { high = score; best = c; }
      }
      if (!best || chosen.some(time => Math.abs(best.time - time) < 1)) continue;
      chosen.push(best.time);
      result[groups.indexOf(g)] = playback(t, best);
    }
    return result;
  }
}

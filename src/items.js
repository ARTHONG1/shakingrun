// 아이템전: 정해진 시간마다 산타가 선물을 뿌리고(개인전은 절반, 팀전은 빈손인 전원), 학생은 폰 버튼으로 쓴다.
// 판정은 교사 PC가 한다(이 파일은 three.js 없이 순수 로직 — 학생 폰도 표만 가져다 쓴다).

export const SLEIGH = 1, COOKIE = 2, SNOWBALL = 3, BLIZZARD = 4, SHIELD = 5, STAR = 6;
export const ITEMS = [
  null,
  { e: '🦌', n: '루돌프 썰매', d: '5초 동안 흔들기 ×2', c: '#ff5a5a' },
  { e: '🍪', n: '진저 쿠키', d: '바로 +15걸음', c: '#e0a060' },
  { e: '❄️', n: '눈덩이', d: '바로 앞 친구 3초 느리게', team: '상대 1명 3초 느리게', c: '#9fe0ff', atk: true },
  { e: '🌨️', n: '눈보라', d: '1~3등 4초 느리게', team: '상대 최대 3명 4초 느리게', c: '#c9e6ff', atk: true },
  { e: '🍬', n: '사탕 방패', d: '공격 한 번 막기', c: '#ff7fb0' },
  { e: '⭐', n: '크리스마스 별', d: '4초 무적 + 흔들기 ×1.5', c: '#ffd36b' },
];
export const FX = { boost: 1, slow: 2, shield: 4, star: 8 };
export const RES = { hit: 1, shield: 2, star: 3 };

/** 산타 등장 → 선물 놓기 → 착지(지급)까지 걸리는 시간(초) */
export const RELEASE = 3.2, LAND = 4.8, FLY = 6.6;
const ATK_COOLDOWN = 5;

/** 경기 시간에 맞춘 산타 등장 시각: 10초부터 15초마다, 끝나기 15초 전까지(60초 → 10·25·40초) */
export function dropTimes(duration) {
  // 초단기전도 선물 착지 후 피버가 시작되기 전에 사용할 시간이 있도록 한다.
  if (duration === 15) return [3];
  const out = [];
  for (let t = 10; t <= duration - 15; t += 15) out.push(t);
  if (!out.length && duration >= 14) out.push(Math.round(duration / 2));
  return out;
}

/** 순위가 낮을수록 강한 아이템(따라잡기). f: 0 = 1등, 1 = 꼴등 */
function weights(rank, n) {
  const f = n > 1 ? (rank - 1) / (n - 1) : 0;
  return [0, 1 + 2.5 * f, 3 - 1.5 * f, rank === 1 || n < 2 ? 0 : 2, n < 2 ? 0 : 0.6 + 1.6 * f, 3 - 2.6 * f, Math.max(0, f - 0.45) * 6];
}

export class Items {
  constructor(sim, { on = true, auto = false } = {}) {
    this.sim = sim;
    this.on = on;
    this.auto = auto; // 데모: 가짜 선수가 알아서 쓴다
    this.st = new Map(); // id → {it, boost, slow, star, shield, atk, autoAt}
    this.version = 0;
    this.listeners = [];
    this.pending = null;
    this.done = new Set();
    this.phase = sim.state;
    this.sig = '';
    this.sigT = 0;
    this.rnd = Math.random;
    sim.multOf = (p) => this.mult(p.id);
  }
  listen(fn) { this.listeners.push(fn); }
  emit(ev) { for (const f of this.listeners) f(ev); }
  bump() { this.version = (this.version + 1) | 0; }
  s(id) {
    let s = this.st.get(id);
    if (!s) this.st.set(id, (s = { it: 0, gift: 0, boost: 0, slow: 0, star: 0, shield: false, atk: -99, autoAt: 0 }));
    return s;
  }
  get t() { return this.sim.state === 'race' ? this.sim.stateTime : 1e9; }
  held(id) { return this.on ? this.st.get(id)?.it || 0 : 0; }
  flags(id) {
    const s = this.st.get(id); if (!s || !this.on) return 0;
    const t = this.t;
    return (s.boost > t ? FX.boost : 0) | (s.slow > t && !(s.star > t) ? FX.slow : 0) | (s.shield ? FX.shield : 0) | (s.star > t ? FX.star : 0);
  }
  /** 새로 들어오는 걸음·정답·타자 점수에만 적용할 배율 */
  mult(id) {
    const f = this.flags(id);
    return (f & FX.boost ? 2 : 1) * (f & FX.star ? 1.5 : f & FX.slow ? 0.5 : 1);
  }
  remove(id) { if (this.st.delete(id)) this.bump(); }
  clear() { this.st.clear(); this.pending = null; this.done = new Set(); this.bump(); }
  setOn(on) { this.on = on; if (!on) this.clear(); this.bump(); }

  /** 효과의 만료 시각은 경기 시작 기준이라 새로고침 중에도 시간이 흐른다. */
  dump() {
    const t = this.t;
    return [...this.st].filter(([, s]) => s.it || s.shield || Math.max(s.boost, s.slow, s.star, s.atk + ATK_COOLDOWN) > t)
      .map(([id, s]) => [id, s.it, +s.shield, s.boost, s.slow, s.star, s.atk, s.gift]);
  }
  load(arr) {
    this.clear();
    for (const [id, it, sh, boost = 0, slow = 0, star = 0, atk = -99, gift = 0] of arr || []) {
      Object.assign(this.s(id), { it, gift, shield: !!sh, boost, slow, star, atk });
    }
  }

  update() {
    const sim = this.sim;
    if (sim.state !== this.phase) {
      this.phase = sim.state;
      if (sim.state === 'intro' || sim.state === 'countdown') this.clear();
      if (sim.state === 'race') {
        // 경기 중 새로고침이면 이미 지나간 산타는 다시 부르지 않는다
        this.done = new Set();
        dropTimes(sim.duration).forEach((T, i) => sim.stateTime >= T + LAND && this.done.add(i));
      }
      if (sim.state === 'finish') { this.pending = null; for (const s of this.st.values()) { s.it = 0; s.shield = false; } }
      this.bump();
    }
    if (sim.state !== 'race' || !this.on) return;
    const t = sim.stateTime;
    dropTimes(sim.duration).forEach((T, i) => {
      if (this.done.has(i) || t < T) return;
      this.done.add(i);
      this.pending = { T, gift: i + 1, stage: 0, gifts: [] };
      this.emit({ type: 'santa', n: i });
    });
    const d = this.pending;
    if (d && d.stage === 0 && t >= d.T + RELEASE) { d.stage = 1; d.gifts = this.pick(); this.emit({ type: 'release', gifts: d.gifts }); }
    if (d && d.stage === 1 && t >= d.T + LAND) {
      this.pending = null;
      const got = d.gifts.filter((g) => this.sim.players.some((p) => p.id === g.id) && !this.s(g.id).it);
      // 선물이 떨어지는 사이에 입장하거나 아이템을 사용한 팀원도 빠뜨리지 않는다.
      if (sim.teamMode) got.push(...this.pick(new Set(got.map(g => g.id))));
      for (const g of got) Object.assign(this.s(g.id), { it: g.item, gift: d.gift });
      this.bump();
      this.emit({ type: 'gift', gifts: got });
    }
    // 효과가 끝나는 순간도 폰에 알린다
    this.sigT += 1;
    if (this.sigT >= 6) {
      this.sigT = 0;
      let sig = '';
      for (const [id] of this.st) sig += this.flags(id) + ',';
      if (sig !== this.sig) { this.sig = sig; this.bump(); }
    }
    if (this.auto) {
      for (const [id, s] of this.st) {
        if (!s.it) continue;
        if (!s.autoAt) s.autoAt = t + 1.2 + this.rnd() * 4;
        else if (t >= s.autoAt) this.use(id, s.it);
      }
    }
  }

  /** 개인전은 절반을 추첨하고 팀전은 빈손인 전원에게 소속 팀 순위로 각각 뽑아 준다. */
  pick(reserved) {
    const list = this.sim.sorted || this.sim.players, n = list.length;
    const free = list.filter(p => !this.s(p.id).it && !reserved?.has(p.id));
    if (this.sim.teamMode) {
      const teams = this.sim.squads.length;
      return free.map(p => ({ id: p.id, item: this.roll(p.rank, teams) }));
    }
    const want = Math.max(1, Math.round(n / 2));
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    return free.slice(0, want).map((p) => ({ id: p.id, item: this.roll(p.rank, n) }));
  }
  roll(rank, n) {
    const w = weights(rank, n), sum = w.reduce((a, b) => a + b, 0);
    let r = this.rnd() * sum;
    for (let k = 1; k < w.length; k++) if ((r -= w[k]) < 0) return k;
    return COOKIE;
  }

  /** 학생이 버튼을 눌렀다. item: 폰이 들고 있다고 믿는 아이템(다르면 무시) */
  use(id, item = 0) {
    const sim = this.sim, s = this.st.get(id);
    if (!this.on || sim.state !== 'race' || !s || !s.it || (item && s.it !== item)) return false;
    const t = sim.stateTime, it = s.it;
    if (ITEMS[it].atk && t - s.atk < ATK_COOLDOWN) return false;
    const list = sim.sorted || sim.players, me = list.findIndex((p) => p.id === id);
    if (me < 0) return false;
    const opponent = p => p.id !== id && (!sim.teamMode || p.teamIdx !== list[me].teamIdx);
    s.it = 0; s.autoAt = 0;
    const ev = { type: 'use', id, item: it, hits: [] };
    if (it === SLEIGH) s.boost = t + 5;
    else if (it === COOKIE) list[me].localSteps += sim.math ? 1 : sim.typing ? 5 : 15;
    else if (it === SHIELD) s.shield = true;
    else if (it === STAR) s.star = t + 4;
    else if (it === SNOWBALL) {
      s.atk = t;
      // 앞에 상대가 없으면 바로 뒤 상대에게. 같은 팀의 방패도 소모하지 않는다.
      const tg = list.slice(0, me).reverse().find(opponent) ?? list.find(opponent);
      if (tg) ev.hits.push(this.hit(tg.id, 3));
    } else if (it === BLIZZARD) {
      s.atk = t;
      for (const p of list.filter(opponent).slice(0, 3)) ev.hits.push(this.hit(p.id, 4));
    }
    this.bump();
    this.emit(ev);
    return true;
  }
  hit(id, dur) {
    const s = this.s(id), t = this.sim.stateTime;
    if (s.star > t) return { id, res: RES.star };
    if (s.shield) { s.shield = false; return { id, res: RES.shield }; }
    s.slow = Math.max(s.slow, t + dur);
    return { id, res: RES.hit };
  }
}

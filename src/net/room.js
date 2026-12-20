// 교사 방: 방 코드·입장 명단·점수 집계·상태 방송·새로고침 복구. 경기의 정답은 교사 PC가 갖는다.
import { Link } from './mqtt.js';
import * as P from './proto.js';

const KEY = 'sr_teacher';
const STATES = { intro: 0, countdown: 1, race: 2, finish: 3 };

export function savedRoom() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Date.now() - s.at < 3 * 3600e3 && /^\d{4}$/.test(s.code) &&
        Number.isInteger(s.tag) && s.tag >= 0 && s.tag <= 65535 && Array.isArray(s.players) &&
        s.players.length <= P.MAX_PLAYERS && Object.hasOwn(STATES, s.state)) return s;
  } catch {}
  return null;
}

export class Room {
  constructor(sim, { session, onRoster, onNet, onCollision, items }) {
    this.sim = sim;
    this.items = items;
    this.itemV = -1;
    this.itemT = 0;
    this.onRoster = onRoster;
    this.onNet = onNet;
    this.players = new Map(); // id → {id,name,team,raw,score,seen,last}
    this.order = [];
    this.round = 0;
    this.teams = sim.teamCount;
    this.stateAt = Date.now();
    this.lastState = sim.state;
    this.sendT = 0;
    this.saveT = 0;
    this.code = session.code;
    this.tag = session.tag;
    this.name = P.cleanRoom(session.name);
    this.nameT = -Infinity;
    if (session.resume) this.restore(session);
    this.save();
    const all = P.brokerList();
    this.relay = all.find(P.isRelay);
    const up = P.topicUp(this.code), down = P.topicDown(this.code);
    this.link = session.link || new Link({
      urls: all.filter(u => !P.isRelay(u) || all.length === 1), mode: 'all', subs: [down],
    });
    this.link.onMsg = (topic, b) => {
      if (this.closing) return;
      if (topic === up) return this.recv(b);
      if (topic !== down || b[0] !== 10) return;
      const m = P.decode(b);
      if (m && m.tag !== this.tag) onCollision?.();
    };
    this.link.onState = onNet;
    this.link.subscribe(up);
    this.broadcast();
    // 예비 서버는 필요할 때만 연결한다(비용 절약): 공개 중계가 하나라도 안 되거나, 예비 서버에 학생이 있을 때
    this.relayPoll = setInterval(() => document.visibilityState === 'visible' && this.checkRelay(), 10000);
    setTimeout(() => this.checkRelay(), 2500);
    addEventListener('pagehide', () => this.save());
  }

  get studentUrl() {
    const u = new URL('s.html', location.href);
    u.search = '?r=' + this.code + '&k=' + this.tag;
    const q = new URLSearchParams(location.search);
    for (const k of ['relay', 'relayOnly']) if (q.has(k)) u.searchParams.set(k, q.get(k) || '');
    return u.href;
  }

  restore(s) {
    Object.assign(this, { code: s.code, tag: s.tag, round: s.round, teams: s.teams, stateAt: s.stateAt });
    for (const p of s.players) this.players.set(p.id, { ...p, seen: -Infinity, last: performance.now() - Math.max(0, Date.now() - s.at) });
    this.order = s.players.map((p) => p.id);
    this.sim.duration = s.duration || this.sim.duration;
    if (this.items) { this.items.on = s.itemsOn ?? true; this.items.load(s.items); }
    this.applyRoster();
    let el = Math.max(0, (Date.now() - s.stateAt) / 1000);
    if (s.state === 'countdown' && el >= 4) { s.state = 'race'; el -= 4; }
    this.stateAt = Date.now() - el * 1000;
    if (s.state === 'race' && el >= this.sim.duration) this.sim.resume('finish', el - this.sim.duration);
    else if (s.state !== 'intro') this.sim.resume(s.state, el);
    this.stateAt = Date.now() - this.sim.stateTime * 1000;
    this.lastState = this.sim.state;
  }
  save() {
    if (this.closing) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        at: Date.now(), name: this.name, code: this.code, tag: this.tag, round: this.round, teams: this.teams, duration: this.sim.duration,
        state: this.sim.state, stateAt: this.stateAt, itemsOn: this.items?.on, items: this.items?.dump(),
        players: this.order.map((id) => { const p = this.players.get(id); const sp = this.simP(id); return { id, name: p.name, team: p.team, raw: p.raw, score: sp ? sp.localSteps : p.score }; }),
      }));
    } catch {}
  }
  /** 새 방 번호로 처음부터 */
  newRoom(replace = false) {
    for (const id of this.order) this.link.publish(P.topicDown(this.code), P.kick(id, replace ? 1 : 2, this.tag));
    this.closing = true; // 새로고침 전 저장이 예전 방을 되살리지 않게
    try { localStorage.removeItem(KEY); } catch {}
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(replace ? { changeRoom: this.name } : null, '', url);
    setTimeout(() => { this.link.stop(); location.reload(); }, 300);
  }

  simP(id) { return this.sim.players.find((p) => p.id === id); }
  applyRoster() {
    this.sim.setRoster(this.order.map((id) => { const p = this.players.get(id); return { id, name: p.name, team: p.team, score: p.score }; }), this.teams);
    this.onRoster?.();
  }
  setTeams(n) {
    this.teams = n;
    const cnt = new Array(8).fill(0);
    this.order.forEach((id, i) => { const p = this.players.get(id); p.team = i % n; cnt[p.team]++; });
    this.applyRoster(); this.save(); this.sendT = 0;
  }
  cycleTeam(id) {
    const p = this.players.get(id); if (!p) return;
    p.team = (p.team + 1) % this.teams; this.applyRoster(); this.save(); this.sendT = 0;
  }
  remove(id) {
    if (!this.players.delete(id)) return;
    this.order = this.order.filter((x) => x !== id);
    this.link.publish(P.topicDown(this.code), P.kick(id, 0, this.tag));
    this.applyRoster(); this.save(); this.sendT = 0;
  }

  recv(b) {
    const m = P.decode(b);
    if (!m || m.t > 4 || !m.id || m.tag !== this.tag) return;
    const now = performance.now();
    let p = this.players.get(m.id);
    if (m.t === 1) { // HELLO
      if (!m.name) return;
      if (!p) {
        if (this.order.length >= P.MAX_PLAYERS) return;
        const cnt = new Array(this.teams).fill(0);
        for (const q of this.players.values()) cnt[q.team % this.teams]++;
        p = { id: m.id, name: m.name, team: cnt.indexOf(Math.min(...cnt)), raw: 0, score: 0, seen: now, last: now };
        this.players.set(m.id, p); this.order.push(m.id);
        this.applyRoster(); this.save();
      } else if (p.name !== m.name) { p.name = m.name; this.applyRoster(); }
      p.seen = now; this.sendT = Math.min(this.sendT, performance.now() / 1000 - 0.8);
    } else if (m.t === 2 && p) { // STEPS(이번 판 누적값)
      p.seen = now;
      const st = this.sim.state;
      const open = st === 'race' || (st === 'finish' && this.sim.stateTime < 1.5);
      if (m.round !== this.round || !open || m.raw <= p.raw) return;
      // 누적 횟수이므로 유실 뒤 따라잡기는 허용하되, 같은 잘못된 값의 반복으로 점수가 오르지 않게 한다.
      const elapsed = st === 'race' ? this.sim.stateTime : this.sim.duration;
      const d = m.raw - p.raw;
      if (m.raw > Math.ceil(12 * elapsed) + 6 || d > Math.ceil(12 * (now - p.last) / 1000) + 6) return;
      p.raw += d; p.last = now;
      const sp = this.simP(m.id);
      if (sp) { sp.localSteps += d * (this.sim.fever ? 2 : 1) * (this.items?.mult(m.id) ?? 1); sp.glow = Math.max(sp.glow, 0); }
    } else if (m.t === 4 && p) { // USE: 폰의 아이템 버튼
      p.seen = now;
      if (m.round === this.round) this.items?.use(m.id, m.item);
    } else if (m.t === 3 && p) p.seen = -Infinity; // BYE: 명단은 유지(다시 들어오면 이어서)
  }

  /** 매 프레임 */
  update() {
    if (this.closing) return;
    const sim = this.sim, now = performance.now() / 1000;
    if (sim.state !== this.lastState) {
      this.lastState = sim.state;
      this.stateAt = Date.now() - sim.stateTime * 1000;
      if (sim.state === 'countdown') {
        this.round = (this.round + 1) & 255;
        for (const p of this.players.values()) { p.raw = 0; p.score = 0; p.last = performance.now(); }
      }
      if (sim.state === 'intro') for (const p of this.players.values()) { p.raw = 0; p.score = 0; }
      this.sendT = 0; this.save();
    }
    if (now - this.sendT >= 1) { this.sendT = now; this.broadcast(); this.sendItems(); }
    else if (this.items && this.items.version !== this.itemV && now - this.itemT >= 0.15) this.sendItems();
    if (now - this.saveT >= 1) { this.saveT = now; this.save(); }
  }
  /** 아이템이 바뀌면 바로, 아니어도 1초마다(놓친 폰이 따라오게) */
  sendItems() {
    const it = this.items; if (!it) return;
    this.itemV = it.version; this.itemT = performance.now() / 1000;
    const list = this.sim.players.map((sp) => ({ id: sp.id, item: it.held(sp.id), flags: it.flags(sp.id) }));
    this.link.publish(P.topicDown(this.code), P.items(this.round, it.on, list, this.tag));
  }
  /** 산타 등장·공격 결과 같은 순간 소식 */
  sendEvent(kind, item, ids) { this.link.publish(P.topicDown(this.code), P.event(this.round, kind, item, ids, this.tag)); }
  setItems(on) { this.items?.setOn(on); this.save(); }
  broadcast() {
    const sim = this.sim;
    const list = (sim.sorted || sim.players).map((sp, i) => ({ id: sp.id, rank: i + 1, team: sp.teamIdx, raw: Math.floor(sp.localSteps) }));
    const tleft = sim.state === 'race' ? sim.timeLeft : sim.state === 'countdown' ? 4 - sim.stateTime : sim.state === 'finish' ? 0 : sim.duration;
    this.link.publish(P.topicDown(this.code), P.state(this.round, STATES[sim.state], tleft, this.teams, this.tag, list));
    const now = performance.now();
    if (this.name && now - this.nameT >= 2800) {
      this.nameT = now;
      this.link.publish(P.topicDown(this.code), P.label(this.tag, this.name));
    }
  }
  /** 지금 화면에 보이는 학생(15초 안에 신호) */
  present(id) { const p = this.players.get(id); return p && performance.now() - p.seen < 15000; }

  async checkRelay() {
    if (!this.relay) return;
    const pub = this.link.online.filter((u) => !P.isRelay(u)).length;
    let need = pub < 2;
    if (!need) {
      try {
        const r = await fetch(P.relayHttp(this.relay) + '/?r=' + this.code, { cache: 'no-store' });
        // 방 중복 확인용으로 교사 자신도 /d를 구독한다.
        const self = this.link.online.includes(this.relay) ? 1 : 0;
        need = r.ok && +(await r.text()) > self;
      } catch {}
    }
    if (need && !this.link.has(this.relay)) this.link.add(this.relay);
    else if (!need && this.link.has(this.relay) && pub >= 2 && Date.now() - (this.relayAt || 0) > 120e3) this.link.drop(this.relay);
    if (need) this.relayAt = Date.now();
  }
}

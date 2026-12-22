// 교사 방: 방 코드·입장 명단·점수 집계·상태 방송·새로고침 복구. 경기의 정답은 교사 PC가 갖는다.
import { DEFAULT_TIME, SHAKE_TIMES } from '../timing.js';
import { Link } from './mqtt.js';
import * as P from './proto.js';
import { grade, startQuiz } from './quiz.js';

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
    this.waiting = new Map(); // 타자 경기 도중 도착한 다음 판 참가자
    this.round = 0;
    this.teams = 1;
    this.math = null;
    this.typing = null;
    this.progressDirty = false;
    this.choosing = !!session.chooseMode;
    this.itemsOn = items?.on ?? true;
    this.stateAt = Date.now();
    this.lastState = sim.state;
    this.sendT = 0;
    this.saveT = 0;
    this.code = session.code;
    this.tag = session.tag;
    this.name = P.cleanRoom(session.name);
    this.nameT = -Infinity;
    if (session.resume) this.restore(session);
    else this.applyRoster();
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
    addEventListener('pagehide', () => {
      if (!this.typing) return this.save();
      if (!this.closing) this.closeRoom();
      this.link.stop();
    });
  }

  get studentUrl() {
    const u = new URL('s.html', location.href);
    u.search = '?r=' + this.code + '&k=' + this.tag + '&v=score2';
    const q = new URLSearchParams(location.search);
    for (const k of ['relay', 'relayOnly']) if (q.has(k)) u.searchParams.set(k, q.get(k) || '');
    return u.href;
  }

  restore(s) {
    // 구버전의 자동 색상 그룹은 실제 팀전이 아니므로 개인전으로 이어간다.
    this.teams = s.teamMode && Number.isInteger(s.teams) && s.teams >= 2 && s.teams <= 8 ? s.teams : 1;
    this.choosing = !!s.choosing && !s.players.length && s.state === 'intro';
    this.itemsOn = s.itemsOn ?? s.soloItems ?? true;
    this.round = s.round;
    this.math = P.validMath(s.math) ? s.math : null;
    for (const p of s.players) this.players.set(p.id, { ...p, team: p.team >= 0 && p.team < this.teams ? p.team : 0,
      score: p.score ?? p.raw, seen: -Infinity, last: performance.now() - Math.max(0, Date.now() - s.at) });
    this.order = s.players.map((p) => p.id);
    this.sim.timeLeft = this.sim.duration = this.math?.duration ?? (SHAKE_TIMES.includes(s.duration) ? s.duration : DEFAULT_TIME);
    this.items?.setOn(this.itemsOn);
    this.applyRoster();
    let el = Math.max(0, (Date.now() - s.stateAt) / 1000);
    if (s.state === 'countdown' && el >= 4) { s.state = 'race'; el -= 4; }
    this.stateAt = Date.now() - el * 1000;
    if (s.state === 'race' && el >= this.sim.duration) this.sim.resume('finish', el - this.sim.duration);
    else if (s.state !== 'intro') this.sim.resume(s.state, el);
    if (this.items?.on && this.sim.state === 'race') this.items.load(s.items);
    this.stateAt = Date.now() - this.sim.stateTime * 1000;
    this.lastState = this.sim.state;
  }
  save() {
    if (this.closing || this.choosing || this.typing) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        at: Date.now(), name: this.name, code: this.code, tag: this.tag, round: this.round, teams: this.teams, duration: this.sim.duration,
        teamMode: this.teams > 1, choosing: this.choosing, itemsOn: this.itemsOn, math: this.math,
        state: this.sim.state, stateAt: this.stateAt, items: this.items?.dump(),
        players: this.order.map((id) => { const p = this.players.get(id); const sp = this.simP(id); return { id, name: p.name, team: p.team, raw: p.raw, quiz:p.quiz, score: sp ? sp.localSteps : p.score }; }),
      }));
    } catch {}
  }
  closeRoom(replace = false) {
    for (const id of [...this.order, ...this.waiting.keys()]) this.link.publish(P.topicDown(this.code), P.kick(id, replace ? 1 : 2, this.tag));
    this.waiting.clear();
    this.closing = true; // 새로고침 전 저장이 예전 방을 되살리지 않게
    if (this.typing) {
      this.order = [];
      this.players.clear();
      this.sim.reset();
      this.applyRoster();
    } else if (!this.choosing) {
      try { localStorage.removeItem(KEY); } catch {}
    }
  }
  /** 새 방 번호로 처음부터 */
  newRoom(replace = false) {
    this.closeRoom(replace);
    const url = new URL(location.href);
    url.searchParams.delete('room');
    url.searchParams.set('teacher', '1');
    history.replaceState(replace ? { changeRoom: this.name } : null, '', url);
    setTimeout(() => { this.link.stop(); location.reload(); }, 300);
  }

  simP(id) { return this.sim.players.find((p) => p.id === id); }
  applyRoster() {
    this.sim.teamMode = this.teams > 1;
    this.sim.math = this.math;
    this.sim.typing = this.typing;
    this.sim.setRoster(this.order.map((id) => {
      const p = this.players.get(id);
      if (this.math) p.quiz ??= startQuiz(id);
      return { id, name:p.name, team:p.team, raw:p.raw, score:p.score, streak:p.streak ?? p.quiz?.streak, best:p.best, stars:p.quiz?.stars };
    }), this.teams);
    this.onRoster?.();
  }
  setTeams(n, math = null, duration = DEFAULT_TIME, typing = null) {
    if (!math && !SHAKE_TIMES.includes(duration)) return false;
    if (math !== null && !P.validMath(math)) return false;
    if (typing !== null && (math || !P.validTyping({ grade:typing.grade, duration }))) return false;
    if (!Number.isInteger(n) || n < 1 || n > 8 || this.sim.state !== 'intro') return false;
    if (this.order.length && !(this.typing && typing)) return false;
    if (typing && n !== this.teams) this.order.forEach((id,i) => { this.players.get(id).team = i % n; });
    this.typing = typing ? { grade:typing.grade, duration, seed:0 } : null;
    this.teams = n;
    this.math = math;
    this.sim.timeLeft = this.sim.duration = math?.duration ?? duration;
    this.choosing = false;
    this.items?.clear();
    this.items?.setOn(this.itemsOn);
    this.applyRoster(); this.save(); this.broadcast();
    return true;
  }
  remove(id) {
    if (this.typing && this.sim.state !== 'intro') return;
    if (!this.players.delete(id)) return;
    this.order = this.order.filter((x) => x !== id);
    this.items?.remove?.(id);
    this.link.publish(P.topicDown(this.code), P.kick(id, 0, this.tag));
    this.applyRoster(); this.save(); this.sendT = 0;
  }

  recv(b) {
    const m = P.decode(b);
    if (!m || m.t > 6 || !m.id || m.tag !== this.tag || this.closing) return;
    const now = performance.now();
    let p = this.players.get(m.id);
    if (m.t === 1) { // HELLO
      if (!m.name) return;
      if (!p) {
        if (this.choosing || m.team >= this.teams) return;
        p = { id: m.id, name: m.name, team: m.team, raw: 0, score: 0, seen: now, last: now };
        if (this.typing) {
          // 같은 기기의 재전송은 허용하되 새 참가자의 닉네임은 중복되지 않게 한다.
          const duplicate = [...this.players.values(), ...this.waiting.values()].some(other =>
            other.id !== m.id && other.name.normalize() === m.name.normalize() && now - other.seen < 15000);
          if (duplicate) {
            this.link.publish(P.topicDown(this.code), P.kick(m.id, 4, this.tag));
            return;
          }
          p.seq = p.streak = p.best = 0;
          if (this.sim.state !== 'intro') { // 출발 명단과 이미 얻은 개인 기여도 유지
            if (this.waiting.has(p.id) || this.waiting.size < P.MAX_PLAYERS) this.waiting.set(p.id,p);
            return;
          }
        }
        if (this.order.length >= P.MAX_PLAYERS) return;
        this.players.set(m.id, p); this.order.push(m.id);
        this.applyRoster(); this.save();
      } else if (!this.typing && p.name !== m.name) { p.name = m.name; this.applyRoster(); }
      p.seen = now; this.sendT = Math.min(this.sendT, performance.now() / 1000 - 0.8);
    } else if (m.t === 6 && p && this.typing) {
      if (this.sim.state !== 'race' || this.sim.timeLeft <= 0 || m.round !== this.round) return;
      if (m.seq <= p.seq || m.best < p.best || m.raw > this.typing.duration * 30) return;
      const sp = this.simP(p.id);
      p.seen = now; p.seq = m.seq;
      // 원문 없이 각 점수 위치에서 적용한 배율만 한 판 동안 기억한다.
      // 지울 때 당시 배율로 취소하고 같은 자리를 다시 칠 때도 원래 값으로 복원한다.
      // 쿠키는 별도 가산이므로 수정·재전송에도 사라지지 않는다.
      const weights = p.weights ??= [];
      const mult = this.items?.mult(m.id) ?? 1;
      for (let i = p.raw; i < m.raw; i++) p.score += (weights[i] ??= mult);
      for (let i = m.raw; i < p.raw; i++) p.score -= weights[i];
      sp.raw = p.raw = m.raw;
      sp.localSteps = p.score;
      sp.streak = p.streak = m.streak;
      sp.best = p.best = m.best;
      this.progressDirty = true;
    } else if (m.t === 5 && p && this.math) {
      const q = p.quiz, stamp = Date.now();
      const open = this.sim.state === 'race' || (this.sim.state === 'finish' && this.sim.stateTime < 0.45);
      if (!open || m.round !== this.round || q.seq !== m.seq || stamp < q.until) return;
      p.seen = now;
      const sp = this.simP(p.id);
      if (grade(this.math,q,m.choice,stamp)) {
        sp.raw = ++p.raw;
        sp.localSteps = p.score += this.items?.mult(m.id) ?? 1;
        sp.boost = 1;
        if (q.stars > sp.stars) { sp.stars = q.stars; sp.starTime = 1.8; }
      }
      sp.streak = q.streak;
      this.progressDirty = true;
    } else if (m.t === 2 && p && !this.math && !this.typing) { // STEPS(이번 판 누적값)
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
      // raw는 폰의 중복 검사용 누적 횟수다. 개인별 보정 점수에 새로 들어온 횟수만 더한다.
      const fever = !this.sim.teamMode && this.sim.fever;
      if (sp) p.score = sp.localSteps += d * (fever ? 2 : 1) * (this.items?.mult(m.id) ?? 1);
    } else if (m.t === 4 && p) { // USE: 폰의 아이템 버튼
      p.seen = now;
      // 앞선 선물의 늦은 재전송으로 다음 차수의 같은 종류를 쓰지 않는다.
      if (m.round === this.round && this.items?.s(m.id).gift === m.gift && this.items.use(m.id, m.item)) {
        p.score = this.simP(m.id).localSteps;
        this.progressDirty = true;
      }
    } else if (m.t === 3) {
      if (!p) return this.waiting.delete(m.id);
      p.seen = -Infinity; // BYE: 출발 뒤에는 명단 유지
      if (this.typing && this.sim.state === 'intro') this.remove(p.id);
    }
  }

  resetTyping() {
    const lobby = this.sim.state === 'intro';
    if (lobby) {
      this.round = (this.round + 1) & 255; // 이전 판의 지연된 상태도 구분
      this.typing.seed = 0;
      this.order = this.order.filter(id => {
        if (this.present(id)) return true;
        this.players.delete(id);
        return false;
      });
      // 바로 재대결해도 다음 HELLO를 기다리지 않고 대기자를 합류시킨다.
      const now = performance.now();
      for (const p of this.waiting.values()) {
        if (this.order.length >= P.MAX_PLAYERS) break;
        if (now - p.seen >= 15000) continue;
        this.players.set(p.id,p); this.order.push(p.id);
      }
      this.waiting.clear();
    } else {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
      this.typing.seed = seed === this.lastSeed ? seed % 0xffffffff + 1 : seed;
      this.lastSeed = this.typing.seed;
    }
    for (const p of this.players.values()) {
      p.seq = p.streak = p.best = 0;
      p.weights = [];
    }
    for (const sp of this.sim.players) sp.raw = sp.localSteps = sp.streak = sp.best = 0;
    if (lobby) this.applyRoster();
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
      if (this.math && (sim.state === 'intro' || sim.state === 'countdown')) {
        for (const p of this.players.values()) p.quiz = startQuiz(p.id);
      }
      if (this.typing && (sim.state === 'intro' || sim.state === 'countdown')) this.resetTyping();
      this.sendT = -Infinity; this.save();
    }
    // 동시 제출은 한 번에 묶어 보낸다. 유실된 경우에도 1초마다 같은 진행 상태를 복구한다.
    if (now - this.sendT >= (this.progressDirty ? 0.15 : 1)) {
      if (this.progressDirty) { this.save(); this.progressDirty = false; this.saveT = now; }
      this.sendT = now; this.broadcast(); this.sendItems();
    }
    else if (this.items && this.items.version !== this.itemV && now - this.itemT >= 0.15) this.sendItems();
    if (now - this.saveT >= 1) { this.saveT = now; this.save(); }
  }
  /** 아이템이 바뀌면 바로, 아니어도 1초마다(놓친 폰이 따라오게) */
  sendItems() {
    const it = this.items; if (!it) return;
    this.itemV = it.version; this.itemT = performance.now() / 1000;
    const list = this.sim.players.map((sp) => ({ id: sp.id, item: it.held(sp.id), gift: it.s(sp.id).gift, flags: it.flags(sp.id) }));
    this.link.publish(P.topicDown(this.code), P.items(this.round, it.on, list, this.tag));
  }
  /** 산타 등장·공격 결과 같은 순간 소식 */
  sendEvent(kind, item, ids) { this.link.publish(P.topicDown(this.code), P.event(this.round, kind, item, ids, this.tag)); }
  setItems(on) {
    if (this.sim.state === 'race' || this.sim.state === 'countdown') return;
    this.itemsOn = on; this.items?.setOn(on); this.save();
  }
  broadcast() {
    const sim = this.sim;
    const stamp = Date.now();
    const list = (sim.sorted || sim.players).map(sp => {
      const entry = { id:sp.id, rank:sp.rank, team:sp.teamIdx, raw:Math.floor(sp.localSteps) };
      if (this.math) {
        const { quiz:q, raw } = this.players.get(sp.id);
        entry.score = entry.raw + sp.stars;
        entry.half = sp.localSteps % 1 !== 0;
        entry.raw = raw;
        Object.assign(entry,{ rank:sp.rank, seq:q.seq, seed:q.seed, streak:q.streak, stars:sp.stars, review:q.review, wait:q.until-stamp });
      } else if (this.typing) {
        const { raw, seq, streak, best } = this.players.get(sp.id);
        Object.assign(entry,{ rank:sp.rank, score:entry.raw, raw, seq, streak, best });
      }
      return entry;
    });
    const tleft = sim.state === 'race' ? sim.timeLeft : sim.state === 'countdown' ? 4 - sim.stateTime : sim.state === 'finish' ? 0 : sim.duration;
    this.link.publish(P.topicDown(this.code), P.state(this.round, STATES[sim.state], tleft, this.teams, this.tag, list, this.math, sim.duration, this.typing, this.choosing && !this.typing));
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

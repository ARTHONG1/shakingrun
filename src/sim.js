import { moveMath, moveTyping } from './mathMove.js';
import { DEFAULT_TIME, feverSeconds } from './timing.js';
import * as THREE from 'three';
import { mulberry32, damp, clamp } from './noise.js';
import { TRACK_WIDTH } from './world/terrain.js';

export const TEAMS = [
  { id: 'blue', label: '1팀', color: '#3d8bff' },
  { id: 'red', label: '2팀', color: '#ff4b5c' },
  { id: 'green', label: '3팀', color: '#2fd27a' },
  { id: 'yellow', label: '4팀', color: '#ffd23f' },
  { id: 'purple', label: '5팀', color: '#b06cff' },
  { id: 'orange', label: '6팀', color: '#ff8a2a' },
  { id: 'pink', label: '7팀', color: '#ff6fcf' },
  { id: 'gray', label: '8팀', color: '#c9d3e0' },
];

const NAMES = ['하늘', '민준', '서연', '도윤', '지우', '하준', '서윤', '은우', '지호', '수아', '예준', '하린', '시우', '지아', '유준', '채원', '주원', '다은', '건우', '소율', '우진', '윤서', '선우', '아린', '현우', '나은', '연우', '예린', '정우', '사랑'];

export const METERS_PER_STEP = 2.1; // 흔들기 1회 = 2.1m
export { METERS_PER_ANSWER, MATH_PACE } from './mathMove.js';
const START_S = 30; // 출발선(아치 바로 앞) 위치

/**
 * 경기 상태와 플레이어 데이터.
 * steps는 네트워크에서 0.5초마다 들어오는 정수 값이고, 화면에는 스프링으로 보간한 거리(dist)를 쓴다.
 */
/** 데모용 가짜 명단 */
export function demoRoster(count, teamCount) {
  return Array.from({ length: count }, (_, i) => ({ id: i + 1, name: NAMES[i % NAMES.length], team: i % teamCount, score: 0 }));
}

export class RaceSim {
  constructor(track, heightFn, roster = [], teamCount = 4, seed = 3) {
    this.track = track;
    this.heightFn = heightFn;
    this.teamCount = teamCount;
    this.teamMode = false;
    this.math = null;
    this.typing = null;
    this.squads = [];
    this.duration = DEFAULT_TIME;
    this.timeLeft = this.duration;
    this.state = 'intro'; // intro → countdown → race → finish
    this.stateTime = 0;
    this.countdown = 3;
    this.fever = false;
    this.online = false; // true면 localSteps를 바깥(교사 방)에서 채운다
    this.rnd = mulberry32(seed);
    this.players = [];
    this.netTimer = 0;
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._r = new THREE.Vector3();
    // 선수가 없을 때 카메라가 볼 자리(출발선 중앙)
    this.ghost = { dist: 0, lat: 0, x: 0, y: 0, z: 0, steps: 0, localSteps: 0, name: '', color: new THREE.Color('#fff') };
    track.sample(START_S, this._p, this._t, this._r);
    Object.assign(this.ghost, { x: this._p.x, y: this._p.y, z: this._p.z });
    this.setRoster(roster, teamCount);
    this.reset();
  }

  /** 명단 교체: id가 같은 선수는 상태를 유지하고, 새 선수는 출발선에 세운다 */
  setRoster(roster, teamCount = this.teamCount) {
    // 타자 경기는 출발 명단 전체를 고정한다. 이탈자의 마지막 점수와 팀 분모도 유지한다.
    if (this.typing && this.state !== 'intro') return;
    this.teamCount = teamCount;
    const old = new Map(this.players.map((p) => [p.id, p]));
    const rnd = this.rnd;
    this.players = roster.map((r, i) => {
      let p = old.get(r.id);
      if (!p) {
        p = {
          id: r.id,
          skin: Math.floor(rnd() * 6),
          steps: 0, // 네트워크 정수 값
          rateEst: 0, // 추정 흔들기 속도(회/초)
          prevSteps: 0, hist: [0],
          localSteps: r.score || 0, // 흔든 횟수(데모는 가짜 입력, 온라인은 교사 방 점수)
          dist: 0, vel: 0, // 화면용 보간 거리(m)·속도(m/s)
          lat: null,
          rate: 1.9 + rnd() * 1.6, // 초당 흔들기(데모)
          burst: rnd() * 10,
          phase: rnd() * 6.28,
          rank: i + 1,
          glow: 0, boost: 0, stars: r.stars ?? 0, starTime: 0, gain: 0, streak: r.streak ?? 0, best: r.best ?? 0,
          x: 0, y: 0, z: 0, yaw: 0, speed: 0, pose: this.state === 'race' ? 'run' : this.state === 'countdown' ? 'ready' : 'idle',
        };
        if (this.state === 'race' || this.state === 'finish') { p.steps = p.prevSteps = Math.floor(p.localSteps); }
      }
      const team = TEAMS[(teamCount === 1 ? i : r.team) % TEAMS.length];
      const lane = i % 8, row = Math.floor(i / 8);
      const fresh = p.lat === null;
      Object.assign(p, {
        name: r.name, num: i + 1, team: team.id, teamIdx: r.team % TEAMS.length, color: new THREE.Color(team.color), pulling: this.teamMode,
        lane0: ((lane + 0.5) / 8 - 0.5) * (TRACK_WIDTH - 2.4), row,
      });
      if (fresh) {
        p.lat = p.lane0;
        if (this.state === 'race' || this.state === 'finish') {
          if (this.math) this.pointMove(p, p.steps + p.stars, 0, true);
          else p.dist = p.steps * METERS_PER_STEP - row * 2.2;
        }
      }
      if (this.state === 'intro') { p.dist = -row * 2.2; p.rank = i + 1; }
      return p;
    });
    this.rows = Math.ceil(this.players.length / 8);
    this.sorted = [...this.players];
    this.rosterVersion = (this.rosterVersion || 0) + 1;
    const prev = this.squads;
    this.squads = [];
    if (this.teamMode) {
      for (let i = 0; i < teamCount; i++) {
        const members = this.players.filter(p => p.teamIdx === i);
        if (!members.length) continue;
        const s = prev.find(q => q.teamIdx === i) || { teamIdx: i, team: TEAMS[i].id,
          name: TEAMS[i].label, color: members[0].color, dist: 0, speed: 0, rank: 1 };
        s.members = members;
        s.lat = (i - (teamCount - 1) / 2) * Math.min(4.8, (TRACK_WIDTH - 1) / teamCount);
        s.length = 3.6 + Math.floor((members.length - 1) / 2) * 1.85;
        this.squads.push(s);
      }
      this.pull(0, this.state === 'intro');
    } else this.layout(0);
  }

  /** 새로고침 복구: 진행 중이던 경기 상태와 경과 시간으로 되돌린다 */
  resume(state, elapsed) {
    this.state = state;
    this.stateTime = elapsed;
    if (state === 'countdown') this.countdown = 3 - Math.floor(elapsed);
    if (state === 'race') this.updateClock();
    if (state === 'finish') this.timeLeft = 0;
    for (const p of this.players) {
      p.steps = p.prevSteps = Math.floor(p.localSteps);
      p.hist = [p.steps];
      p.dist = (state === 'countdown' ? 0 : p.steps * METERS_PER_STEP) - p.row * 2.2;
      p.pose = state === 'race' ? 'run' : state === 'countdown' ? 'ready' : 'idle';
    }
    if (state === 'finish') this.finalRanking = [...this.players].sort((a, b) => b.steps - a.steps);
    if (this.teamMode) this.pull(0, true);
    else if (this.math || this.typing) this.pointRun(0, true);
    else this.layout(0);
  }

  reset() {
    this.state = 'intro';
    this.stateTime = 0;
    this.timeLeft = this.duration;
    this.fever = false;
    this.finalRanking = null;
    for (const p of this.players) {
      p.steps = 0; p.localSteps = 0; p.rateEst = 0; p.prevSteps = 0; p.hist = [0]; p.dist = -p.row * 2.2; p.vel = 0;
      p.lat = p.lane0; p.pose = 'idle'; p.rank = p.num; p.glow = 0;
      p.gain = p.stars = p.starTime = p.boost = p.streak = p.best = p.speed = 0;
    }
    if (this.teamMode) this.pull(0, true);
    else this.layout(0);
  }

  startCountdown() {
    if (this.state !== 'intro' || !this.players.length || (this.teamMode && this.squads.length < 2)) return;
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdown = 3;
    for (const p of this.players) p.pose = 'ready';
  }

  get leader() {
    let b = this.players[0] || this.ghost;
    for (const p of this.players) if (p.dist > b.dist) b = p;
    return b;
  }

  sCenter(p) { return START_S + p.dist; }

  updateClock() {
    this.timeLeft = Math.max(0, this.duration - this.stateTime);
    this.fever = !this.math && !this.typing && !this.teamMode && this.timeLeft <= feverSeconds(this.duration);
  }

  // 이동 보간은 짧게 제한하되 수업 시간은 느린 화면이나 탭 전환 때문에 늘어나지 않는다.
  update(dt, elapsed = dt) {
    this.stateTime += elapsed;
    if (this.state === 'countdown') {
      const c = 3 - Math.floor(this.stateTime);
      if (c !== this.countdown) this.countdown = c;
      if (this.stateTime >= 4) {
        this.state = 'race';
        // 출발 프레임은 출발선에 둔다. 긴 렌더링 중단으로 건너뛴 구간만 따라잡는다.
        this.stateTime = this.stateTime - 4 > dt ? this.stateTime - 4 : 0;
        for (const p of this.players) p.pose = 'run';
      }
    }
    if (this.state === 'race') {
      this.updateClock();
      if (!this.online && !this.math && !this.typing) this.fakeInput(dt);
      if (this.timeLeft <= 0) {
        this.state = 'finish';
        this.stateTime -= this.duration;
        if (!this.typing) {
          for (const p of this.players) { p.prevSteps = p.steps; p.steps = Math.floor(p.localSteps); }
          this.finalRanking = [...this.players].sort((a, b) => b.steps - a.steps);
        }
      }
    } else if (!this.typing && this.state === 'finish') {
      // 늦게 도착한 마지막 흔들기(최대 1.5초)까지 반영한 뒤 순위를 확정한다
      if (this.stateTime < 1.5) this.finalRanking = [...this.players].sort((a, b) => Math.floor(b.localSteps) - Math.floor(a.localSteps));
    }

    if (this.typing) {
      for (const p of this.players) {
        p.best = Math.max(p.best, p.streak);
        p.boost = p.starTime = p.stars = 0; // 수학 전용 이펙트·별 보너스는 쓰지 않는다.
      }
      return this.teamMode ? this.pull(dt) : this.pointRun(dt);
    }
    if (this.math) {
      for (const p of this.players) {
        p.boost = Math.max(0, p.boost - dt * 0.85);
        p.starTime = Math.max(0, p.starTime - dt);
      }
      if (!this.teamMode) return this.pointRun(dt);
    }
    if (this.teamMode) return this.pull(dt);

    // 0.5초마다 네트워크 동기화가 일어나는 것을 흉내
    this.netTimer += dt;
    if (this.netTimer >= 0.5) {
      this.netTimer = 0;
      for (const p of this.players) {
        const ns = Math.floor(p.localSteps);
        // 최근 2초 이동창으로 흔들기 속도(회/초)를 추정
        p.hist.push(ns); if (p.hist.length > 4) p.hist.shift(); // 최근 2초
        p.rateEst = (ns - p.hist[0]) / Math.max(0.5, (p.hist.length - 1) * 0.5);
        p.prevSteps = p.steps;
        p.steps = ns;
      }
    }

    // 계단식으로 들어오는 steps를 부드러운 거리로 바꾼다
    for (const p of this.players) {
      const racing = this.state === 'race';
      // 0.5초 지연 보간: 직전 값 → 최신 값 사이를 선형으로 따라간다(끊김 없음)
      const k = Math.min(1, this.netTimer / 0.5);
      const target = (p.prevSteps + (p.steps - p.prevSteps) * k) * METERS_PER_STEP - p.row * 2.2;
      const base = racing ? p.rateEst * METERS_PER_STEP : 0;
      const want = base + clamp((target - p.dist) * 0.9, -3, 3);
      const maxV = racing || this.state === 'finish' ? 18 : 0;
      p.vel += (clamp(want, 0, maxV) - p.vel) * damp(this.state === 'finish' ? 1.5 : 3, dt);
      if (this.state !== 'race' && this.state !== 'finish') p.vel = 0;
      p.dist += p.vel * dt;
      p.speed = p.vel;
      p.glow = Math.max(0, p.glow - dt);
    }

    // 순위
    const sorted = [...this.players].sort((a, b) => b.dist - a.dist);
    if (this.state === 'finish' && this.finalRanking) {
      // 결과 발표 순위는 흔든 횟수 기준(화면 거리와 다를 수 있는 마지막 순간 보정)
      sorted.sort((a, b) => Math.floor(b.localSteps) - Math.floor(a.localSteps) || b.dist - a.dist);
    }
    sorted.forEach((p, i) => {
      if (this.state === 'race' && i < p.rank - 1 && i < 3) p.glow = 1; // 상위권 진입 시 링 반짝
      p.rank = this.state === 'finish' && i && Math.floor(sorted[i-1].localSteps) === Math.floor(p.localSteps)
        ? sorted[i-1].rank : i + 1;
    });
    this.sorted = sorted;
    if (this.state === 'finish') this.finalRanking = sorted;

    if (this.state === 'finish' && this.finalRanking) {
      const winner = this.finalRanking[0];
      for (const p of this.players) {
        if (p.vel < 0.4) p.pose = p === winner || p.rank <= 3 ? 'win' : 'idle';
      }
    }
    this.layout(dt);
  }

  // 경과 시간으로 공통 거리를 정하고, 타자 점수 또는 수학 정답·황금별로 번 거리만 따로 가속한다.
  // 재접속 시 누적 지점에 바로 배치하고 종료 후에는 남은 가속만 마무리한다.
  pointMove(obj, points, dt, snap) {
    const racing = this.state === 'race';
    const elapsed = racing ? this.stateTime : this.state === 'finish' ? this.duration : 0;
    if (this.typing) moveTyping(obj, points, dt, snap, elapsed, racing);
    else moveMath(obj, points, dt, snap, elapsed, racing, this.teamMode);
  }

  pointRun(dt, snap = false) {
    const racing = this.state === 'race', finished = this.state === 'finish';
    for (const p of this.players) {
      p.steps = this.typing ? p.localSteps : p.localSteps + p.stars;
      this.pointMove(p, p.steps, dt, snap);
      if (racing) p.pose = 'run';
      p.glow = p.boost;
    }
    this.sorted.sort((a,b) => b.steps-a.steps || (this.typing ? 0 : b.dist-a.dist) || a.num-b.num);
    this.sorted.forEach((p,i,list) => {
      p.rank = list[i-1]?.steps === p.steps ? list[i-1].rank : i+1;
      if (finished && p.speed < 0.4) p.pose = p.rank <= (this.typing ? 1 : 3) ? 'win' : 'idle';
    });
    if (finished) this.finalRanking = this.sorted;
    this.layout(dt);
  }

  /** 가짜 학생 입력: 개인별 리듬 + 지침/분발 + 피버 */
  fakeInput(dt) {
    const t = this.stateTime;
    for (const p of this.players) {
      const surge = 0.75 + 0.35 * Math.sin(t * 0.35 + p.burst) + 0.15 * Math.sin(t * 1.3 + p.burst * 2);
      let r = p.rate * surge * (this.fever ? 1.35 : 1);
      if (this.fever) r *= 2; // 피버 타임 2배
      p.localSteps += r * dt * (this.multOf ? this.multOf(p) : 1); // 아이템 효과(썰매·별·느림)
    }
  }

  pull(dt, snap = false) {
    // 전체 참가 규모에 맞춰 화면상 보폭만 조정한다. 전 팀 공통이며 출발 후엔 고정한다.
    if (!this.math && !this.typing && this.state === 'intro') this.sledScale = METERS_PER_STEP / Math.max(1, this.players.length / Math.max(1, this.squads.length));
    for (const s of this.squads) {
      let sum = 0, stars = 0;
      for (const p of s.members) {
        p.steps = this.typing ? p.localSteps : Math.floor(p.localSteps) + p.stars;
        sum += p.steps; stars += p.stars;
      }
      // 반올림은 표시할 때만 한다. 1/3과 3/10은 같은 등수가 아니다.
      s.localSteps = this.typing ? sum / s.members.length : sum;
      s.stars = this.typing ? 0 : stars;
      if (this.math || this.typing) this.pointMove(s, s.localSteps, dt, snap);
      else {
        const target = sum * this.sledScale;
        if (snap) { s.dist = target; s.speed = 0; }
        const gap = target - s.dist;
        s.speed += (Math.max(0, gap * 2.4) - s.speed) * damp(5, dt);
        s.dist = Math.min(target, s.dist + s.speed * dt);
      }
      this.place(s, s.dist, s.lat);
    }
    this.squads.sort((a,b) => b.localSteps - a.localSteps || a.teamIdx - b.teamIdx);
    for (let i = 0; i < this.squads.length; i++) {
      const s = this.squads[i], prev = this.squads[i - 1];
      s.rank = prev?.localSteps === s.localSteps ? prev.rank : i + 1;
      const span = Math.min(0.65, 3.6 / this.teamCount);
      for (let j = 0; j < s.members.length; j++) {
        const p = s.members[j];
        const side = j % 2 ? 1 : j === s.members.length - 1 ? 0 : -1;
        p.rank = s.rank; p.speed = p.vel = s.speed; p.dist = s.dist;
        if ((this.math || this.typing) && this.state === 'race') p.pose = 'run';
        p.lat = s.lat + side * span;
        this.place(p, s.dist + 3.6 + Math.floor(j / 2) * 1.85, p.lat);
        if (this.state === 'finish' && p.speed < 0.4) p.pose = s.rank === 1 ? 'win' : 'idle';
        if (p.speed > 0.1) p.phase += (1.4 + Math.min(p.speed, 15) * 0.17) * Math.PI * dt;
      }
    }
    // 동점 팀도 썰매 순서대로 묶어 아이템 대상과 결과 화면의 순서를 일치시킨다.
    this.sorted.sort((a,b) => a.rank - b.rank || a.teamIdx - b.teamIdx || a.num - b.num);
    if (this.state === 'finish') this.finalRanking = this.sorted;
  }

  place(obj, distance, lateral) {
    const { _p, _t, _r } = this;
    this.track.sample(START_S + distance, _p, _t, _r);
    obj.x = _p.x + _r.x * lateral; obj.y = _p.y; obj.z = _p.z + _r.z * lateral;
    obj.yaw = Math.atan2(_t.x, _t.z);
  }

  /** 거리·차선 → 월드 좌표 */
  layout(dt) {
    const { track, _p, _t, _r } = this;
    // 바로 앞 사람을 피해 옆으로 비켜서는 간단한 차선 이동
    for (const p of this.players) {
      let push = 0;
      if (this.state === 'race') {
        for (const q of this.players) {
          if (q === p) continue;
          const ds = q.dist - p.dist;
          if (ds > 0 && ds < 2.2) {
            const dl = p.lat - q.lat;
            if (Math.abs(dl) < 0.9) push += (dl >= 0 ? 1 : -1) * (0.9 - Math.abs(dl)) * 2.5;
          }
        }
      }
      const home = p.lane0 * (this.state === 'race' ? 0.7 : 1);
      p.lat += (push + (home - p.lat) * 0.25) * Math.min(dt, 0.05) * 2;
      p.lat = clamp(p.lat, -TRACK_WIDTH / 2 + 0.8, TRACK_WIDTH / 2 - 0.8);

      track.sample(this.sCenter(p), _p, _t, _r);
      p.x = _p.x + _r.x * p.lat;
      p.z = _p.z + _r.z * p.lat;
      p.y = _p.y + 0.0; // 경주로 표면 높이(중심선 기준)
      const targetYaw = Math.atan2(_t.x, _t.z);
      if (p.pose === 'win' && this.state === 'finish') {
        p.yaw += dt * 1.2; // 제자리에서 빙글
      } else {
        let d = targetYaw - p.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        p.yaw += d * (dt > 0 ? damp(8, dt) : 1);
      }
      // 보폭 주기: 속도에 비례
      const cadence = p.speed > 0.1 ? 1.4 + Math.min(p.speed, 18) * 0.17 : 0;
      p.phase += cadence * Math.PI * 2 * dt * 0.5;
    }
  }
}

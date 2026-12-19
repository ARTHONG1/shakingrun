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
const START_S = 30; // 출발선(아치 바로 앞) 위치

/**
 * 경기 상태와 플레이어 데이터.
 * steps는 네트워크에서 0.5초마다 들어오는 정수 값이고, 화면에는 스프링으로 보간한 거리(dist)를 쓴다.
 */
export class RaceSim {
  constructor(track, heightFn, count = 24, teamCount = 4, seed = 3) {
    this.track = track;
    this.heightFn = heightFn;
    this.teamCount = teamCount;
    this.duration = 60;
    this.timeLeft = this.duration;
    this.state = 'intro'; // intro → countdown → race → finish
    this.stateTime = 0;
    this.countdown = 3;
    this.fever = false;
    const rnd = (this.rnd = mulberry32(seed));
    this.players = [];
    const rows = Math.ceil(count / 8);
    for (let i = 0; i < count; i++) {
      const team = TEAMS[i % teamCount];
      const lane = i % 8, row = Math.floor(i / 8);
      this.players.push({
        id: 'p' + i,
        name: NAMES[i % NAMES.length],
        num: i + 1,
        team: team.id,
        color: new THREE.Color(team.color),
        skin: Math.floor(rnd() * 6),
        steps: 0, // 네트워크 정수 값
        rateEst: 0, // 추정 흔들기 속도(회/초)
        prevSteps: 0, hist: [0],
        localSteps: 0, // 가짜 입력용(학생 기기 내부)
        dist: 0, vel: 0, // 화면용 보간 거리(m)·속도(m/s)
        lane0: ((lane + 0.5) / 8 - 0.5) * (TRACK_WIDTH - 2.4),
        lat: 0,
        row,
        rate: 1.9 + rnd() * 1.6, // 초당 흔들기
        burst: rnd() * 10,
        phase: rnd() * 6.28,
        rank: i + 1,
        glow: 0,
        // 렌더러에 넘길 값
        x: 0, y: 0, z: 0, yaw: 0, speed: 0, pose: 'idle',
      });
    }
    this.rows = rows;
    this.netTimer = 0;
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._r = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.state = 'intro';
    this.stateTime = 0;
    this.timeLeft = this.duration;
    this.fever = false;
    for (const p of this.players) {
      p.steps = 0; p.localSteps = 0; p.rateEst = 0; p.prevSteps = 0; p.hist = [0]; p.dist = -p.row * 2.2; p.vel = 0;
      p.lat = p.lane0; p.pose = 'idle'; p.rank = p.num; p.glow = 0;
    }
    this.layout(0);
  }

  startCountdown() {
    if (this.state !== 'intro') return;
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdown = 3;
    for (const p of this.players) p.pose = 'ready';
  }

  get leader() {
    let b = this.players[0];
    for (const p of this.players) if (p.dist > b.dist) b = p;
    return b;
  }

  sCenter(p) { return START_S + p.dist; }

  update(dt) {
    this.stateTime += dt;
    if (this.state === 'countdown') {
      const c = 3 - Math.floor(this.stateTime);
      if (c !== this.countdown) this.countdown = c;
      if (this.stateTime >= 4) {
        this.state = 'race';
        this.stateTime = 0;
        for (const p of this.players) p.pose = 'run';
      }
    } else if (this.state === 'race') {
      this.timeLeft = Math.max(0, this.duration - this.stateTime);
      this.fever = this.timeLeft <= 10;
      this.fakeInput(dt);
      if (this.timeLeft <= 0) {
        this.state = 'finish';
        this.stateTime = 0;
        for (const p of this.players) { p.prevSteps = p.steps; p.steps = Math.floor(p.localSteps); }
        this.finalRanking = [...this.players].sort((a, b) => b.steps - a.steps);
      }
    } else if (this.state === 'finish') {
      // 마지막 값으로 수렴한 뒤 우승자는 세리머니
    }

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
    sorted.forEach((p, i) => {
      if (this.state === 'race' && i < p.rank - 1 && i < 3) p.glow = 1; // 상위권 진입 시 링 반짝
      p.rank = i + 1;
    });
    this.sorted = sorted;

    if (this.state === 'finish') {
      const winner = this.finalRanking[0];
      for (const p of this.players) {
        if (p.vel < 0.4) p.pose = p === winner || p.rank <= 3 ? 'win' : 'idle';
      }
    }
    this.layout(dt);
  }

  /** 가짜 학생 입력: 개인별 리듬 + 지침/분발 + 피버 */
  fakeInput(dt) {
    const t = this.stateTime;
    for (const p of this.players) {
      const surge = 0.75 + 0.35 * Math.sin(t * 0.35 + p.burst) + 0.15 * Math.sin(t * 1.3 + p.burst * 2);
      let r = p.rate * surge * (this.fever ? 1.35 : 1);
      if (this.fever) r *= 2; // 피버 타임 2배
      p.localSteps += r * dt;
    }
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
      const cadence = p.speed > 0.1 ? 1.4 + p.speed * 0.17 : 0;
      p.phase += cadence * Math.PI * 2 * dt * 0.5;
    }
  }
}

import * as THREE from 'three';
import { damp, clamp, lerp, smoothstep } from './noise.js';
import { Coverage, distance } from './coverage.js';
import { SUN_DIR } from './world/atmosphere.js';

// 트랙 오른쪽 벡터 r 기준, 해가 있는 쪽(+1/-1). 카메라를 그쪽에 두면 선수가 순광으로 보인다.
const sunSide = (r) => (r.x * SUN_DIR.x + r.z * SUN_DIR.z >= 0 ? 1 : -1);

// 드론 카메라 감독. 샷마다 '목표 위치·시선'을 계산하고, 카메라는 관성 있게 따라간다.
export const SHOTS = {
  orbit: '드론 오프닝',
  chase: '추격 드론',
  side: '측면 트래킹',
  fpv: 'FPV 레이싱 드론',
  top: '상공 탑뷰',
  front: '선두 정면',
  crane: '크레인 스윕',
  duel: '선두 추월',
  parallel: '친구와 나란히',
  snow: '눈밭 질주',
  shoulder: '어깨너머 추격',
  relay: '별빛 릴레이',
  boost: '정답 가속',
  sled: '선물 썰매 투어',
  sweep: '설원 지그재그',
  arch: '아치 통과',
  watch: '선수 따라가기',
  winner: '우승자 오빗',
  santa: '🎅 산타 썰매',
  focus: '❄️ 명중 클로즈업',
};
export const SHOT_KEYS = ['orbit', 'chase', 'side', 'fpv', 'top', 'front', 'crane'];

const SOLO = ['parallel', 'side', 'shoulder', 'snow', 'sweep', 'fpv'];
const TEAM = ['sled', 'parallel', 'side', 'shoulder', 'sled', 'sweep', 'snow'];
const CALM = ['parallel', 'side', 'shoulder', 'sweep'];

export class CameraDirector {
  constructor(camera, sim, heightFn) {
    this.cam = camera;
    this.sim = sim;
    this.h = heightFn;
    this.shot = 'orbit';
    this.shotTime = 0;
    this.auto = true;
    this.pos = new THREE.Vector3(0, 80, 0);
    this.look = new THREE.Vector3();
    this.featured = [];
    this.resetCoverage();
    this.reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.roll = 0;
    this.fov = 50;
    this.rush = 0;
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._tp = new THREE.Vector3(); this._tl = new THREE.Vector3(); this._c = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this.onCut = null;
    this.cutTo('orbit', true);
  }

  resetCoverage() {
    this.coverage = new Coverage();
    this.state = this.hold = this.lastLeader = this.motionAnchor = this.teamFocus = null;
    this.group = [];
    this.featured.length = 0;
    this.lastEvent = -Infinity;
    this.eventCut = this.finale = false;
    this.cycle = 0;
    this.snap = true;
  }

  cutTo(shot, snap = false) {
    if (shot !== this.shot || snap) {
      this.group = [];
      this.featured.length = 0;
      this.shot = shot;
      this.shotTime = 0;
      // 서로 먼 카메라 사이를 보간하면 숲과 선수 사이를 관통한다. 관성은 한 컷 안에서만.
      this.snap = true;
      this.onCut?.(shot);
    }
  }

  manual(shot) {
    this.auto = false;
    this.hold = null;
    this.eventCut = false;
    this.cutTo(shot, true);
  }

  frame(shot, group, duration, event = false) {
    this.cutTo(shot, true);
    this.group = group;
    this.teamMode = this.sim.teamMode;
    this.teamIdx = group[0].teamIdx;
    this.finale = false;
    this.coverage.cut(group, this.sim.teamMode);
    if (shot === 'arch') {
      const length = this.sim.track.length;
      this.archAt = Math.ceil(this.sim.sCenter(group[0]) / length) * length;
    }
    this.duration = duration;
    this.eventCut = event;
    if (event) this.lastEvent = this.sim.stateTime;
  }

  watch(runner) {
    const sim = this.sim;
    if (sim.state !== 'race') return;
    // 팀 버튼은 해당 썰매의 덜 나온 견인 주자부터 보여 준다.
    const squad = sim.teamMode && sim.squads.find(s => s === runner);
    if (!squad && !sim.players.includes(runner)) return;
    this.auto = true;
    const group = squad ? this.coverage.select(sim, p => squad.members.includes(p)) : [runner];
    this.hold = { shot: 'watch', t: 6 };
    this.frame(squad ? 'sled' : 'watch', group, 6);
  }

  // 아이템 폭주 중에도 일반 컷 하나는 끝까지 보장한다.
  allowItem() {
    const s = this.sim;
    return this.auto && s.state === 'race' && !this.hold && s.stateTime >= 4.5 && s.timeLeft > 3.6 &&
      (!this.group.length || (!this.eventCut && this.shotTime >= 2.8 && s.stateTime - this.lastEvent >= 12 &&
        this.coverage.missing(s.players) * 3.8 < s.timeLeft - 10));
  }

  special(kind, sec) {
    if (!this.allowItem() && !(this.auto && !this.hold && this.sim.state === 'race' &&
        this.shot === 'duel' && this.sim.timeLeft > 10)) return;
    this.hold = { shot: kind, t: Math.min(sec, 5.4) };
    this.cutTo(kind, true);
    this.lastEvent = this.sim.stateTime;
    this.eventCut = true;
  }

  focusOn(p, sec) {
    if (!this.allowItem() || !this.sim.players.includes(p)) return;
    this.hold = { shot: 'focus', t: sec };
    this.frame('focus', [p], sec, true);
  }

  /** 상위권 무리의 중심과 진행 방향 */
  pack(out, n = 5) {
    const s = this.sim.teamMode ? this.sim.squads : this.sim.sorted || this.sim.players;
    out.set(0, 0, 0);
    let k = 0;
    for (let i = 0; i < Math.min(n, s.length); i++) {
      // 독주하는 선수가 있을 때 뒤쪽 무리와의 빈 눈밭을 비추지 않는다.
      if (Math.abs(s[0].dist - s[i].dist) > 22) continue;
      out.x += s[i].x; out.y += s[i].y; out.z += s[i].z; k++;
    }
    if (!k) { const g = this.sim.ghost; return out.set(g.x, g.y, g.z); }
    return out.multiplyScalar(1 / k);
  }

  autoDirect() {
    const { sim: s, coverage: c } = this;
    const { state, stateTime: t, timeLeft: left } = s;
    const order = s.teamMode ? s.squads : s.sorted;
    const [lead, second] = order, previous = this.lastLeader;
    this.lastLeader = lead;
    if (this.hold) return;
    if (state === 'intro' || state === 'countdown') return this.cutTo(state === 'intro' ? 'orbit' : 'crane');
    if (state === 'finish') {
      return this.cutTo(t < 1.5 ? 'front' : 'winner', this.group.length > 0);
    }
    if (t < 4.5 || !lead) return this.cutTo('chase');
    if (left <= 3.6) {
      if (s.teamMode) return this.cutTo('front');
      // 1위가 바뀌어도 접전이면 한 컷 안에서 따라간다. 멀면 컷으로 전환.
      const top = order.slice(0,3).filter(p => distance(lead, p) < 9);
      if (this.shot !== 'front' || !this.group.includes(lead) || distance(lead, this.group[0]) > 4) this.frame('front', top, 4);
      return;
    }
    const pass = second && previous === second && Math.abs(lead.dist - second.dist) < 3 &&
      t - this.lastEvent > 12 && this.shotTime > 2.8 && !this.eventCut && left > 14;
    if (this.shot === 'chase' && this.shotTime < 4.5 && !pass && left > 10) return;
    if (this.group.length && this.shotTime < this.duration && !pass && left > 10) return;
    const missing = c.missing(s.players);
    if (left <= 10 && (!missing || left <= 6.2) && s.duration > 30) {
      if (this.finale && this.group.length) return;
      const chaser = second && lead.dist - second.dist > 12 ? second : lead;
      const group = s.teamMode ? c.select(s, p => chaser.members.includes(p)) : c.select(s, null, chaser);
      this.frame(this.reduced ? 'shoulder' : 'fpv', group, 7);
      this.finale = true;
      return;
    }
    // 한 명씩 떨어져 있으면 시간을 더 남긴다. 밀릴 때는 이벤트보다 미등장자 우선.
    const urgent = missing * 4.1 >= left - 10;
    if (pass && !urgent && !s.teamMode) return this.frame('duel', [lead, second], 3.6, true);
    if (this.group.length && this.shotTime < this.duration) return;
    const allow = !urgent && !this.eventCut && t - this.lastEvent > 12 && left > 14 && this.cycle > 0;
    if (allow && s.math) {
      const star = p => p.starTime > 0, boost = p => p.boost > 0.3;
      const event = s.players.some(star) ? star : s.players.some(boost) ? boost : null;
      if (event) return this.frame(event === star ? 'relay' : 'boost', c.select(s, event), 3.6, true);
    }
    const group = c.select(s);
    const sequence = this.reduced ? CALM : s.teamMode ? TEAM : SOLO;
    let shot = sequence[this.cycle++ % sequence.length];
    const untilArch = s.track.length - s.sCenter(group[0]) % s.track.length;
    if (!this.reduced && !s.teamMode && untilArch < 12 && untilArch > 2 && group[0].speed > 2 && group[0].speed < 10) shot = 'arch';
    if (s.duration <= 30 && s.players.length > 8) shot = ['parallel', 'sweep', 'side'][(this.cycle-1)%3];
    const duration = s.duration <= 30 ? 4 : urgent ? 3.5 : missing ? 4.3 : 5.4;
    this.frame(shot, group, duration);
  }

  // 한 컷 안에서만 이동한다. 견인 줄, 수학 가속 모두 주인공 기준의 상대 좌표로 추적.
  compose() {
    const { sim, group, _tp: eye, _tl: look, _r: right, _t: forward, _c: center } = this;
    const p = group[0], T = this.shotTime;
    const k = this.reduced ? 0.5 : smoothstep(0, this.duration, T);
    forward.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    right.set(-forward.z, 0, forward.x);
    if (this.snap) {
      // 바깥쪽 선수는 주로 안쪽에서 찍어 나무와 난간을 피한다.
      this.side = Math.abs(p.lat) > 2 ? -Math.sign(p.lat) : sunSide(right);
      this.reframe = false;
      this.blocked = 0;
    }
    center.set(p.x, p.y + 1.15, p.z);
    const range = this.shot === 'duel' ? 15 : this.shot === 'front' ? 9 : 6;
    let weight = 1;
    for (let i = 1; i < group.length; i++) {
      const q = group[i], w = 1 - smoothstep(range-1, range+3, distance(p,q));
      center.x += w*q.x; center.y += w*(q.y + 1.15); center.z += w*q.z; weight += w;
    }
    center.divideScalar(weight);
    look.set(p.x, p.y + 1.15, p.z).lerp(center, 0.85);
    let span = 0;
    for (const q of group) {
      const w = 1 - smoothstep(range, range+3, distance(p,q));
      span = Math.max(span, w * distance(q,look));
    }
    // 거리와 화각을 함께 맞춘다. 동료가 멀어져도 눈밭 가운데를 따라가지 않는다.
    let along = 0.96, across = 0.26 - 0.4*k, rise = 0.38, zoom = 0;
    switch (this.shot) {
      case 'side': along = k - 0.45; across = 1; rise = 0.36; break;
      case 'watch': case 'focus': along = 0.58 + k*0.35; across = 0.8 - k*0.4; rise = 0.32; break;
      case 'snow': case 'boost': {
        const climb = this.reduced ? 1 : smoothstep(0.6, 2.2, T);
        along = 0.18 + k*0.5; across = 0.95; rise = 0.01 + 0.41*climb;
        look.y -= 0.38*(1-climb); break;
      }
      case 'shoulder': case 'fpv': case 'relay':
        along = -1; across = 0.55 - k*0.28; rise = 0.28 + 0.27*k;
        look.addScaledVector(forward, 0.65); zoom = 0.8 - k; break;
      case 'sweep': along = -0.7; across = this.reduced ? 0.4 : Math.sin(T*0.85); rise = 1.1 - k*0.45;
        zoom = 6 * (1-k); break;
      case 'arch': along = clamp((sim.track.length - sim.sCenter(p)%sim.track.length)/7,0,1);
        if (this.reduced || sim.sCenter(p) >= this.archAt) along = 0;
        across = 1; break;
      case 'duel': case 'front': along = 1; across = (0.42 - k*0.64); rise = 0.42 - k*0.14; zoom = 1-k; break;
      case 'sled': {
        const sled = sim.squads.find(s => s.teamIdx === p.teamIdx);
        const intro = this.reduced ? 0 : 1 - smoothstep(0, 1, T);
        const wide = this.reduced ? 0 : smoothstep(this.duration - 1.3, this.duration, T);
        // 썰매에서 줄을 따라 선택한 두 줄로 올라간 후 전경으로 빠진다.
        look.lerp(center.set(sled.x, sled.y+1, sled.z), intro);
        look.addScaledVector(forward, -1 + 2*k);
        center.addScaledVector(forward, sled.length * 0.5);
        look.lerp(center, wide);
        along = -0.42 + 0.8*k; across = 1; rise = 0.48 + 0.35*wide; zoom = (3 + sled.length*0.42)*wide;
        break;
      }
    }
    if (this.reframe) { rise = 0.88; along = 0.76; across = 0.63; zoom = 0; }
    const radius = (6.5 + Math.max(0,span-1)*1.65 + zoom) / Math.hypot(along, across, rise);
    eye.copy(look).addScaledVector(forward, along*radius).addScaledVector(right, this.side*across*radius);
    eye.y += rise*radius;
    // 캔디 지팡이와 아치 기둥은 중심에서 ±10m. 근접 컷은 항상 안쪽에 둔다.
    const lateral = p.lat + (eye.x-p.x)*right.x + (eye.z-p.z)*right.z;
    eye.addScaledVector(right, clamp(lateral,-8.2,8.2)-lateral);
    if (this.shot === 'arch' && !this.reduced) {
      // 실제 아치 안쪽에서 기다렸다가 주자가 지나갈 때 트래킹으로 전환한다.
      sim.track.sample(this.archAt, center, null, right);
      center.addScaledVector(right, this.side*7.8);
      center.y += 4.1;
      eye.lerp(center, smoothstep(-3, 2, this.archAt - sim.sCenter(p)));
    }
  }

  update(dt, time) {
    const s = this.sim;
    if (s.state === 'race' && (this.state !== 'race' || s.stateTime < this.elapsed - 0.5)) {
      this.coverage.begin(s.players);
      this.lastEvent = -Infinity;
      this.lastLeader = null;
      this.finale = this.eventCut = false;
      this.cycle = 0;
      if (this.state === 'race') { this.hold = null; this.group = []; this.snap = true; }
    }
    this.state = s.state;
    this.elapsed = s.stateTime;
    this.shotTime += dt;
    const invalid = this.group.length && (s.teamMode !== this.teamMode ||
      this.group.some(p => !s.players.includes(p) || (s.teamMode && p.teamIdx !== this.teamIdx)));
    if (invalid || (this.hold &&
        ((this.hold.t -= dt) <= 0 || !this.auto || s.state !== 'race' || (s.timeLeft <= 3.6 && this.hold.shot !== 'watch')))) {
      this.hold = null;
      this.group = [];
      this.finale = false;
      this.shotTime = 99;
    }
    if (this.auto) this.autoDirect();
    if (!this.auto && !SHOT_KEYS.includes(this.shot)) this.manual('chase');
    if (!this.group.length) this.featured.length = 0;
    const { sim, _p, _t, _r, _tp, _tl, _c } = this;
    const T = this.shotTime;
    let follow = 3.0, lookFollow = 6.0, targetRoll = 0, fov = 50;
    const leader = this.group[0] || (sim.teamMode ? sim.squads[0] : sim.sorted?.[0]) || sim.ghost;
    const track = sim.track;
    const s0 = sim.sCenter(leader);
    const speed = smoothstep(1, 15, leader.speed || 0);
    const motion = this.reduced ? 0 : 1;
    // 수학 정답이 몰리면 한 프레임에도 수 m 이동한다. 카메라 오프셋에만 관성을 준다.
    if (sim.math || this.group.length) {
      if (this.motionAnchor === leader) {
        const dx = leader.x-this.mx, dy = leader.y-this.my, dz = leader.z-this.mz;
        for (const v of [this.pos,this.look]) { v.x+=dx; v.y+=dy; v.z+=dz; }
      } else this.snap = true;
      this.motionAnchor = leader;
      this.mx = leader.x; this.my = leader.y; this.mz = leader.z;
    }
    track.sample(s0, _p, _t, _r);
    track.sample(s0+14, null, this._f);
    const bend = clamp(this._f.dot(_r)*0.44,-0.14,0.14);
    if (this.snap) this.side = sunSide(_r); // 한 컷 안에서는 촬영 방향 고정
    const side = this.side;
    const sprint = sim.state === 'race' && sim.fever;
    this.rush = motion * speed * (this.shot === 'fpv' ? 1 : this.shot === 'chase' ? 0.6 : 0);

    if (this.group.length) {
      this.compose();
      follow = 7; lookFollow = 11; fov = 48;
      if (this.shot === 'fpv') targetRoll = bend * 0.4;
    } else if (sim.teamMode && sim.squads.length) {
      // 썰매와 견인 대열의 중간을 겨냥한다. 먼 팀을 한 컷에 우겨 넣지 않는다.
      const len = Math.min(leader.length, 14), a = T * motion;
      const group = ['chase','crane','top','orbit'].includes(this.shot);
      const width = Math.min(1, (sim.squads.length - 1) / 3);
      if (group) {
        this.pack(_tl, 8);
        if (sim.state === 'race') _tl.lerp(_c.set(leader.x, leader.y, leader.z), sim.math ? 0.8 : 0.45);
      } else {
        // 선두가 바뀐 근접 컷에서는 다른 대열을 가로질러 이동하지 않는다.
        if (this.teamFocus !== leader) this.snap = true;
        _tl.set(leader.x, leader.y, leader.z);
      }
      this.teamFocus = leader;
      // 긴 대열에서도 FPV는 짐칸 뒤에서 출발한다.
      _tl.addScaledVector(_t, this.shot === 'fpv' ? 1.4 : len * 0.42); _tl.y += 0.9;
      let back = -9 - width * 5, offset = 3 * Math.sin(a * 0.45), high = 4 + width * 3;
      switch (this.shot) {
        case 'orbit': back = Math.cos(0.4 + a * 0.2) * 18; offset = Math.sin(0.4 + a * 0.2) * 18; high = 10; break;
        case 'crane': high = 14 - Math.min(6, a * 1.3); back -= 2; break;
        case 'top': back = -1; high = 15 + len * 0.7; offset = 0; break;
        case 'front': back = 7 + len * 0.72; high = 3.7; offset = side * 3.8; break;
        case 'side': back = Math.sin(a * 0.6 - 1.5) * 4; offset = side * (7 + len * 0.45); high = 3.2; break;
        case 'fpv': back = -5.7; high = 2.2; offset = side * 2.4; break;
        case 'winner': back = 9 * Math.cos(a * 0.36); offset = 9 * Math.sin(a * 0.36); high = 4; break;
      }
      _tp.copy(_tl).addScaledVector(_t, back).addScaledVector(_r, offset);
      _tp.y += high;
      follow = lookFollow = 7;
      fov = group ? 55 : 49;
      this._topUp = false;
    } else switch (this.shot) {
      case 'orbit': {
        const intro = sim.state === 'intro';
        if (intro) track.sample(18, _p, _t, _r);
        const a = T * 0.16 * motion + 0.5;
        const settle = this.reduced ? 1 : smoothstep(0, 12, T);
        const radius = lerp(68, 32, settle);
        _tp.copy(_p).addScaledVector(_t,Math.cos(a)*radius).addScaledVector(_r,Math.sin(a)*radius);
        _tp.y += lerp(35,17,settle) + 3*Math.sin(a*2);
        _tl.copy(_p); _tl.y += 2.8;
        fov = 49;
        break;
      }
      case 'crane': {
        const grid = sim.state === 'countdown';
        const k = grid ? smoothstep(0,3.9,sim.stateTime) : 0.5-0.5*Math.cos(T*0.55);
        const sweep = this.reduced ? 0.5 : k;
        track.sample(s0 + lerp(20,grid ? 12 : 9,sweep), _tp, null, _r);
        _tp.addScaledVector(_r, side*lerp(14,-4,sweep));
        _tp.y += lerp(19, grid ? 3.1 : 4.6, sweep);
        _tl.copy(_p).addScaledVector(_t,grid ? -3 : 0).addScaledVector(_r,grid ? 0 : leader.lat*0.5);
        _tl.y += 1.25;
        fov = lerp(50,grid ? 46 : 54,sweep);
        follow = 6; targetRoll = side*0.042*Math.sin(sweep*Math.PI);
        break;
      }
      case 'chase': {
        const launch = sim.state === 'race' && !this.reduced ? 1-smoothstep(0,4.4,sim.stateTime) : 0;
        const drift = Math.sin(T*0.66)*motion;
        track.sample(s0 - 13 - launch*9, _tp, null, _r);
        _tp.addScaledVector(_r, (1-launch)*leader.lat*0.45 + drift*2.4);
        _tp.y += 5.7 + 1.6*drift + launch*5;
        _tl.copy(_p).addScaledVector(_r,leader.lat*0.48*(1-launch));
        _tl.y += 1.45;
        follow = 5; fov = 53 + motion*(speed*8 + launch*4); targetRoll = bend*0.46;
        break;
      }
      case 'side': {
        const dolly = Math.sin(T*0.48-1.1)*motion;
        track.sample(s0 + 8*dolly, _tp, null, _r);
        _tp.addScaledVector(_r, side*(16+2*Math.cos(T*0.8)*motion));
        _tp.y += 5.5 - 1.1*dolly;
        _tl.set(leader.x,leader.y+1.3,leader.z).lerp(_p,0.18);
        follow = 7; lookFollow = 8; fov = 43 + 4*dolly;
        break;
      }
      case 'fpv': {
        const dive = (1-smoothstep(0,2.6,T))*motion;
        const weave = Math.sin(T*1.05)*motion;
        track.sample(s0-6.9-5*dive, _tp, null, _r);
        _tp.addScaledVector(_r,clamp(leader.lat*0.8 + 2.5*weave,-7.25,7.25));
        _tp.y += 2.65 + dive*5.8 + 0.32*weave;
        _tl.set(leader.x,leader.y+1.38,leader.z).addScaledVector(this._f,1.8);
        targetRoll = bend - 0.085*Math.cos(T*1.05);
        follow = 8; lookFollow = 10; fov = 58 + motion*(speed*10 + (sprint ? 5 : 0));
        break;
      }
      case 'top': {
        this.pack(_c, 8);
        track.sample(sim.sCenter(leader), _p, _t, _r);
        _tp.copy(_c).addScaledVector(_t, -2);
        _tp.y += 42 + Math.sin(T * 0.4) * 3 * motion;
        _tl.copy(_c).addScaledVector(_t, 4);
        follow = 2; lookFollow = 3; fov = 50;
        // 위에서 볼 때 화면 위쪽이 진행 방향이 되도록 up 벡터를 진행 방향으로
        this._topUp = true;
        break;
      }
      case 'front': {
        const push = sprint ? 1-smoothstep(0,3.6,sim.timeLeft) : 0.5-0.5*Math.cos(T*0.84);
        const k = sim.state === 'finish' ? 1 : push*motion;
        track.sample(s0+lerp(10,6.5,k), _tp, null, _r);
        _tp.addScaledVector(_r,leader.lat*0.82 + side*lerp(2.4,-0.65,k));
        _tp.y += lerp(3.2,1.05,k);
        _tl.set(leader.x, leader.y + 1.32, leader.z);
        follow = 10; lookFollow = 10; fov = 42;
        break;
      }
      case 'santa': {
        // 무리 뒤 옆에서 올려다보며 앞쪽 하늘의 썰매를 잡고, 선물이 떨어지면 무리로 시선을 내린다
        this.pack(_c, 8);
        track.sample(sim.sCenter(leader) - 2, _p, _t, _r);
        const cs = side, fx = this.fx;
        _tp.copy(_c).addScaledVector(_t, -13).addScaledVector(_r, cs * 7);
        _tp.y = _c.y + 3.2;
        const down = fx ? fx.down : 1;
        _tl.copy(_c).addScaledVector(_t, 4); _tl.y += 1.4;
        if (fx && down < 1) _tl.lerp(fx.sleigh, (1 - down) * 0.85);
        follow = 3; lookFollow = 3.5; fov = lerp(60, 50, down);
        break;
      }
      case 'winner': {
        const w = (sim.finalRanking && sim.finalRanking[0]) || leader;
        const a = Math.atan2(_t.z,_t.x) + T * 0.35 * motion;
        const settle = this.reduced ? 1 : smoothstep(0, 4, T);
        const R = lerp(14, 5.5, settle);
        _tp.set(w.x + Math.cos(a) * R, w.y + lerp(9, 3.15, settle), w.z + Math.sin(a) * R);
        _tl.set(w.x, w.y + 1.25, w.z);
        follow = 2; lookFollow = 5; fov = 42;
        break;
      }
    }
    if (this.shot !== 'top') this._topUp = false;

    // 지형 아래로 내려가지 않게
    const ground = this.h(_tp.x, _tp.z) + 1.0;
    if (_tp.y < ground) _tp.y = ground;

    if (!this.group.length && sim.math && sim.state === 'race') {
      _tl.lerp(_c.set(leader.x,leader.y+1.3,leader.z),0.4);
      follow = Math.max(8,follow); lookFollow = Math.max(12,lookFollow);
    }
    targetRoll *= motion;
    if (this.snap) {
      this.pos.copy(_tp); this.look.copy(_tl); this.roll = targetRoll; this.fov = fov;
      this.snap = false;
    } else {
      this.pos.lerp(_tp, damp(follow, dt));
      this.look.lerp(_tl, damp(lookFollow, dt));
      this.roll = lerp(this.roll, targetRoll, damp(3, dt));
      this.fov = lerp(this.fov, fov, damp(2, dt));
    }

    const cam = this.cam;
    if (this.reduced) this.roll = 0;
    cam.position.copy(this.pos);
    cam.position.y = Math.max(cam.position.y, this.h(this.pos.x,this.pos.z)+1.0);
    // 세로 화면에서도 두 선수가 프레임 안에 들어오게 수평 화각을 확보한다.
    cam.fov = Math.min(92, this.fov / Math.min(1,cam.aspect));
    cam.updateProjectionMatrix();

    if (this._topUp) {
      track.sample(sim.sCenter(leader), _p, _t);
      cam.up.copy(_t);
    } else {
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(this.look);
    if (this.roll !== 0) cam.rotateZ(this.roll);
    cam.updateMatrixWorld();
    if (this.group.length) {
      this.coverage.measure(sim, cam, this.group, dt, this.featured);
      this.blocked = this.featured.includes(leader) ? 0 : this.blocked + dt;
      if (this.blocked > 0.38 && !(this.shot === 'sled' && T < 1.1)) this.reframe = true;
    }
  }
}

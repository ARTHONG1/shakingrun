import * as THREE from 'three';
import { damp, clamp, lerp, smoothstep } from './noise.js';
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
  winner: '우승자 오빗',
  santa: '🎅 산타 썰매',
  focus: '❄️ 명중 클로즈업',
};
export const SHOT_KEYS = ['orbit', 'chase', 'side', 'fpv', 'top', 'front', 'crane'];

const RACE_CYCLE = ['chase', 'side', 'fpv', 'front', 'crane', 'top'];

export class CameraDirector {
  constructor(camera, sim, heightFn) {
    this.cam = camera;
    this.sim = sim;
    this.h = heightFn;
    this.shot = 'orbit';
    this.shotTime = 0;
    this.auto = true;
    this.cycle = 0;
    this.pos = new THREE.Vector3(0, 80, 0);
    this.look = new THREE.Vector3();
    this.lastPass = -Infinity;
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

  cutTo(shot, snap = false) {
    if (shot !== this.shot || snap) {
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
    this.cutTo(shot);
  }

  /** 아이템전 특별 샷: 자동 카메라일 때 경기 중에만 sec초 동안 순환을 멈추고 잡는다 */
  special(kind, sec) {
    if (!this.auto || this.sim.state !== 'race') return;
    this.hold = { shot: kind, t: sec };
    this.cutTo(kind);
  }
  /** 공격 맞은 친구를 잠깐 클로즈업(산타가 지나가는 중이면 산타 우선) */
  focusOn(p, sec) {
    if (!this.auto || this.sim.state !== 'race' || this.hold || this.sim.timeLeft <= 3.6) return;
    this.target = p;
    this.hold = { shot: 'focus', t: sec };
    this.cutTo('focus', true);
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
    const { state, stateTime, timeLeft, fever } = this.sim;
    const sorted = this.sim.teamMode ? this.sim.squads : this.sim.sorted;
    const previous = this.lastLeader;
    this.lastLeader = sorted[0];
    if (this.hold) return;
    if (state === 'intro' || state === 'countdown') {
      this.cycle = 0;
      this.lastPass = -Infinity;
      this.cutTo(state === 'intro' ? 'orbit' : 'crane');
      return;
    }
    if (state === 'finish') {
      this.cutTo(stateTime < 1.5 ? 'front' : 'winner');
      return;
    }
    if (fever || (this.sim.math && timeLeft <= 10)) {
      this.cutTo(timeLeft <= 3.6 ? 'front' : this.reduced ? 'chase' : 'fpv');
      return;
    }
    if (stateTime < 4.5) { this.cutTo('chase'); return; }
    const [lead, second] = sorted;
    // 실제 선두 교체만 포착한다. 접전 중 매 프레임 컷이 반복되지 않도록 잠근다.
    if (second && previous === second && lead.dist - second.dist < 3 &&
        stateTime - this.lastPass > 10 && this.shotTime > 2.3 && timeLeft > 14) {
      this.lastPass = stateTime;
      this.cutTo('duel');
      return;
    }
    const duration = this.shot === 'duel' ? 3.6 : this.shot === 'top' ? 4 : 6;
    if (this.shotTime >= duration || this.shot === 'orbit') {
      do {
        this.cycle = (this.cycle + 1) % RACE_CYCLE.length;
      } while (RACE_CYCLE[this.cycle] === this.shot || (this.reduced && RACE_CYCLE[this.cycle] === 'fpv'));
      this.cutTo(RACE_CYCLE[this.cycle]);
    }
  }

  update(dt, time) {
    this.shotTime += dt;
    if (this.hold?.shot === 'focus' && this.sim.timeLeft <= 3.6) this.hold.t = 0;
    if (this.hold && ((this.hold.t -= dt) <= 0 || !this.auto || this.sim.state !== 'race')) {
      this.hold = null;
      if (this.shot === 'santa' || this.shot === 'focus') this.shotTime = 99; // 다음 순환 샷으로
    }
    if (this.auto) this.autoDirect();
    if (!this.auto && (this.shot === 'santa' || this.shot === 'focus') && !this.hold) this.cutTo('chase');
    const { sim, _p, _t, _r, _tp, _tl, _c } = this;
    const T = this.shotTime;
    let follow = 3.0, lookFollow = 6.0, targetRoll = 0, fov = 50;
    const leader = (sim.teamMode ? sim.squads[0] : sim.sorted?.[0]) || sim.ghost;
    const track = sim.track;
    const s0 = sim.sCenter(leader);
    const speed = smoothstep(1, 15, leader.speed || 0);
    const motion = this.reduced ? 0 : 1;
    // 여러 명이 한 번에 맞히면 썰매가 한 프레임에 수 m를 전진한다.
    // 세계 좌표 대신 선두를 기준으로 카메라의 상대 이동에만 관성을 적용한다.
    if (sim.math) {
      if (this.mathLeader === leader) {
        const dx = leader.x-this.mx, dy = leader.y-this.my, dz = leader.z-this.mz;
        for (const v of [this.pos,this.look]) { v.x+=dx; v.y+=dy; v.z+=dz; }
      } else this.snap = true;
      this.mathLeader = leader;
      this.mx = leader.x; this.my = leader.y; this.mz = leader.z;
    }
    track.sample(s0, _p, _t, _r);
    track.sample(s0+14, null, this._f);
    const bend = clamp(this._f.dot(_r)*0.44,-0.14,0.14);
    if (this.snap) this.side = sunSide(_r); // 한 컷 안에서는 촬영 방향 고정
    const side = this.side;
    const sprint = sim.state === 'race' && sim.fever;
    this.rush = motion * speed * (this.shot === 'fpv' ? 1 : this.shot === 'chase' ? 0.6 : 0);

    if (sim.teamMode && sim.squads.length) {
      // 썰매와 견인 대열의 중간을 겨냥한다. 먼 팀을 한 컷에 우겨 넣지 않는다.
      const len = Math.min(leader.length, 14), a = T * motion;
      const group = ['chase','crane','top','duel','orbit'].includes(this.shot);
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
        case 'duel': back = 9 + len * 0.5; high = 7; offset = side * 6; break;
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
        const settle = smoothstep(0, 12, T);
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
        const launch = sim.state === 'race' ? 1-smoothstep(0,4.4,sim.stateTime) : 0;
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
      case 'duel': {
        const other = sim.sorted[1] || leader;
        _tl.set(leader.x,leader.y+1.25,leader.z);
        _c.set(other.x,other.y+1.25,other.z);
        const distance = _c.distanceTo(_tl);
        const gap = Math.min(14, distance);
        _tl.lerp(_c,0.5*(1-smoothstep(14,21,distance)));
        const push = smoothstep(0,3.6,T)*motion;
        _tp.copy(_tl).addScaledVector(_t,7.8+gap*0.69-2.4*push)
          .addScaledVector(_r,side*(3.5-6*push));
        _tp.y += 2.6-1.95*push;
        follow = 8; lookFollow = 10; fov = 48;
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
        _tp.y += 42 + Math.sin(T * 0.4) * 3;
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
      case 'focus': {
        const p = this.target || leader;
        track.sample(sim.sCenter(p), _p, _t, _r);
        _tp.set(p.x, p.y, p.z).addScaledVector(_t, 5.5).addScaledVector(_r, side * 3);
        _tp.y = p.y + 2.2;
        _tl.set(p.x, p.y + 1.3, p.z);
        follow = 6; lookFollow = 10; fov = 44;
        break;
      }
      case 'winner': {
        const w = (sim.finalRanking && sim.finalRanking[0]) || leader;
        const a = Math.atan2(_t.z,_t.x) + T * 0.35 * motion;
        const R = lerp(14, 5.5, smoothstep(0, 4, T));
        _tp.set(w.x + Math.cos(a) * R, w.y + lerp(9, 3.15, smoothstep(0, 4, T)), w.z + Math.sin(a) * R);
        _tl.set(w.x, w.y + 1.25, w.z);
        follow = 2; lookFollow = 5; fov = 42;
        break;
      }
    }
    if (this.shot !== 'top') this._topUp = false;

    // 지형 아래로 내려가지 않게
    const ground = this.h(_tp.x, _tp.z) + 1.0;
    if (_tp.y < ground) _tp.y = ground;

    if (sim.math && sim.state === 'race') {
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
  }
}

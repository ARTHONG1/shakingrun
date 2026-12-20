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
  winner: '우승자 오빗',
  santa: '🎅 산타 썰매',
  focus: '❄️ 명중 클로즈업',
};
export const SHOT_KEYS = ['orbit', 'chase', 'side', 'fpv', 'top', 'front', 'crane'];

const RACE_CYCLE = ['chase', 'fpv', 'side', 'top', 'front', 'crane', 'chase', 'side', 'fpv'];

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
    this.vPos = new THREE.Vector3();
    this.roll = 0;
    this.fov = 50;
    this.shake = 0;
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._tp = new THREE.Vector3(); this._tl = new THREE.Vector3(); this._c = new THREE.Vector3();
    this._up = new THREE.Vector3(); this._f = new THREE.Vector3();
    this.onCut = null;
    this.cutTo('orbit', true);
  }

  cutTo(shot, snap = false) {
    if (shot !== this.shot || snap) {
      this.shot = shot;
      this.shotTime = 0;
      this.snap = snap || shot === 'fpv' || shot === 'top' || shot === 'front' || shot === 'side';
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
    if (!this.auto || this.sim.state !== 'race' || this.hold?.shot === 'santa') return;
    this.target = p;
    this.hold = { shot: 'focus', t: sec };
    this.cutTo('focus', true);
  }

  /** 상위권 무리의 중심과 진행 방향 */
  pack(out, n = 5) {
    const s = this.sim.sorted || this.sim.players;
    out.set(0, 0, 0);
    let k = 0;
    for (let i = 0; i < Math.min(n, s.length); i++) { out.x += s[i].x; out.y += s[i].y; out.z += s[i].z; k++; }
    if (!k) { const g = this.sim.ghost; return out.set(g.x, g.y, g.z); }
    return out.multiplyScalar(1 / k);
  }

  autoDirect() {
    const st = this.sim.state;
    if (this.hold) return;
    if (st === 'intro') {
      if (this.shot !== 'orbit') this.cutTo('orbit');
    } else if (st === 'countdown') {
      if (this.shot !== 'crane') this.cutTo('crane');
    } else if (st === 'race') {
      const len = this.shot === 'fpv' ? 7 : this.shot === 'top' ? 5 : 6;
      if (this.shot === 'crane' && this.sim.stateTime < 2.5) return;
      if (this.shot === 'orbit' || this.shot === 'crane' || this.shotTime > len) {
        if (this.sim.fever && this.shot !== 'fpv' && this.shot !== 'front') {
          this.cutTo(this.shotTime > 3 ? (this.shot === 'fpv' ? 'front' : 'fpv') : this.shot);
          return;
        }
        this.cycle = (this.cycle + 1) % RACE_CYCLE.length;
        this.cutTo(RACE_CYCLE[this.cycle]);
      }
    } else if (st === 'finish') {
      if (this.shot !== 'winner' && this.sim.stateTime > 1.2) this.cutTo('winner');
    }
  }

  update(dt, time) {
    this.shotTime += dt;
    if (this.hold && ((this.hold.t -= dt) <= 0 || !this.auto || this.sim.state !== 'race')) {
      this.hold = null;
      if (this.shot === 'santa' || this.shot === 'focus') this.shotTime = 99; // 다음 순환 샷으로
    }
    if (this.auto) this.autoDirect();
    if (!this.auto && (this.shot === 'santa' || this.shot === 'focus') && !this.hold) this.cutTo('chase');
    const { sim, _p, _t, _r, _tp, _tl, _c } = this;
    const T = this.shotTime;
    let follow = 3.0, lookFollow = 6.0, targetRoll = 0, fov = 50;
    const leader = (sim.sorted && sim.sorted[0]) || sim.ghost;
    const track = sim.track;

    switch (this.shot) {
      case 'orbit': {
        // 출발 아치 주위를 크게 돌며 서서히 내려온다
        track.sample(20, _p, _t, _r);
        const a = time * 0.09 + 2.2;
        const R = lerp(170, 70, smoothstep(0, 18, T));
        const H = lerp(90, 26, smoothstep(0, 18, T));
        _tp.set(_p.x + Math.cos(a) * R, 0, _p.z + Math.sin(a) * R);
        _tp.y = Math.max(this.h(_tp.x, _tp.z) + 10, _p.y + H);
        _tl.copy(_p).add(_c.set(0, 3, 0));
        follow = 1.2; lookFollow = 2; fov = 46;
        break;
      }
      case 'crane': {
        // 출발선 앞 낮은 곳에서 올라가며 출발 대열을 보여준다
        track.sample(sim.sCenter(leader) + 14, _p, _t, _r);
        const k = smoothstep(0, 5, T);
        const cs = sunSide(_r);
        _tp.copy(_p).addScaledVector(_r, cs * lerp(9, 3, k));
        _tp.y = _p.y + lerp(1.2, 9, k);
        track.sample(sim.sCenter(leader) - 4, _tl);
        _tl.y += 1.2;
        follow = 2.2; lookFollow = 4; fov = lerp(38, 52, k);
        break;
      }
      case 'chase': {
        const s = sim.sCenter(leader);
        track.sample(s - 15, _p, _t, _r);
        _tp.copy(_p).addScaledVector(_r, Math.sin(time * 0.3) * 3);
        _tp.y += 8.5;
        this.pack(_tl, 4); _tl.addScaledVector(_t, 6); _tl.y += 1;
        follow = 2.5; fov = 55;
        break;
      }
      case 'side': {
        const s = sim.sCenter(leader) - 3;
        track.sample(s, _p, _t, _r);
        _tp.copy(_p).addScaledVector(_r, sunSide(_r) * 16);
        _tp.y = Math.max(_p.y + 3.2, this.h(_tp.x, _tp.z) + 2.5);
        this.pack(_tl, 6); _tl.y += 1.1;
        follow = 4; fov = 42;
        break;
      }
      case 'fpv': {
        // 무리 사이를 낮게 파고드는 FPV 드론. 좌우로 S자 비행하며 기울어진다
        const s = sim.sCenter(leader) - 9 + Math.sin(T * 0.5) * 5;
        const weave = Math.sin(T * 0.9) * 5.5;
        track.sample(s, _p, _t, _r);
        _tp.copy(_p).addScaledVector(_r, weave);
        _tp.y = _p.y + 2.8 + Math.sin(T * 1.3) * 0.6;
        track.sample(s + 14, _tl);
        _tl.addScaledVector(_r, weave * 0.3);
        _tl.y += 1.6;
        // 진행 방향이 해를 정면으로 향하면 시선을 해 반대쪽·아래로 비켜 역광 눈부심을 피한다
        _c.subVectors(_tl, _tp).setY(0).normalize();
        const into = _c.x * SUN_DIR.x + _c.z * SUN_DIR.z;
        if (into > 0.55) {
          const k = (into - 0.55) / 0.45;
          _tl.addScaledVector(_r, -sunSide(_r) * k * 9);
          _tl.y -= k * 2.2;
        }
        targetRoll = -Math.cos(T * 0.9) * 0.24;
        follow = 7; lookFollow = 9; fov = 62;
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
        const s = sim.sCenter(leader);
        track.sample(s + 9, _p, _t, _r);
        _tp.copy(_p).addScaledVector(_r, leader.lat * 0.6 + Math.sin(T * 0.6) * 1.5);
        _tp.y += 1.5;
        _tl.set(leader.x, leader.y + 1.3, leader.z);
        follow = 5; lookFollow = 8; fov = 40;
        break;
      }
      case 'santa': {
        // 무리 뒤 옆에서 올려다보며 앞쪽 하늘의 썰매를 잡고, 선물이 떨어지면 무리로 시선을 내린다
        this.pack(_c, 8);
        track.sample(sim.sCenter(leader) - 2, _p, _t, _r);
        const cs = sunSide(_r), fx = this.fx;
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
        _tp.set(p.x, p.y, p.z).addScaledVector(_t, 5.5).addScaledVector(_r, sunSide(_r) * 3);
        _tp.y = p.y + 2.2;
        _tl.set(p.x, p.y + 1.3, p.z);
        follow = 6; lookFollow = 10; fov = 44;
        break;
      }
      case 'winner': {
        const w = (sim.finalRanking && sim.finalRanking[0]) || leader;
        const a = T * 0.35;
        const R = lerp(14, 5.5, smoothstep(0, 4, T));
        _tp.set(w.x + Math.cos(a) * R, w.y + lerp(9, 2.2, smoothstep(0, 4, T)), w.z + Math.sin(a) * R);
        _tl.set(w.x, w.y + 0.6, w.z);
        follow = 2; lookFollow = 5; fov = 42;
        break;
      }
    }
    if (this.shot !== 'top') this._topUp = false;

    // 지형 아래로 내려가지 않게
    const ground = this.h(_tp.x, _tp.z) + 1.0;
    if (_tp.y < ground) _tp.y = ground;

    if (this.snap) {
      this.pos.copy(_tp); this.look.copy(_tl); this.roll = targetRoll; this.fov = fov;
      this.snap = false;
    } else {
      this.pos.lerp(_tp, damp(follow, dt));
      this.look.lerp(_tl, damp(lookFollow, dt));
      this.roll = lerp(this.roll, targetRoll, damp(3, dt));
      this.fov = lerp(this.fov, fov, damp(2, dt));
    }

    // 피버 타임에는 시야각을 조금 넓히고 미세 진동
    const fever = sim.fever && sim.state === 'race' ? 1 : 0;
    const shake = fever * 0.06 + (this.shot === 'fpv' ? 0.03 : 0.008);
    const cam = this.cam;
    cam.position.copy(this.pos);
    cam.position.x += Math.sin(time * 13.1) * shake;
    cam.position.y += Math.sin(time * 17.3 + 1) * shake;
    cam.fov = this.fov + fever * 6;
    cam.updateProjectionMatrix();

    if (this._topUp) {
      track.sample(sim.sCenter(leader), _p, _t);
      cam.up.copy(_t);
    } else {
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(this.look);
    if (this.roll !== 0) cam.rotateZ(this.roll);
  }
}

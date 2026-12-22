import * as THREE from 'three';
import { damp, clamp, lerp, smoothstep } from './noise.js';
import { Coverage, distance } from './coverage.js';
import { RELEASE } from './items.js';
import { SUN_DIR } from './world/atmosphere.js';

// 트랙 오른쪽 벡터 r 기준, 해가 있는 쪽(+1/-1). 카메라를 그쪽에 두면 선수가 순광으로 보인다.
const sunSide = (r) => (r.x * SUN_DIR.x + r.z * SUN_DIR.z >= 0 ? 1 : -1);

// 드론 카메라 감독. 샷마다 '목표 위치·시선'을 계산하고, 카메라는 관성 있게 따라간다.
export const SHOTS = {
  avalanche:'눈사태 대탈출', express:'크리스마스 특급', whale:'별빛 고래', kingdom:'얼음 왕국',
  hero:'각성', miracle:'우리 반의 기적', sprint:'결승 스프린트',
  orbit: '드론 오프닝',
  chase: '추격 드론',
  side: '측면 트래킹',
  fpv: 'FPV 레이싱 드론',
  top: '상공 탑뷰',
  front: '선두 정면',
  crane: '크레인 스윕',
  duel: '선두 추월',
  parallel: '친구와 나란히',
  rail: '추월 레일캠',
  cable: '대열 케이블캠',
  tower: '트랙사이드 망원',
  tele: '선도차 망원',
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
  gift: '🎁 선물 도착',
  focus: '❄️ 명중 클로즈업',
};
export const SHOT_KEYS = ['orbit', 'chase', 'side', 'fpv', 'top', 'front', 'crane'];

// 높이와 진행 방향을 교차한다. 30초에도 전경과 근접 컷이 모두 들어간다.
const SOLO = ['tower', 'top', 'rail', 'crane', 'fpv', 'cable', 'side', 'tele', 'parallel', 'tower', 'snow', 'shoulder', 'orbit', 'tele', 'sweep'];
const TEAM = ['sled', 'top', 'rail', 'crane', 'fpv', 'cable', 'tower', 'side', 'tele', 'sled', 'orbit', 'parallel', 'tower', 'snow', 'sweep'];
const CALM = ['parallel', 'side', 'shoulder', 'sweep'];
// 옆에서 찍는 컷. 연달아 나올 때 카메라가 트랙 반대편으로 넘어가면 달리는 방향이 뒤집혀 보인다.
const LATERAL = new Set(['side', 'rail', 'tower', 'snow', 'sled', 'parallel', 'duel', 'arch', 'boost']);
// 여러 팀을 함께 담는 컷
const WIDE = new Set(['chase', 'crane', 'top', 'orbit']);
// 사람이 잡은 카메라의 미세한 흔들림(라디안). 드론과 원경은 고정한다.
const HAND = { tower:.0011, tele:.0015, side:.0024, parallel:.0024, duel:.0026, snow:.0032, shoulder:.0036, sled:.0018 };
// 망원과 원경은 길게, 바짝 붙는 컷은 짧게.
const TEMPO = { tower:1.12, tele:1.08, snow:.9, fpv:.92, shoulder:.92 };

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
    this.flow = new THREE.Vector2(); // 방사 방향, 수평 방향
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
      this.before = this.shot;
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
    // 원경은 개인 출연 순서와 팀별 기회를 소모하지 않는다.
    if (shot !== 'top') this.coverage.cut(group, this.sim.teamMode);
    if (shot === 'arch') {
      const length = this.sim.track.length;
      this.archAt = Math.ceil(this.sim.sCenter(group[0]) / length) * length;
    }
    // 정면 피니시 직전의 짧은 컷을 피한다.
    const spare = this.sim.timeLeft - 3.6 - duration;
    this.duration = spare > 0 && spare < 1.5 ? duration + spare + 0.05 : duration;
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
    if (this.adventure?.active) return false;
    const s = this.sim;
    return this.auto && s.state === 'race' && !this.hold && s.stateTime >= 4.5 && s.timeLeft > 3.6 &&
      (!this.group.length || (!this.eventCut && this.shotTime >= 2.8 && s.stateTime - this.lastEvent >= 12 &&
        this.coverage.missing(s.players) * 3.8 < s.timeLeft - 10));
  }

  special(kind, sec) {
    // 정시 비행은 일반 이벤트 쿨다운과 무관하다. 직접 지정한 시점만 우선한다.
    if (!this.auto || this.sim.state !== 'race' || this.sim.timeLeft <= 3.6 || this.hold?.shot === 'watch') return;
    this.hold = { shot: kind, t: sec, until: this.sim.stateTime + sec };
    this.cutTo(kind, true);
    this.lastEvent = this.sim.stateTime;
    this.eventCut = true;
  }

  followGift(gifts, landing = false) {
    if (this.hold?.shot !== 'santa') return;
    const ids = new Set(gifts.map(g => g.id));
    if (landing && this.shot === 'gift' && ids.has(this.group[0]?.id)) return;
    const receiving = p => ids.has(p.id);
    if (!this.sim.players.some(receiving)) {
      if (landing) this.hold.t = 0;
      return;
    }
    // 1위가 아니라 실제 받는 친구 중 덜 비춘 학생과 바로 옆 수령자를 잡는다.
    const group = this.coverage.select(this.sim, receiving).filter(receiving);
    this.frame('gift', group, this.hold.t, true);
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

  /** 산타·모험·결승이 곧 시작되면 지금 화면을 이어 간다. 1초도 안 되는 컷은 번쩍임으로 보인다. */
  waiting() {
    const plan = this.adventure?.plan;
    return this.auto && this.sim.state === 'race' && !!plan && plan.next(this.sim.stateTime) < 1.6;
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
    if (this.group.length && this.shotTime < this.duration+1.7 && this.waiting()) return;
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
    // 모두 한 번씩 나온 뒤에는 두 컷에 한 번, 가장 치열한 순위 다툼을 찾아간다.
    if (!this.reduced && !s.teamMode && !missing && s.duration > 30 && this.cycle%2 && this.story !== this.cycle) {
      let pair, gap = 1.6;
      for (let i = 0; i < Math.min(9,order.length-1); i++) {
        const [a,b] = [order[i],order[i+1]], d = distance(a,b);
        if (d < 5 && a.dist-b.dist < gap && !this.group.includes(a)) { gap = a.dist-b.dist; pair = [a,b]; }
      }
      this.story = this.cycle;
      if (pair) return this.frame(this.cycle%4 === 1 ? 'duel' : 'tele', pair, 3.8);
    }
    const sequence = this.reduced ? CALM : s.teamMode ? TEAM : SOLO;
    // 재경기에는 다른 구도로 시작한다. 15초 판은 넓은 전경보다 학생 노출을 우선한다.
    const offset = (c.round - 1) * 3;
    let shot = sequence[(this.cycle++ + offset) % sequence.length];
    // 같은 카메라를 연달아 쓰면 컷이 아니라 화면이 튄 것처럼 보인다.
    if (shot === this.shot && (shot === 'tower' || shot === 'tele')) shot = sequence[(this.cycle++ + offset) % sequence.length];
    if (s.duration <= 15 && !this.reduced) shot = this.cycle === 1 ? (s.teamMode ? 'sled' : 'parallel') : 'rail';
    if (shot === 'top') {
      // 컷 경계에서만 가장 많은 선수가 함께 달리는 곳을 찾는다.
      let anchor = s.players[0], most = 0;
      for (const p of s.players) {
        let count = 0;
        for (const q of s.players) if (distance(p, q) < 9) count++;
        if (count > most) { most = count; anchor = p; }
      }
      return this.frame('top', [anchor], 2.6);
    }
    const group = c.select(s);
    const untilArch = s.track.length - s.sCenter(group[0]) % s.track.length;
    if (!this.reduced && !s.teamMode && untilArch < 12 && untilArch > 2 && group[0].speed > 2 && group[0].speed < 10) shot = 'arch';
    // 막판 30%에는 컷을 짧게 끊어 긴장을 올린다.
    const rising = !missing && left < s.duration*.3 ? .8 : 1;
    const duration = this.reduced ? (urgent ? 3.5 : 5.4) :
      s.duration <= 30 ? 3.2 : urgent ? 3.5 : (missing ? 4 : 4.6*rising) * (TEMPO[shot] ?? 1);
    this.frame(shot, group, duration);
  }

  // 한 컷 안에서만 이동한다. 견인 줄, 수학 가속 모두 주인공 기준의 상대 좌표로 추적.
  compose(fov, racing) {
    const { sim, group, _tp: eye, _tl: look, _r: right, _t: forward, _c: center } = this;
    const p = group[0], T = this.shotTime;
    const k = this.reduced ? 0.5 : smoothstep(0, this.duration, T);
    forward.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    right.set(-forward.z, 0, forward.x);
    if (this.snap) {
      this.reframe = this.recut = false;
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
    this.lens = 0;
    if ((this.shot === 'tower' || this.shot === 'tele') && !this.reframe) {
      const { track } = sim, s = sim.sCenter(p), tower = this.shot === 'tower';
      // 트랙 옆 고정석은 주자가 다가와 지나칠 자리에 미리 놓는다. 선도차는 일정한 거리로 앞서 달린다.
      if (this.snap) this.post = s + clamp((p.speed || 0)*this.duration*0.72, 13, 34);
      track.sample(tower ? this.post : s + 25 - 5*k, eye, null, center);
      eye.addScaledVector(center, tower ? this.side*7.7 : clamp(p.lat*0.6 + this.side*(2.6-3.4*k),-7.6,7.6));
      eye.y += tower ? 3.3 : 2.9 - 0.7*k;
      // 거리와 상관없이 주자 크기가 유지되도록 렌즈를 당긴다. 컷 안에서 서서히 조인다.
      const half = lerp(4.9, 3.9, k) + Math.min(span,5)*0.62;
      this.lens = clamp(Math.atan(half/eye.distanceTo(look))*360/Math.PI, 11, 60);
      return;
    }
    switch (this.shot) {
      case 'top': {
        // 진행 방향을 위로 고정. 선두 대신 이번에 선택된 선수 주변의 여러 레인을 담는다.
        eye.copy(look).addScaledVector(forward, -2);
        eye.y += lerp(27, 19, k);
        look.addScaledVector(forward, 2);
        return;
      }
      case 'crane':
        // 대열 뒤 16m 상공에서 출발해 선수 눈높이까지 급강하.
        along = -9 + 3.1*k; across = 4.5 - 4*k; rise = 14.8 - 14.5*k;
        zoom = 11*(1-k); break;
      case 'orbit': {
        const a = lerp(-1.05, 1.05, k);
        along = Math.sin(a); across = Math.cos(a); rise = 0.65 - 0.35*k;
        zoom = 3*(1-k); break;
      }
      case 'gift': {
        const box = this.fx?.falls.find(f => f.id === p.id);
        const descent = box && !this.reduced ? 1 - smoothstep(0.82, 1, box.progress) : 0;
        // 선물 상자를 따라 내려와 얼굴·머리 위 상자·팝업을 한 화면에 남긴다.
        look.y += 0.92;
        if (descent) look.lerp(box.position, descent);
        along = 0.88; across = 0.68 - 0.36*k; rise = 0.22 + 0.27*descent;
        zoom = 1.9 + 2*descent; break;
      }
      case 'rail':
        // 낮은 눈높이에서 뒤 → 정측면 → 앞. 가까워질 때는 레일과 간격을 남긴다.
        along = lerp(-6, 6, k); across = 7.2; rise = 0.15 + 0.38*Math.cos(2*Math.PI*k);
        zoom = 2.5*Math.abs(2*k-1); break;
      case 'cable':
        along = -0.92; across = lerp(1.15, -1.15, k); rise = 0.92;
        zoom = 3.6 - 2.2*Math.sin(Math.PI*k); break;
      case 'side':
        along = k - 0.45; across = 1; rise = 0.36;
        // 교사 화면을 폰과 나란히 띄운 좁은 창에서는 옆 선수까지 시야를 넓힌다.
        zoom = Math.min(span, 3) * clamp(1.5 - this.cam.aspect, 0, 0.6);
        break;
      case 'watch': case 'focus': along = 0.58 + k*0.35; across = 0.8 - k*0.4; rise = 0.32; break;
      case 'snow': case 'boost': {
        const climb = this.reduced ? 1 : smoothstep(0.6, 2.2, T);
        along = 0.18 + k*0.5; across = 0.95; rise = 0.01 + 0.41*climb;
        look.y -= 0.38*(1-climb); break;
      }
      case 'fpv':
        along = -1; across = 0.24*Math.sin(1.65*Math.PI*k); rise = 0.58 - 0.64*k;
        look.addScaledVector(forward, 0.85); zoom = 4 - 4.6*k; break;
      case 'shoulder': case 'relay':
        along = -1; across = 0.55 - k*0.28; rise = 0.28 + 0.27*k;
        look.addScaledVector(forward, 0.65); zoom = 0.8 - k; break;
      case 'sweep': along = -0.7; across = this.reduced ? 0.4 : Math.sin(T*0.85); rise = 1.1 - k*0.45;
        zoom = 6 * (1-k); break;
      case 'arch': along = clamp((sim.track.length - sim.sCenter(p)%sim.track.length)/7,0,1);
        if (this.reduced || sim.sCenter(p) >= this.archAt) along = 0;
        across = 1; break;
      case 'front':
        if (racing) {
          along = 9.6-4*k; across = -1.9+2.8*k; rise = 0.8-1.04*k;
          zoom = 3.1-3.6*k; break;
        }
        // 동작 줄이기는 기존 정면 구도 유지
      case 'duel': along = 1; across = (0.42 - k*0.64); rise = 0.42 - k*0.14; zoom = 1-k; break;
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
    // 광각으로 벌어진 만큼 대열에 접근하되 앞 선수를 관통하지 않는다.
    const scale = Math.tan(24*Math.PI/180) / Math.tan(fov*Math.PI/360);
    const distanceToGroup = 6.5 + Math.max(0,span-1)*1.65 + zoom;
    const radius = Math.max(5.4, distanceToGroup * lerp(1,scale,0.76)) / Math.hypot(along, across, rise);
    eye.copy(look).addScaledVector(forward, along*radius).addScaledVector(right, this.side*across*radius);
    eye.y += rise*radius;
    // 캔디 지팡이와 아치 기둥은 중심에서 ±10m. 근접 컷은 항상 안쪽에 둔다.
    // 상자는 다른 레인에서 날아오므로 수령자 대신 상자의 현재 구도를 기준으로 한다.
    const ref = this.shot === 'gift' && this.fx?.falls.length ? look : p;
    const lateral = p.lat + (eye.x-ref.x)*right.x + (eye.z-ref.z)*right.z;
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
        ((((this.hold.t -= dt) <= 0 || (this.hold.until != null && s.stateTime >= this.hold.until)) && !(this.hold.t > -1.7 && this.hold.shot !== 'watch' && this.waiting())) || !this.auto || s.state !== 'race' || (s.timeLeft <= 3.6 && this.hold.shot !== 'watch')))) {
      this.hold = null;
      this.group = [];
      this.finale = false;
      this.shotTime = 99;
    }
    if (this.adventure?.direct(dt)) return;
    if (this.auto) this.autoDirect();
    if (!this.auto && !SHOT_KEYS.includes(this.shot)) this.manual('chase');
    if (!this.group.length) this.featured.length = 0;
    const { sim, _p, _t, _r, _tp, _tl, _c } = this;
    const T = this.shotTime;
    let follow = 3.0, lookFollow = 6.0, targetRoll = 0, fov = 50;
    let leader = this.group[0] || (sim.teamMode ? sim.squads[0] : sim.sorted?.[0]) || sim.ghost;
    // 접전에서는 1등이 몇 프레임마다 바뀐다. 0.7초 넘게 앞선 팀만 따라가야 화면이 떨리지 않는다.
    if (sim.teamMode && !this.group.length && sim.state === 'race' && leader !== this.teamFocus &&
        !this.snap && !WIDE.has(this.shot) && sim.squads.includes(this.teamFocus)) {
      this.rival = (this.rival || 0) + dt;
      if (this.rival < 0.7) leader = this.teamFocus;
    } else this.rival = 0;
    const track = sim.track;
    const s0 = sim.sCenter(leader);
    const speed = smoothstep(1, 15, leader.speed || 0);
    const motion = this.reduced ? 0 : 1;
    // 수학 정답이 몰리면 한 프레임에도 수 m 이동한다. 카메라 오프셋에만 관성을 준다.
    if (sim.math || this.group.length) {
      if (this.motionAnchor === leader) {
        const dx = leader.x-this.mx, dy = leader.y-this.my, dz = leader.z-this.mz;
        for (const v of this.shot === 'tower' ? [this.look] : [this.pos,this.look]) { v.x+=dx; v.y+=dy; v.z+=dz; }
      } else this.snap = true;
      this.motionAnchor = leader;
      this.mx = leader.x; this.my = leader.y; this.mz = leader.z;
    }
    track.sample(s0, _p, _t, _r);
    track.sample(s0+14, null, this._f);
    const bend = clamp(this._f.dot(_r)*0.44,-0.14,0.14);
    if (this.snap) {
      // 바깥쪽 선수는 안쪽에서 찍고 한 컷 동안 구도와 잔상 방향을 함께 고정한다.
      if (this.group.length) _r.set(-Math.cos(leader.yaw), 0, Math.sin(leader.yaw));
      const inside = Math.abs(leader.lat) > 2 ? -Math.sign(leader.lat) : 0;
      const stay = LATERAL.has(this.shot) && LATERAL.has(this.before) && Math.abs(leader.lat) < 4.5;
      this.side = stay && this.group.length ? this.side : (this.group.length && inside) || sunSide(_r);
    }
    const side = this.side;
    const sprint = sim.state === 'race' && sim.fever;
    const racing = this.auto && !this.hold && !this.reduced && sim.state === 'race';
    const k = smoothstep(0, this.shot === 'chase' ? 4.4 : this.shot === 'front' ? 3.6 : this.duration || 4, T);
    const arc = Math.sin(Math.PI*k);
    // 수학 정답의 순간 속도와 차선 변경이 렌즈를 흔들지 않게 한 컷 안에서만 감쇠한다.
    const pace = smoothstep(0, 7, leader.speed || 0);
    this.pace = this.snap ? pace : lerp(this.pace ?? 0, pace, damp(5,dt));
    const intensity = racing ? this.pace : 0;
    this.flow.set(0,0);

    if (this.group.length) {
      follow = 7; lookFollow = 11; fov = 48;
      if (racing) {
        switch (this.shot) {
          case 'rail': fov = 55+8*arc; targetRoll = -side*0.06*arc; break;
          case 'crane': fov = 50+13*k; targetRoll = side*0.055*arc; break;
          case 'fpv': fov = 54+13*k; break;
          case 'front': fov = 52+9*k; targetRoll = -side*0.016*arc; break;
          case 'side': case 'sled': case 'snow': case 'cable': fov = 50+5*arc; break;
        }
      }
      this.compose(fov, racing);
      if (this.lens) fov = this.lens;
      if (this.shot === 'gift' && this.fx?.falls.length) follow = lookFollow = 42;
      if (this.shot === 'fpv') targetRoll = bend * 0.4;
    } else if (sim.teamMode && sim.squads.length) {
      // 썰매와 견인 대열의 중간을 겨냥한다. 먼 팀을 한 컷에 우겨 넣지 않는다.
      const len = Math.min(leader.length, 14), a = T * motion;
      const group = WIDE.has(this.shot);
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
      if (racing && this.shot === 'chase') {
        back = -12 - width*4 + 5*k; offset = -1.5+1.9*k; high = 5.8-5.1*k;
      } else if (racing && this.shot === 'front') {
        back += 2.6-3.2*k; high = 2.8-1.95*k; offset = side*(-1.9+2.8*k);
      }
      _tp.copy(_tl).addScaledVector(_t, back).addScaledVector(_r, offset);
      _tp.y += high;
      follow = lookFollow = 7;
      fov = group ? 55 : 49;
      if (racing && this.shot === 'chase') fov = 55+12*k;
      if (racing && this.shot === 'front') fov = 52+9*k;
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
        if (racing) {
          track.sample(s0 - 12 + 5*k, _tp, null, _r);
          _tp.addScaledVector(_r, clamp(leader.lat*0.82 - 1.5 + 1.9*k,-7.4,7.4));
          _tp.y += 5.8-5.12*k;
          _tl.set(leader.x,leader.y+1.18,leader.z);
          follow = 7; lookFollow = 11; fov = 54+13*k; targetRoll = 0.025*arc+bend*.4;
          break;
        }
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
        // 접근하는 루돌프부터 썰매까지 한 호흡으로. 썰매 길이의 중심은 산타보다 약 5m 앞.
        const fly = this.reduced ? 0.55 : smoothstep(0, RELEASE, T);
        const sleigh = this.fx?.sleighPos || this.pack(_c, 8);
        _tl.copy(sleigh).addScaledVector(_t, -5);
        _tl.y += 1.65;
        const width = Math.min(1, this.cam.aspect / 1.6);
        _tp.copy(_tl).addScaledVector(_t, lerp(-32, 2, fly))
          .addScaledVector(_r, side * lerp(11, 18, fly) / width);
        _tp.y += lerp(-6, 1.5, fly);
        follow = lookFollow = 20; fov = 53;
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

    // 선물·산타·직접 추적·상공 컷은 선명하게. 측면은 카메라가 선 쪽에 따라 반전한다.
    if (racing) {
      switch (this.shot) {
        case 'chase': case 'fpv': this.flow.set(1.55,0); break;
        case 'rail': case 'side': case 'sled': case 'snow': this.flow.set(0,side*1.55); break;
        case 'crane': this.flow.set(1.12,side*.31); break;
        case 'front': this.flow.set(-1.45,0); break;
        case 'cable': this.flow.set(.8,side*(1-2*k)); break;
        case 'shoulder': case 'relay': this.flow.set(.9,0); break;
        case 'boost': this.flow.set(0,side); break;
      }
      this.flow.multiplyScalar(intensity);
    }
    this.rush = racing ? Math.min(.82,Math.abs(this.flow.x)*.5) :
      motion * speed * (this.shot === 'fpv' ? 1 : this.shot === 'chase' ? 0.6 : 0);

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
      // 촬영자가 달리는 선수를 반 박자 늦게 잡아 맞추는 느낌
      if (this.lens && !this.reduced) this.look.addScaledVector(_t,-0.5);
      this.snap = false;
    } else if (this.recut && this.reframe) {
      this.pos.copy(_tp); this.look.copy(_tl); this.roll = targetRoll; this.fov = fov;
      this.recut = false;
    } else {
      this.pos.lerp(_tp, damp(follow, dt));
      this.look.lerp(_tl, damp(lookFollow, dt));
      this.roll = lerp(this.roll, targetRoll, damp(3, dt));
      this.fov = lerp(this.fov, fov, damp(this.lens ? 9 : 2, dt));
    }

    const cam = this.cam;
    if (this.reduced) this.roll = 0;
    cam.position.copy(this.pos);
    cam.position.y = Math.max(cam.position.y, this.h(this.pos.x,this.pos.z)+1.0);
    // 세로 화면에서도 두 선수가 프레임 안에 들어오게 수평 화각을 확보한다.
    cam.fov = Math.min(92, this.fov / Math.min(1,cam.aspect));
    cam.updateProjectionMatrix();

    if (this.shot === 'top') {
      track.sample(sim.sCenter(leader), _p, _t);
      cam.up.copy(_t);
    } else {
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(this.look);
    if (this.roll !== 0) cam.rotateZ(this.roll);
    const hand = racing && this.group.length ? HAND[this.shot] : 0;
    if (hand) {
      cam.rotateX(hand*(Math.sin(time*1.9)+0.55*Math.sin(time*4.7+1.3)));
      cam.rotateY(hand*(Math.sin(time*1.5+2.1)+0.5*Math.sin(time*5.3)));
    }
    cam.updateMatrixWorld();
    if (this.group.length && this.shot !== 'top') {
      this.coverage.measure(sim, cam, this.group, dt, this.featured);
      this.blocked = this.featured.includes(leader) ? 0 : this.blocked + dt;
      // 하강 연출의 원경은 이름표 크기에 못 미쳐도 가림이 아니다.
      const establishing = (this.shot === 'gift' && this.fx?.falls.length) ||
        (this.shot === 'crane' && T < this.duration*0.58) ||
        (this.shot === 'sled' && T < 1.1);
      if (establishing) this.blocked = 0;
      else if (this.blocked > (this.lens ? 0.2 : 0.38) && !this.reframe) {
        // 실제 중계처럼 가려진 화면은 끌고 가지 않고 다른 카메라로 끊는다.
        this.reframe = this.recut = true;
      }
    }
  }
}

import * as THREE from 'three';
import { NameAtlas, buildHeadTags, buildBibMaterial } from './nametags.js';

// 기본 도형만으로 만든 러너. 부위별 InstancedMesh에 매 프레임 관절 행렬을 계산해 넣는다.
// 러너 로컬 좌표: +z = 진행 방향, +y = 위.

const SKIN = ['#f2c7a5', '#e0a47e', '#c98a62', '#a86b45', '#f5d3b8', '#8d5a3b'].map((c) => new THREE.Color(c));

function capsuleDown(r, len, seg = 8) {
  // 위쪽 끝이 원점(관절)에 오도록 아래로 늘어진 캡슐
  const g = new THREE.CapsuleGeometry(r, len, 4, seg);
  g.translate(0, -len / 2, 0);
  return g;
}

const DIM = {
  hip: 0.95,
  thigh: 0.44, shin: 0.43,
  upper: 0.29, fore: 0.27,
  shoulderY: 0.6, shoulderX: 0.25,
  hipX: 0.11,
};

export class Runners {
  constructor(count) {
    this.count = count;
    this.group = new THREE.Group();
    this.group.name = 'runners';
    const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0, ...opts });
    const mk = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    };
    const torsoGeo = new THREE.CapsuleGeometry(0.2, 0.34, 4, 10);
    torsoGeo.scale(1.05, 1, 0.72);
    torsoGeo.translate(0, 0.34, 0);
    const headGeo = new THREE.SphereGeometry(0.19, 16, 12);
    headGeo.scale(1, 1.08, 1.02);
    const bandGeo = new THREE.CylinderGeometry(0.198, 0.198, 0.06, 18, 1, true);
    const shortsGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.22, 12);
    shortsGeo.scale(1, 1, 0.75);
    const shoeGeo = new THREE.BoxGeometry(0.13, 0.09, 0.27);
    shoeGeo.translate(0, -0.03, 0.05);
    const BIB_W = 0.25, BIB_H = 0.15;
    const numGeo = new THREE.PlaneGeometry(BIB_W, BIB_H);
    // 닉네임: 칸 번호(aIdx)와 글자 폭(aW)을 인스턴스 속성으로 준다
    this.atlas = new NameAtlas(count);
    const idx = new Float32Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    numGeo.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1));
    numGeo.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));

    // 팀 색 파트는 인스턴스 색으로 은은한 자체발광 + 가장자리 림을 넣어 역광에서도 팀이 보이게 한다
    const teamStd = () => {
      const m = std({});
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
          totalEmissiveRadiance += vColor.rgb * (0.18 + 1.4 * rim);`);
      };
      return m;
    };
    this.torso = mk(torsoGeo, teamStd(), count);
    this.head = mk(headGeo, std({ roughness: 0.55 }), count);
    this.band = mk(bandGeo, std({ side: THREE.DoubleSide, emissive: new THREE.Color('#000000') }), count);
    this.shorts = mk(shortsGeo, std({ color: '#1d1b2b' }), count);
    this.upper = mk(capsuleDown(0.065, DIM.upper - 0.13), teamStd(), count * 2);
    this.fore = mk(capsuleDown(0.055, DIM.fore - 0.11), std({}), count * 2);
    this.thigh = mk(capsuleDown(0.085, DIM.thigh - 0.17), std({ color: '#1d1b2b' }), count * 2);
    this.shin = mk(capsuleDown(0.065, DIM.shin - 0.13), std({}), count * 2);
    this.shoe = mk(shoeGeo, std({ color: '#f4f1ea', roughness: 0.5 }), count * 2);
    const bibMat = buildBibMaterial(this.atlas, BIB_W / BIB_H);
    this.bib = mk(numGeo, bibMat, count);
    this.bib.castShadow = false;
    this.bibBack = mk(numGeo, bibMat, count); // 등판: 뒤에서 봐도 글자가 뒤집히지 않게 따로 둔다
    this.bibBack.castShadow = false;
    // 머리 위 닉네임 표
    this.tags = buildHeadTags(this.atlas, count);
    this.group.add(this.tags);

    // 발밑 팀 색 링: 드론 시점에서 팀을 알아보기 위함
    const ringGeo = new THREE.RingGeometry(0.55, 0.78, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.InstancedMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
      count
    );
    this.ring.frustumCulled = false;
    this.ring.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.ring);

    this._m = new THREE.Matrix4();
    this._root = new THREE.Matrix4();
    this._a = new THREE.Matrix4();
    this._b = new THREE.Matrix4();
    this._c = new THREE.Matrix4();
    this._t = new THREE.Matrix4();
    this._r = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    // 색 버퍼를 처음부터 만들어 두어 인원이 바뀌어도 셰이더를 다시 컴파일하지 않게 한다
    const w = new THREE.Color(1, 1, 1);
    for (const m of [this.torso, this.band, this.head, this.bib, this.bibBack, this.ring]) for (let i = 0; i < count; i++) m.setColorAt(i, w);
    for (const m of [this.upper, this.fore, this.shin]) for (let i = 0; i < count * 2; i++) m.setColorAt(i, w);
    this.setCount(0);
  }

  /** 러너별 색 지정 */
  setColors(players) {
    this.setCount(players.length);
    const c = new THREE.Color();
    players.forEach((p, i) => {
      const team = p.color;
      const skin = SKIN[p.skin % SKIN.length];
      this.torso.setColorAt(i, team);
      c.copy(team).multiplyScalar(1.6);
      this.band.setColorAt(i, c);
      this.head.setColorAt(i, skin);
      this.bib.setColorAt(i, team);
      this.bibBack.setColorAt(i, team);
      this.tags.setColorAt(i, team);
      this.ring.setColorAt(i, team);
      this.atlas.set(i, p.name || `${(p.num ?? i) + 1}`);
      for (let k = 0; k < 2; k++) {
        this.upper.setColorAt(i * 2 + k, team);
        this.fore.setColorAt(i * 2 + k, skin);
        this.shin.setColorAt(i * 2 + k, skin);
      }
    });
    for (const m of [this.torso, this.band, this.head, this.upper, this.fore, this.shin, this.ring, this.bib, this.bibBack, this.tags]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // 글자 폭은 아틀라스가 계산한 값을 두 메시에 나눠 준다
    for (const g of [this.bib.geometry, this.tags.geometry]) {
      g.attributes.aW.array.set(this.atlas.width.subarray(0, this.count));
      g.attributes.aW.needsUpdate = true;
    }
  }

  /** 보이는 인원 수(미리 잡아 둔 용량 안에서) */
  setCount(n) {
    n = Math.min(n, this.count);
    for (const m of [this.torso, this.head, this.band, this.shorts, this.bib, this.bibBack, this.tags, this.ring]) m.count = n;
    for (const m of [this.upper, this.fore, this.thigh, this.shin, this.shoe]) m.count = n * 2;
  }

  /**
   * r: {x,y,z, yaw, phase, speed(m/s), pose: 'idle'|'run'|'win'|'ready', t}
   */
  update(list, time, camPos = null) {
    const { _root, _a, _b, _c, _t, _r, _m, _v, _q, _s } = this;
    const n = Math.min(list.length, this.count);
    for (let i = 0; i < n; i++) {
      const r = list[i];
      const run = r.pose === 'run' ? Math.min(1, r.speed / 6) : 0;
      const ph = r.phase;
      const bob = run * Math.abs(Math.sin(ph)) * 0.09 + (r.pose === 'idle' ? Math.sin(time * 2 + i) * 0.01 : 0);
      const lean = r.pose === 'ready' ? 0.35 : run * (0.16 + Math.min(0.12, r.speed * 0.006));

      // 루트: 위치 → 방향 → 상하 흔들림 → 기울기
      _root.makeRotationY(r.yaw);
      _root.setPosition(r.x, r.y + bob - run * 0.04 - (r.pose === 'ready' ? 0.12 : 0), r.z);
      // 렌즈에 붙을 만큼 가까운 선수는 접어서 숨긴다(FPV)
      if (camPos) {
        const dx = r.x - camPos.x, dy = r.y + 1 - camPos.y, dz = r.z - camPos.z;
        const hide = THREE.MathUtils.smoothstep(Math.hypot(dx, dy, dz), 1.2, 2.4);
        if (hide < 1) _root.scale(_v.set(hide + 1e-3, hide + 1e-3, hide + 1e-3));
      }

      // 골반
      _t.makeTranslation(0, DIM.hip, 0);
      const pelvis = _a.multiplyMatrices(_root, _t);
      // 반동: 골반 회전
      _r.makeRotationY(Math.sin(ph) * 0.18 * run);
      pelvis.multiply(_r);

      // 반바지
      _m.copy(pelvis).multiply(_t.makeTranslation(0, -0.02, 0));
      this.shorts.setMatrixAt(i, _m);

      // 몸통(기울기 적용)
      const chest = _b.copy(pelvis).multiply(_r.makeRotationX(lean)).multiply(_t.makeRotationY(-Math.sin(ph) * 0.3 * run));
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.02, 0));
      this.torso.setMatrixAt(i, _m);
      // 등번호판(가슴 앞)
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.4, 0.152));
      this.bib.setMatrixAt(i, _m);
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.38, -0.152)).multiply(_r.makeRotationY(Math.PI));
      this.bibBack.setMatrixAt(i, _m);

      // 머리
      const nod = r.pose === 'win' ? -0.35 : -lean * 0.6;
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.86, 0.02)).multiply(_r.makeRotationX(nod));
      this.head.setMatrixAt(i, _m);
      _m.multiply(_t.makeTranslation(0, 0.07, 0));
      this.band.setMatrixAt(i, _m);
      // 머리 위 이름표: 위치만 쓰고(셰이더가 카메라를 보게 돌림), FPV 접힘 배율은 그대로 전달
      _m.multiply(_t.makeTranslation(0, 0.3, 0));
      this.tags.setMatrixAt(i, _m);

      // 팔
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const legPh = ph + (k === 0 ? 0 : Math.PI);
        let sw, elbow, spread;
        if (r.pose === 'win') {
          sw = -2.7 + Math.sin(time * 6 + k) * 0.15; elbow = -0.3; spread = 0.35;
        } else if (r.pose === 'ready') {
          sw = side * 0.5; elbow = -1.4; spread = 0.12;
        } else {
          // 팔은 같은 쪽 다리와 반대로 흔든다
          sw = Math.sin(legPh) * 1.0 * run + Math.sin(time * 1.5 + i) * 0.03 * (1 - run);
          elbow = -0.25 - 1.15 * run;
          spread = 0.12 + 0.05 * run;
        }
        _m.copy(chest)
          .multiply(_t.makeTranslation(side * DIM.shoulderX, DIM.shoulderY, 0))
          .multiply(_r.makeRotationZ(side * spread))
          .multiply(_c.makeRotationX(sw));
        this.upper.setMatrixAt(i * 2 + k, _m);
        _m.multiply(_t.makeTranslation(0, -DIM.upper + 0.03, 0)).multiply(_r.makeRotationX(elbow));
        this.fore.setMatrixAt(i * 2 + k, _m);
      }

      // 다리
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const lp = ph + (k === 0 ? Math.PI : 0);
        let hipA, knee, ankle;
        if (r.pose === 'ready') {
          hipA = k === 0 ? -0.7 : 0.35; knee = k === 0 ? 0.9 : 0.5; ankle = -0.2;
        } else if (r.pose === 'win') {
          const j = Math.max(0, Math.sin(time * 5 + k * 3.14)) * 0.4;
          hipA = -j; knee = j * 1.6; ankle = 0;
        } else {
          hipA = -Math.sin(lp) * 0.85 * run;
          // 다리를 뒤로 찰 때 무릎이 가장 많이 굽는다
          const back = Math.max(0, Math.sin(lp - 0.6));
          knee = 0.08 + run * (0.25 + 1.35 * back * back);
          ankle = -0.25 * run * Math.cos(lp);
        }
        _m.copy(pelvis)
          .multiply(_t.makeTranslation(side * DIM.hipX, -0.04, 0))
          .multiply(_r.makeRotationX(hipA));
        this.thigh.setMatrixAt(i * 2 + k, _m);
        _m.multiply(_t.makeTranslation(0, -DIM.thigh + 0.04, 0)).multiply(_r.makeRotationX(knee));
        this.shin.setMatrixAt(i * 2 + k, _m);
        _m.multiply(_t.makeTranslation(0, -DIM.shin + 0.02, 0)).multiply(_r.makeRotationX(-knee - hipA + ankle));
        this.shoe.setMatrixAt(i * 2 + k, _m);
      }

      // 발밑 링(지면에 고정, 기울기 없이)
      _v.set(r.x, r.y + 0.05, r.z);
      const ringScale = 1 + (r.glow || 0) * 0.6;
      _m.compose(_v, _q.identity(), _s.set(ringScale, 1, ringScale));
      this.ring.setMatrixAt(i, _m);
    }
    for (const m of [this.torso, this.head, this.band, this.shorts, this.upper, this.fore, this.thigh, this.shin, this.shoe, this.ring, this.bib, this.bibBack, this.tags]) {
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

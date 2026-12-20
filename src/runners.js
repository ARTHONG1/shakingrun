import * as THREE from 'three';
import { MathFX } from './mathfx.js';
import { NameAtlas, buildHeadTags, buildBibMaterial } from './nametags.js';

// 기본 도형만으로 만든 러너. 부위별 InstancedMesh에 매 프레임 관절 행렬을 계산해 넣는다.
// 러너 로컬 좌표: +z = 진행 방향, +y = 위.

const SKIN = ['#f2c7a5', '#e0a47e', '#c98a62', '#a86b45', '#f5d3b8', '#8d5a3b'].map((c) => new THREE.Color(c));

// 단면을 아래에서 위로 잇는다. [높이, 폭 반경, 다음 구간 색, 깊이 반경, 앞뒤 오프셋]
// 한 관절에 붙은 장식까지 한 버퍼로 만들고 팀 색이 들어갈 부분만 마스킹한다.
const TEAM = null, SNOW = 0xfff6df, INK = 0x20233e, SLATE = 0x40476b;
function kit(sides, ...parts) {
  const xyz = [], tint = [], mask = [], indices = [];
  const color = new THREE.Color();
  for (const rows of parts) {
    let prev;
    for (let j = 0; j < rows.length; j++) {
      const [y, rx, paint, rz = rx, z = 0] = rows[j];
      // 배색 경계에서만 정점을 나눠 줄무늬가 번지지 않게 한다.
      for (let pass = j ? 0 : 1; pass <= 1; pass++) {
        if (pass && j && (j === rows.length - 1 || paint === rows[j - 1][2])) break;
        const c = pass ? paint : rows[j - 1][2];
        color.setHex(c ?? 0xffffff);
        const base = xyz.length / 3;
        for (let k = 0; k < sides; k++) {
          const angle = k * 2 * Math.PI / sides;
          xyz.push(rx * Math.sin(angle), y, z + rz * Math.cos(angle));
          tint.push(color.r, color.g, color.b);
          mask.push(c === TEAM ? 1 : 0);
          if (!pass) {
            const next = (k + 1) % sides;
            if (rows[j - 1][1]) indices.push(prev + k, prev + next, base + k);
            if (rx) indices.push(base + k, prev + next, base + next);
          }
        }
        prev = base;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute('aTeam', new THREE.Float32BufferAttribute(mask, 1));
  g.computeVertexNormals();
  return g;
}

// 머리 표면에 직접 그려 옆모습에서도 뜨지 않는 얼굴. 표정은 선수당 두 값만 갱신한다.
function faceShader(sh) {
  const vary = 'varying vec3 vFace; varying vec2 vMood;\n';
  sh.vertexShader = vary + 'attribute vec2 aMood;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vFace = position / 0.21;
    vMood = aMood;`);
  sh.fragmentShader = vary + sh.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 p = vec2(abs(vFace.x), vFace.y);
    float aa = clamp(fwidth(vFace.x) + fwidth(vFace.y), 0.009, 0.19) * 0.42;
    vec3 ink = vec3(0.014, 0.008, 0.024);
    vec3 skin = diffuseColor.rgb;
    float front = smoothstep(0.1, 0.44, vFace.z);
    float blush = length((p - vec2(0.54, -0.30)) * vec2(1., 1.65));
    skin = mix(skin, vec3(1., 0.12, 0.16), 0.64 * (1. - smoothstep(0.055, 0.26, blush)));
    vec2 eye = p - vec2(0.344, -0.071);
    float openEye = vMood.x;
    float h = mix(0.033, 0.174, openEye);
    float iris = length(vec2(eye.x, (eye.y + (1.-openEye)*3.0*eye.x*eye.x) * 0.118 / h));
    skin = mix(skin, ink, 1.-smoothstep(0.118-aa, 0.118+aa, iris));
    float shine = length(vec2(vFace.x - sign(vFace.x)*0.344 + 0.032, eye.y-0.064));
    skin = mix(skin, vec3(1.65), openEye * (1.-smoothstep(0.038-aa, 0.038+aa, shine)));
    float brow = length(vec2(max(0., abs(eye.x)-0.094), eye.y-0.242-0.28*eye.x*vMood.y));
    skin = mix(skin, ink, 1.-smoothstep(0.026-aa, 0.026+aa, brow));
    float mouth = length(vec2(max(0.,p.x-0.145), p.y+0.408-2.45*p.x*p.x));
    float smile = 0.036 + 0.068 * max(0., -vMood.y);
    skin = mix(skin, vec3(0.09,0.009,0.021), 1.-smoothstep(smile-aa, smile+aa, mouth));
    diffuseColor.rgb = mix(diffuseColor.rgb, skin, front);
    totalEmissiveRadiance += diffuseColor.rgb * 0.21;`);
}

const LINKS = 6;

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
    this.reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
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
    const headGeo = new THREE.SphereGeometry(0.21, 16, 10);
    headGeo.scale(1, 1.02, 0.98);
    this.mood = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
    headGeo.setAttribute('aMood', this.mood);
    const BIB_W = 0.25, BIB_H = 0.15;
    const numGeo = new THREE.PlaneGeometry(BIB_W, BIB_H);
    // 닉네임: 칸 번호(aIdx)와 글자 폭(aW)을 인스턴스 속성으로 준다
    this.atlas = new NameAtlas(count);
    const idx = new Float32Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    numGeo.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1));
    numGeo.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));

    // 팀 색 파트는 인스턴스 색으로 은은한 자체발광 + 가장자리 림을 넣어 역광에서도 팀이 보이게 한다
    const cloth = std({ vertexColors: true, roughness: 0.82 });
    cloth.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aTeam;\n' + sh.vertexShader.replace('#include <color_vertex>',
        'vColor = vec4(color * mix(vec3(1.), instanceColor, aTeam), 1.);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += vColor.rgb * (0.18 + 1.1 * rim * rim);`);
    };
    const face = std({ roughness: 0.74 });
    face.onBeforeCompile = faceShader;
    this.head = mk(headGeo, face, count);
    // 접어 올린 비니, 크림색 테두리와 방울
    this.band = mk(kit(12, [
      [0.049, 0.19, INK], [0.057, 0.224, TEAM], [0.11, 0.224, SNOW], [0.132, 0.221, TEAM],
      [0.14, 0.207, TEAM], [0.197, 0.17, TEAM, 0.17, -0.012], [0.245, 0.09, TEAM, 0.09, -0.032], [0.255, 0, TEAM, 0, -0.05],
    ], [[0.225, 0, SNOW, 0, -0.05], [0.252, 0.052, SNOW, 0.052, -0.05], [0.295, 0.052, SNOW, 0.052, -0.05], [0.326, 0, SNOW, 0, -0.05]]), cloth, count);
    // 재킷과 목도리. 가슴·등 이름표 안쪽으로 깊이를 제한한다.
    this.torso = mk(kit(12, [
      [0.035, 0.196, INK, 0.136], [0.09, 0.212, SNOW, 0.144], [0.117, 0.213, TEAM, 0.145],
      [0.28, 0.20, TEAM, 0.14], [0.482, 0.225, SNOW, 0.147], [0.513, 0.232, TEAM, 0.145],
      [0.57, 0.239, TEAM, 0.138], [0.657, 0.112, TEAM, 0.098],
    ], [[0.568, 0.124, INK], [0.593, 0.18, TEAM], [0.642, 0.188, SNOW], [0.669, 0.181, TEAM], [0.706, 0.16, TEAM], [0.715, 0.10]]), cloth, count);
    const tail = new THREE.BoxGeometry(0.108, 0.111, 0.032);
    tail.translate(0, -0.048, 0);
    this.scarf = mk(tail, std({}), count * LINKS);
    this.scarf.castShadow = false;
    this.shorts = mk(new THREE.CylinderGeometry(0.2, 0.215, 0.22, 10).scale(1, 1, 0.75), std({ color: INK }), count);
    const limb = (rows) => mk(kit(8, rows), cloth, count * 2);
    this.upper = limb([[-0.3, 0, TEAM], [-0.26, 0.066, TEAM], [-0.136, 0.078, SNOW], [-0.102, 0.08, TEAM], [-0.025, 0.089, TEAM], [0.035, 0.07, TEAM], [0.065, 0]]);
    this.fore = limb([[-0.321, 0, INK], [-0.296, 0.054, INK], [-0.226, 0.064, SNOW], [-0.189, 0.068, TEAM], [-0.04, 0.072, TEAM], [0.018, 0.061, TEAM], [0.045, 0]]);
    this.thigh = limb([[-0.456, 0, INK], [-0.412, 0.074, INK], [-0.209, 0.09, TEAM], [-0.17, 0.095, INK], [-0.025, 0.1, INK], [0.051, 0]]);
    this.shin = limb([[-0.427, 0.054, SLATE], [-0.305, 0.062, TEAM], [-0.247, 0.071, SNOW], [-0.22, 0.073, INK], [-0.102, 0.079, INK], [0.022, 0.067, INK], [0.054, 0]]);
    this.shoe = limb([[-0.096, 0, INK, 0, 0.06], [-0.093, 0.077, SNOW, 0.15, 0.06], [-0.06, 0.084, TEAM, 0.154, 0.06], [-0.01, 0.081, TEAM, 0.139, 0.05], [0.051, 0.068, INK, 0.081, 0], [0.055, 0]]);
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
    this.limbs = [this.upper, this.fore, this.thigh, this.shin, this.shoe];
    for (const m of this.limbs) for (let i = 0; i < count * 2; i++) m.setColorAt(i, w);
    for (let i = 0; i < count * LINKS; i++) this.scarf.setColorAt(i, w);
    this.setCount(0);
  }

  /** 러너별 색 지정 */
  setColors(players) {
    this.setCount(players.length);
    const c = new THREE.Color(SNOW);
    players.forEach((p, i) => {
      const team = p.color;
      const skin = SKIN[p.skin % SKIN.length];
      this.torso.setColorAt(i, team);
      this.band.setColorAt(i, team);
      for (let j = 0; j < LINKS; j++) this.scarf.setColorAt(i * LINKS + j, j === LINKS - 2 ? c : team);
      this.head.setColorAt(i, skin);
      this.bib.setColorAt(i, team);
      this.bibBack.setColorAt(i, team);
      this.tags.setColorAt(i, team);
      this.ring.setColorAt(i, team);
      this.atlas.set(i, p.name || `${(p.num ?? i) + 1}`);
      for (let k = 0; k < 2; k++) {
        for (const m of this.limbs) m.setColorAt(i * 2 + k, team);
      }
    });
    for (const m of this.group.children) {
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
    for (const m of this.limbs) m.count = n * 2;
    this.scarf.count = n * LINKS;
  }

  /**
   * r: {x,y,z, yaw, phase, speed(m/s), pose: 'idle'|'run'|'win'|'ready', t}
   */
  update(list, time, camPos = null) {
    const { _root, _a, _b, _c, _t, _r, _m, _v, _q, _s } = this;
    const n = Math.min(list.length, this.count);
    if (this.mathFX) this.mathFX.mesh.count = 0;
    for (let i = 0; i < n; i++) {
      const r = list[i];
      const run = r.pose === 'run' ? Math.min(1, r.speed / 6) : 0;
      const ph = r.phase;
      const stride = Math.sin(ph), lift = Math.cos(ph);
      // 정답 사이 준비 자세에서는 발을 움직이지 않고 가볍게 숨을 고른다.
      const breath = r.pose === 'ready' && r.localSteps > 0 && !this.reduced ? 0.016 * Math.sin(time * 3 + i) : 0;
      const bob = breath + run * (0.082 * stride * stride - 0.016) + (r.pose === 'win' ? 0.12 * Math.abs(Math.sin(time * 5)) : 0);
      const lean = r.pose === 'ready' ? 0.35 : run * ((r.pulling ? 0.35 : 0.16) + Math.min(0.12, r.speed * 0.006));

      // 루트: 위치 → 방향 → 상하 흔들림 → 기울기
      _root.makeRotationY(r.yaw);
      _root.setPosition(r.x, r.y + bob - (r.pose === 'ready' ? 0.12 : 0), r.z);
      // 렌즈에 붙을 만큼 가까운 선수는 접어서 숨긴다(FPV)
      if (camPos) {
        const dx = r.x - camPos.x, dy = r.y + 1 - camPos.y, dz = r.z - camPos.z;
        const hide = THREE.MathUtils.smoothstep(Math.hypot(dx, dy, dz), 1.2, 2.4);
        if (hide < 1) _root.scale(_v.set(hide + 1e-3, hide + 1e-3, hide + 1e-3));
      }

      // boost는 수학 정답에서만 올라간다. 일반 경기에서는 GPU 버퍼도 만들지 않는다.
      if (r.boost > 0 && !this.reduced && (r.pose === 'run' || r.pose === 'ready')) {
        if (!this.mathFX) {
          this.mathFX = new MathFX(this.count);
          this.group.add(this.mathFX.mesh);
        }
        this.mathFX.add(_root, r, i);
      }

      // 골반
      _t.makeTranslation(0, DIM.hip, 0);
      const pelvis = _a.multiplyMatrices(_root, _t);
      // 반동: 골반 회전
      _r.makeRotationY(stride * 0.18 * run);
      pelvis.multiply(_r);

      // 반바지
      _m.copy(pelvis).multiply(_t.makeTranslation(0, -0.02, 0));
      this.shorts.setMatrixAt(i, _m);

      // 몸통(기울기 적용)
      const chest = _b.copy(pelvis).multiply(_r.makeRotationX(lean)).multiply(_t.makeRotationY(-stride * 0.3 * run));
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.02, 0));
      this.torso.setMatrixAt(i, _m);
      // 등번호판(가슴 앞)
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.4, 0.152));
      this.bib.setMatrixAt(i, _m);
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.38, -0.152)).multiply(_r.makeRotationY(Math.PI));
      this.bibBack.setMatrixAt(i, _m);

      // 목도리 매듭은 등판 옆에 고정. 각 마디 끝을 다음 기준점으로 물려 파동이 뒤로 흐른다.
      _c.copy(chest).multiply(_t.makeTranslation(0.155, 0.642, -0.097));
      const flutter = time * 3 + ph + i * 2.4;
      for (let j = 0; j < LINKS; j++) {
        const pitch = 0.28 + 0.99 * run + (0.09 + 0.24 * run) * Math.sin(flutter - j * 0.9);
        _m.copy(_c).multiply(_r.makeRotationZ(0.17)).multiply(_t.makeRotationX(pitch));
        this.scarf.setMatrixAt(i * LINKS + j, _m);
        _v.set(0, -0.096, 0).applyMatrix4(_m);
        _c.setPosition(_v);
      }

      // 머리
      const blink = (time + 1.73 * i + 0.4) % (2.9 + (i % 7) * 0.21);
      this.mood.setXY(i, THREE.MathUtils.smoothstep(Math.abs(blink - 0.1), 0.015, 0.1),
        r.pose === 'win' ? -1 : r.pose === 'ready' ? 1 : run);
      const nod = r.pose === 'win' ? -0.19 : -lean * 0.83 + 0.028 * Math.sin(time * 2 + i) * (1 - run);
      _m.copy(chest).multiply(_t.makeTranslation(0, 0.86, 0.02)).multiply(_r.makeRotationX(nod));
      this.head.setMatrixAt(i, _m);
      this.band.setMatrixAt(i, _m);
      // 머리 위 이름표: 위치만 쓰고(셰이더가 카메라를 보게 돌림), FPV 접힘 배율은 그대로 전달
      _m.multiply(_t.makeTranslation(0, 0.385, 0));
      this.tags.setMatrixAt(i, _m);

      // 팔
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        let sw, elbow, spread;
        if (r.pose === 'win') {
          sw = -2.7 + Math.sin(time * 6 + k) * 0.15; elbow = -0.3; spread = -0.35;
        } else if (r.pose === 'ready') {
          sw = -side * 0.5; elbow = -1.4; spread = 0.12;
        } else if (r.pulling && r.pose === 'run') {
          sw = 0.5 - side * stride * 0.44 * run; elbow = -1.2; spread = 0.06;
        } else {
          // 팔은 같은 쪽 다리와 반대로 흔든다
          sw = (0.18 - side * stride * 0.86) * run + Math.sin(time * 1.5 + i) * 0.03 * (1 - run);
          elbow = -0.25 - (1.18 + side * stride * 0.15) * run;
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
        const swing = -side * stride;
        let hipA, knee, ankle;
        if (r.pose === 'ready') {
          hipA = k === 0 ? -0.7 : 0.35; knee = k === 0 ? 0.9 : 0.5; ankle = -0.2;
        } else if (r.pose === 'win') {
          const j = Math.max(0, Math.sin(time * 5 + k * 3.14)) * 0.4;
          hipA = -j; knee = j * 1.6; ankle = 0;
        } else {
          // 양의 swing에서 무릎을 올리고 회수 구간에서 발꿈치를 먼저 접는다.
          const recovery = Math.max(0, -side * lift);
          hipA = -0.04 - (0.21 + swing * 0.77) * run;
          knee = 0.08 + run * (0.31 + 1.33 * recovery * recovery + 0.18 * swing);
          ankle = run * (0.12 - 0.32 * swing + 0.77 * recovery);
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
    this.mathFX?.flush();
    this.mood.needsUpdate = true;
    const parts = this.group.children;
    for (let i = 0; i < parts.length; i++) parts[i].instanceMatrix.needsUpdate = true;
  }
}

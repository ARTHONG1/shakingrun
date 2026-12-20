// 아이템전 연출(코드로만): 산타 썰매와 루돌프, 떨어지는 선물, 머리 위 선물 상자, 효과 오라·사탕 방패, 눈덩이, 반짝이, 떠오르는 글자.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ITEMS, FX, RES, RELEASE, LAND, FLY, SLEIGH, COOKIE, SNOWBALL, BLIZZARD, SHIELD, STAR } from './items.js';
import { mulberry32 } from './noise.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const GIFT_COLORS = ['#e8304a', '#2fb36a', '#3d8bff', '#ffd23f', '#b06cff', '#ff8a2a', '#ffffff'].map((c) => new THREE.Color(c));

/** 색이 있는 반짝이 파티클(더하기 혼합) */
class Sparks {
  constructor(max = 3000) {
    this.max = max; this.head = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3); this.info = new Float32Array(max * 2); // (나이 비율, 크기)
    this.life = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute vec2 aInfo; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float age = aInfo.x;
          vA = age <= 0.0 ? 0.0 : (1.0 - age) * smoothstep(0.0, 0.06, age);
          vC = aColor;
          gl_PointSize = aInfo.y * (1.0 - age * 0.5) * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float d = dot(c, c);
          if (d > 0.25 || vA <= 0.0) discard;
          float core = exp(-d * 40.0), halo = exp(-d * 9.0);
          gl_FragColor = vec4(vC * (core * 2.2 + halo * 0.8), vA);
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }
  emit(x, y, z, vx, vy, vz, c, size = 0.5, life = 1, grav = 1) {
    const i = this.head; this.head = (i + 1) % this.max;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([c.r, c.g, c.b], i * 3);
    this.info[i * 2] = 0.0001; this.info[i * 2 + 1] = size; this.life[i] = life; this.grav[i] = grav;
  }
  burst(x, y, z, c, n = 30, speed = 4, size = 0.5, grav = 3) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = speed * (0.4 + Math.random() * 0.6), h = Math.sqrt(1 - u * u);
      this.emit(x, y, z, Math.cos(a) * h * s, u * s + speed * 0.4, Math.sin(a) * h * s, c, size * (0.6 + Math.random() * 0.8), 0.7 + Math.random() * 0.6, grav);
    }
  }
  update(dt) {
    const { pos, vel, info } = this;
    for (let i = 0; i < this.max; i++) {
      if (info[i * 2] <= 0) continue;
      const age = info[i * 2] + dt / this.life[i];
      if (age >= 1) { info[i * 2] = 0; continue; }
      info[i * 2] = age;
      vel[i * 3 + 1] -= this.grav[i] * dt;
      const k = 1 - Math.min(1, dt * 1.6);
      vel[i * 3] *= k; vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = g.attributes.aColor.needsUpdate = g.attributes.aInfo.needsUpdate = true;
  }
}

const std = (c, e = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05, emissive: new THREE.Color(c), emissiveIntensity: e, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

/** 순록 한 마리. 앞 = +z */
function buildDeer(rudolph) {
  const g = new THREE.Group();
  const fur = std('#8a5a32', 0.12), dark = std('#4a2e18', 0.1), cream = std('#f1dfc4', 0.15), horn = std('#d9c08a', 0.15), gold = std('#ffcf4a', 0.5, { metalness: 0.8, roughness: 0.3 });
  const body = mesh(new THREE.CapsuleGeometry(0.3, 0.85, 4, 12), fur, 0, 1.25, 0);
  body.rotation.x = Math.PI / 2; body.scale.set(1, 1, 1.05);
  const belly = mesh(new THREE.SphereGeometry(0.27, 12, 8), cream, 0, 1.13, 0.15); belly.scale.set(0.9, 0.7, 1.6);
  const neck = mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.6, 10), fur, 0, 1.62, 0.55); neck.rotation.x = 0.6;
  const head = new THREE.Group(); head.position.set(0, 1.95, 0.8);
  const skull = mesh(new THREE.SphereGeometry(0.18, 14, 10), fur); skull.scale.set(1, 0.95, 1.2);
  const snout = mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.32, 10), fur, 0, -0.05, 0.22); snout.rotation.x = Math.PI / 2 + 0.25;
  const noseMat = rudolph ? new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(7, 0.35, 0.3) }) : std('#1b1010');
  const nose = mesh(new THREE.SphereGeometry(rudolph ? 0.085 : 0.05, 12, 8), noseMat, 0, -0.09, 0.39);
  head.add(skull, snout, nose);
  if (rudolph) {
    const halo = mesh(new THREE.SphereGeometry(0.28, 16, 10), new THREE.MeshBasicMaterial({ color: '#ff3030', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, -0.09, 0.39);
    head.add(halo); g.userData.nose = halo;
  }
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.03, 8, 6), std('#0b0b14'), s * 0.1, 0.05, 0.14); head.add(eye);
    const ear = mesh(new THREE.ConeGeometry(0.06, 0.2, 8), fur, s * 0.16, 0.08, -0.05); ear.rotation.z = -s * 1.1; head.add(ear);
    // 뿔: 줄기 + 가지 두 개
    const a = new THREE.Group(); a.position.set(s * 0.08, 0.15, -0.05); a.rotation.z = -s * 0.35;
    const m = mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.42, 6), horn, 0, 0.21, 0); m.rotation.x = -0.25; a.add(m);
    for (const [y, r] of [[0.18, 0.9], [0.32, 0.7]]) { const b = mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.2, 6), horn, s * 0.07, y, 0.02); b.rotation.z = -s * r; a.add(b); }
    head.add(a);
  }
  const tail = mesh(new THREE.SphereGeometry(0.09, 8, 6), cream, 0, 1.38, -0.62);
  const collar = mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 18), std('#c8102e', 0.3), 0, 1.5, 0.42); collar.rotation.x = -0.9;
  const bell = mesh(new THREE.SphereGeometry(0.06, 10, 8), gold, 0, 1.33, 0.55);
  g.add(body, belly, neck, head, tail, collar, bell);
  const legs = [];
  for (const [x, z, ph] of [[-0.17, 0.42, 0], [0.17, 0.42, 0.5], [-0.17, -0.42, 2.6], [0.17, -0.42, 3.1]]) {
    const hip = new THREE.Group(); hip.position.set(x, 1.15, z);
    const up = mesh(new THREE.CapsuleGeometry(0.07, 0.38, 3, 8), fur, 0, -0.25, 0);
    const knee = new THREE.Group(); knee.position.set(0, -0.5, 0);
    const low = mesh(new THREE.CapsuleGeometry(0.045, 0.38, 3, 8), fur, 0, -0.22, 0);
    const hoof = mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.08, 8), dark, 0, -0.46, 0);
    knee.add(low, hoof); hip.add(up, knee); g.add(hip);
    legs.push({ hip, knee, ph, front: z > 0 });
  }
  g.userData.legs = legs; g.userData.head = head;
  return g;
}

/** 산타와 썰매, 순록 다섯 마리(앞장선 루돌프). 앞 = +z */
function buildSleigh() {
  const root = new THREE.Group();
  const red = std('#c8102e', 0.28), gold = std('#ffcf4a', 0.55, { metalness: 0.85, roughness: 0.28 }), white = std('#ffffff', 0.25), skin = std('#f2c7a5', 0.15), black = std('#16121c', 0.05), sackM = std('#7a4a24', 0.12), green = std('#1f8a4c', 0.2);
  // 썰매 몸체: 옆모습을 곡선으로 그려 두께를 준다
  const s = new THREE.Shape();
  s.moveTo(-1.5, 0); s.lineTo(1.2, 0); s.quadraticCurveTo(2.1, 0, 2.2, 0.8); s.quadraticCurveTo(2.25, 1.35, 1.85, 1.45);
  s.quadraticCurveTo(1.7, 1.0, 1.3, 0.95); s.lineTo(-0.8, 0.95); s.quadraticCurveTo(-1.2, 1.9, -1.85, 1.95); s.quadraticCurveTo(-2.05, 0.9, -1.5, 0);
  const W = 1.5;
  const bodyGeo = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 16 });
  bodyGeo.rotateY(-Math.PI / 2); bodyGeo.translate(W / 2, 0.35, 0);
  root.add(new THREE.Mesh(bodyGeo, red));
  // 금빛 띠와 썰매 날
  for (const x of [-1, 1]) {
    const stripe = mesh(new THREE.BoxGeometry(0.04, 0.12, 2.9), gold, x * (W / 2 + 0.07), 0.75, 0.15); root.add(stripe);
    const curve = new THREE.CatmullRomCurve3([[-2.0, 0.05], [-1.2, -0.05], [1.4, -0.05], [2.5, 0.25], [2.6, 0.75], [2.25, 0.85], [2.15, 0.6]].map(([z, y]) => new THREE.Vector3(x * 0.6, y, z)));
    root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.06, 8), gold));
    for (const z of [-1.1, 0.2, 1.4]) root.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 6), gold, x * 0.6, 0.18, z));
  }
  // 산타
  const santa = new THREE.Group(); santa.position.set(0, 0.95, -0.55);
  const torso = mesh(new THREE.SphereGeometry(0.55, 18, 14), red, 0, 0.55, 0); torso.scale.set(1, 1.1, 0.95);
  const belt = mesh(new THREE.TorusGeometry(0.5, 0.07, 8, 28), black, 0, 0.42, 0); belt.rotation.x = Math.PI / 2;
  const buckle = mesh(new THREE.BoxGeometry(0.2, 0.16, 0.05), gold, 0, 0.42, 0.53);
  const trim = mesh(new THREE.BoxGeometry(0.12, 0.9, 0.06), white, 0, 0.7, 0.47); trim.rotation.x = -0.25;
  const head = mesh(new THREE.SphereGeometry(0.3, 16, 12), skin, 0, 1.25, 0.05);
  const beard = mesh(new THREE.SphereGeometry(0.31, 14, 10), white, 0, 1.08, 0.16); beard.scale.set(1, 1.15, 0.7);
  const mus = mesh(new THREE.CapsuleGeometry(0.05, 0.22, 3, 8), white, 0, 1.2, 0.33); mus.rotation.z = Math.PI / 2;
  const nose = mesh(new THREE.SphereGeometry(0.06, 10, 8), std('#ff9a8a', 0.2), 0, 1.27, 0.33);
  const hat = mesh(new THREE.ConeGeometry(0.3, 0.6, 16), red, 0, 1.68, -0.05); hat.rotation.x = -0.45;
  const brim = mesh(new THREE.TorusGeometry(0.29, 0.07, 8, 24), white, 0, 1.47, 0.02); brim.rotation.x = Math.PI / 2 - 0.2;
  const pom = mesh(new THREE.SphereGeometry(0.1, 10, 8), white, 0, 1.9, -0.3);
  santa.add(torso, belt, buckle, trim, head, beard, mus, nose, hat, brim, pom);
  for (const x of [-1, 1]) {
    for (const ey of [-1, 1]) santa.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), black, x * 0.1, 1.33, 0.29 + ey * 0));
    const arm = mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), red, x * 0.5, 0.75, 0.3); arm.rotation.set(-1.1, 0, -x * 0.25); santa.add(arm);
    santa.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), white, x * 0.42, 0.62, 0.6));
  }
  root.add(santa);
  // 선물 자루와 삐져나온 선물
  const sack = mesh(new THREE.SphereGeometry(0.62, 16, 12), sackM, 0, 1.5, -1.45); sack.scale.set(1, 1.15, 0.9);
  const tie = mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 16), gold, 0, 2.18, -1.5); tie.rotation.x = Math.PI / 2;
  root.add(sack, tie);
  [[0.25, 2.3, -1.35, '#2fb36a'], [-0.28, 2.25, -1.55, '#3d8bff'], [0.0, 2.42, -1.6, '#ffd23f']].forEach(([x, y, z, c], i) => {
    const b = mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), std(c, 0.35), x, y, z); b.rotation.set(i * 0.4, i * 0.7, 0.2); root.add(b);
  });
  // 순록: 두 줄 + 맨 앞 루돌프
  const deer = [];
  for (const [x, z, r] of [[-0.75, 3.7, 0], [0.75, 3.7, 0], [-0.75, 6.0, 0], [0.75, 6.0, 0], [0, 8.3, 1]]) {
    const d = buildDeer(!!r); d.position.set(x, -0.35, z); root.add(d); deer.push(d);
  }
  // 고삐: 산타 손 → 순록 목
  const pts = [];
  for (const d of deer) { pts.push(new THREE.Vector3(Math.sign(d.position.x) * 0.4, 1.6, 0.1), new THREE.Vector3(d.position.x, 1.25, d.position.z + 0.5)); }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffcf4a' })));
  root.userData.deer = deer;
  root.userData.santa = santa;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  root.scale.setScalar(1.7);
  root.visible = false;
  return root;
}

/** 머리 위·하늘에서 쓰는 선물 상자(몸체 + 금빛 리본 + 매듭) */
function giftGeos() {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const parts = [new THREE.BoxGeometry(1.04, 1.04, 0.18), new THREE.BoxGeometry(0.18, 1.04, 1.04)];
  for (const r of [-1, 1]) { const t = new THREE.TorusGeometry(0.16, 0.05, 6, 14); t.rotateY(Math.PI / 2); t.rotateX(r * 0.6); t.translate(0, 0.6, r * 0.13); parts.push(t); }
  return { box, ribbon: mergeGeometries(parts.map((p) => p.toNonIndexed())) };
}

/** 머리 위에 떠오르는 글자(캔버스로 그린 스프라이트) */
class Popups {
  constructor(n = 24) {
    this.group = new THREE.Group();
    this.list = Array.from({ length: n }, () => {
      const c = document.createElement('canvas'); c.width = 384; c.height = 128;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 10; s.visible = false; this.group.add(s);
      return { s, c, tex, age: 1, p: null };
    });
    this.k = 0;
  }
  show(p, text, color = '#ffffff') {
    const o = this.list[this.k]; this.k = (this.k + 1) % this.list.length;
    const g = o.c.getContext('2d');
    g.clearRect(0, 0, 384, 128);
    g.font = '900 64px "Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.strokeStyle = 'rgba(10,14,40,.85)'; g.lineJoin = 'round';
    g.strokeText(text, 192, 66); g.fillStyle = color; g.fillText(text, 192, 66);
    o.tex.needsUpdate = true;
    o.age = 0; o.p = p; o.s.visible = true;
  }
  update(dt) {
    for (const o of this.list) {
      if (!o.s.visible) continue;
      o.age += dt / 1.8;
      if (o.age >= 1) { o.s.visible = false; continue; }
      const pop = o.age < 0.12 ? 0.4 + (o.age / 0.12) * 0.7 : 1.1 - Math.min(0.1, (o.age - 0.12));
      o.s.position.set(o.p.x, o.p.y + 3.2 + o.age * 1.4, o.p.z);
      o.s.scale.set(2.9 * pop, 0.97 * pop, 1);
      o.s.material.opacity = o.age > 0.75 ? (1 - o.age) / 0.25 : 1;
    }
  }
}

export class ItemFX {
  constructor(scene, sim, items, director, max = 40) {
    this.sim = sim; this.items = items; this.director = director; this.max = max;
    this.group = new THREE.Group(); this.group.name = 'itemfx';
    scene.add(this.group);
    this.sparks = new Sparks(3500);
    this.group.add(this.sparks.points);
    this.sleigh = buildSleigh();
    this.group.add(this.sleigh);
    this.popups = new Popups();
    this.group.add(this.popups.group);
    this.rnd = mulberry32(77);
    this.time = 0;

    // 선물 상자: 0..max-1 = 떨어지는 선물, max..2max-1 = 머리 위에 들고 있는 선물
    const { box, ribbon } = giftGeos();
    const mk = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; };
    this.box = mk(box, std('#ffffff', 0.35, { roughness: 0.4 }), max * 2);
    this.ribbon = mk(ribbon, std('#ffd36b', 0.6, { metalness: 0.6, roughness: 0.3 }), max * 2);
    const w = new THREE.Color(1, 1, 1);
    for (let i = 0; i < max * 2; i++) this.box.setColorAt(i, w);
    // 효과 오라: 발밑에서 솟는 빛 기둥
    const auraGeo = new THREE.CylinderGeometry(0.62, 0.78, 2.3, 28, 1, true); auraGeo.translate(0, 1.15, 0);
    this.auraU = { uTime: { value: 0 } };
    this.aura = mk(auraGeo, new THREE.ShaderMaterial({
      uniforms: this.auraU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vC;
        void main(){ vUv = uv; vC = vec3(1.0);
          #ifdef USE_INSTANCING_COLOR
            vC = instanceColor;
          #endif
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv; varying vec3 vC;
        void main(){
          float wave = 0.55 + 0.45 * sin(vUv.y * 18.0 - uTime * 7.0 + vUv.x * 6.2832 * 4.0);
          float a = (1.0 - vUv.y) * smoothstep(0.0, 0.06, vUv.y) * wave;
          gl_FragColor = vec4(vC * 1.5, a * 0.55);
        }`,
    }), max);
    for (let i = 0; i < max; i++) this.aura.setColorAt(i, w);
    // 사탕 방패: 허리 둘레를 도는 줄무늬 고리
    const ringGeo = new THREE.TorusGeometry(0.66, 0.065, 10, 64); ringGeo.rotateX(Math.PI / 2);
    this.shield = mk(ringGeo, new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN;
        void main(){ vUv = uv; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vN;
        void main(){
          float st = step(0.5, fract(vUv.x * 16.0 + vUv.y * 0.9));
          vec3 c = mix(vec3(1.0, 0.98, 0.96), vec3(0.95, 0.08, 0.2), st);
          float l = 0.65 + 0.45 * max(0.0, dot(vN, normalize(vec3(0.3, 1.0, 0.4))));
          gl_FragColor = vec4(c * l * 1.25, 1.0);
          #include <colorspace_fragment>
        }`,
    }), max);
    // 눈덩이
    this.balls = mk(new THREE.IcosahedronGeometry(0.3, 2), std('#f4f8ff', 0.5, { roughness: 0.8 }), 16);
    this.shots = []; // {from,to,t,dur,res,item}
    this.falls = []; // {id,item,t,from:Vector3,slot}
    this.swirls = []; // {p,until,c}
    this.santaT = -1;
    this.base = new THREE.Vector3(); this.fwd = new THREE.Vector3(0, 0, 1); this.right = new THREE.Vector3(1, 0, 0);
    this.sleighPos = new THREE.Vector3(); this.prevPos = new THREE.Vector3();
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._r = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    director.fx = { sleigh: this.sleighPos, down: 0 };
    this.hideAll();
  }
  setScale(v) { this.sparks.mat.uniforms.uScale.value = v; }
  hideAll() {
    for (const m of [this.box, this.ribbon]) for (let i = 0; i < this.max * 2; i++) m.setMatrixAt(i, this.zero);
    for (const m of [this.aura, this.shield]) for (let i = 0; i < this.max; i++) m.setMatrixAt(i, this.zero);
    for (let i = 0; i < 16; i++) this.balls.setMatrixAt(i, this.zero);
  }
  byId(id) { return this.sim.players.find((p) => p.id === id); }

  /** items.js 소식 */
  on(ev) {
    const c = (it) => new THREE.Color(ITEMS[it]?.c || '#ffffff');
    if (ev.type === 'santa') {
      this.santaT = 0; this.sleigh.visible = true; this.falls = [];
      this.director.pack(this.base, 8);
      this.onSanta?.();
      this.director.special?.('santa', FLY + 0.6);
    } else if (ev.type === 'release') {
      this.sleigh.updateMatrixWorld();
      ev.gifts.forEach((g, k) => {
        const from = this.sleighPos.clone().add(this._v.set((this.rnd() - 0.5) * 3, -1 + this.rnd(), (this.rnd() - 0.5) * 3));
        this.falls.push({ id: g.id, item: g.item, t: -k * 0.05, from, slot: k % this.max, color: GIFT_COLORS[k % GIFT_COLORS.length], spin: this.rnd() * 6 });
        this.sparks.burst(from.x, from.y, from.z, GIFT_COLORS[k % GIFT_COLORS.length], 6, 2, 0.6, 1);
      });
    } else if (ev.type === 'gift') {
      for (const g of ev.gifts) { const p = this.byId(g.id); if (p) this.popups.show(p, `${ITEMS[g.item].e} 선물!`, '#ffe9a8'); }
    } else if (ev.type === 'use') {
      const p = this.byId(ev.id); if (!p) return;
      const it = ITEMS[ev.item];
      const label = { [SLEIGH]: '🦌 썰매 ×2', [COOKIE]: '🍪 +15', [SNOWBALL]: '❄️ 슝!', [BLIZZARD]: '🌨️ 눈보라!', [SHIELD]: '🍬 방패', [STAR]: '⭐ 무적!' }[ev.item];
      this.popups.show(p, label, it.c);
      this.onUse?.(ev.item);
      this.sparks.burst(p.x, p.y + 1.2, p.z, c(ev.item), ev.item === COOKIE ? 40 : 26, 4, 0.55, 4);
      if (ev.item === SNOWBALL) {
        for (const h of ev.hits) { const q = this.byId(h.id); if (q) this.shots.push({ from: p, to: q, t: 0, dur: 0.85, res: h.res }); }
      } else if (ev.item === BLIZZARD) {
        for (const h of ev.hits) { const q = this.byId(h.id); if (q) { this.swirls.push({ p: q, t: 0, dur: 1.8 }); this.after(0.6, () => this.impact(q, h.res, BLIZZARD)); } }
      }
      if (ev.hits.length && this.director.focusOn) {
        const q = this.byId(ev.hits[0].id);
        if (q) this.director.focusOn(q, ev.item === SNOWBALL ? 2.4 : 2.2);
      }
    }
  }
  after(sec, fn) { (this.timers ||= []).push({ t: sec, fn }); }
  impact(q, res, item) {
    if (res === RES.hit) { this.popups.show(q, item === BLIZZARD ? '🌨️ 꽁꽁!' : '❄️ 꽁꽁!', '#bfe8ff'); this.sparks.burst(q.x, q.y + 1.4, q.z, new THREE.Color('#cfeeff'), 40, 5, 0.6, 5); }
    else if (res === RES.shield) { this.popups.show(q, '🍬 막았다!', '#ff9cc4'); this.sparks.burst(q.x, q.y + 1.2, q.z, new THREE.Color('#ff5a8a'), 34, 5, 0.55, 3); }
    else { this.popups.show(q, '⭐ 튕겼다!', '#ffe27a'); this.sparks.burst(q.x, q.y + 1.2, q.z, new THREE.Color('#ffd36b'), 34, 5, 0.55, 3); }
    this.onImpact?.(res);
  }

  update(dt, time) {
    this.time = time;
    const { sim, items, sparks, _m, _q, _e, _v, _s, _c } = this;
    this.auraU.uTime.value = time;
    if (this.timers?.length) this.timers = this.timers.filter((x) => ((x.t -= dt) > 0 ? true : (x.fn(), false)));
    if (sim.state !== 'race' && this.santaT >= 0 && sim.state !== 'finish') this.santaT = -1;

    // --- 산타 썰매 비행: 앞쪽 하늘에서 다가와 무리 위를 지나며 선물을 놓고 뒤로 사라진다
    if (this.santaT >= 0) {
      this.santaT += dt;
      const u = this.santaT / FLY;
      if (u >= 1) { this.santaT = -1; this.sleigh.visible = false; }
      else {
        const leader = sim.sorted?.[0] || sim.ghost;
        this.director.pack(this._p, 8);
        sim.track.sample(sim.sCenter(leader), this._t, this.fwd, this.right);
        if (this.base.lengthSq() === 0) this.base.copy(this._p);
        this.base.lerp(this._p, Math.min(1, dt * 3));
        const k = (u - RELEASE / FLY) * 2;
        this.prevPos.copy(this.sleighPos);
        this.sleighPos.copy(this.base).addScaledVector(this.fwd, -k * 85).addScaledVector(this.right, k * 14 + Math.sin(u * 7) * 2.5);
        this.sleighPos.y = this.base.y + 10 + k * k * 30 + Math.sin(u * 11) * 0.6;
        this.sleigh.position.copy(this.sleighPos);
        // 진행 방향(무리 반대 방향)을 보고, 살짝 기울인다
        _v.copy(this.sleighPos).addScaledVector(this.fwd, -10); _v.y += -k * 6;
        this.sleigh.lookAt(_v);
        this.sleigh.rotateZ(Math.sin(u * 5) * 0.12);
        for (const d of this.sleigh.userData.deer) {
          const ph = time * 9 + d.position.z;
          d.position.y = -0.35 + Math.sin(ph) * 0.12;
          for (const L of d.userData.legs) { const a = Math.sin(ph + L.ph); L.hip.rotation.x = a * 0.7 * (L.front ? 1 : -1); L.knee.rotation.x = (L.front ? 0.9 : -0.3) * Math.max(0, a); }
          d.userData.head.rotation.x = Math.sin(ph + 1) * 0.12;
          if (d.userData.nose) d.userData.nose.scale.setScalar(1 + Math.sin(time * 6) * 0.25);
        }
        this.sleigh.userData.santa.rotation.z = Math.sin(time * 3) * 0.05;
        // 썰매 날과 루돌프 코에서 반짝이 꼬리
        this.sleigh.updateMatrixWorld();
        const gold = _c.set('#ffd36b');
        for (let n = 0; n < 6; n++) {
          _v.set((this.rnd() - 0.5) * 1.4, 0, -1.8 + this.rnd() * 3).applyMatrix4(this.sleigh.matrixWorld);
          sparks.emit(_v.x, _v.y, _v.z, (this.rnd() - 0.5) * 0.6, -0.2 - this.rnd() * 0.5, (this.rnd() - 0.5) * 0.6, n % 3 ? gold : _c.clone().set('#ffffff'), 0.5 + this.rnd() * 0.5, 1.6 + this.rnd(), 0.4);
        }
        _v.set(0, 1.55, 9.0).applyMatrix4(this.sleigh.matrixWorld);
        sparks.emit(_v.x, _v.y, _v.z, 0, 0, 0, _c.set('#ff4040'), 0.9, 0.5, 0);
        this.director.fx.down = sstep(RELEASE - 0.2, LAND + 0.4, this.santaT);
      }
    }

    // --- 떨어지는 선물: 썰매에서 받을 친구 머리 위로 포물선
    const fallT = LAND - RELEASE;
    for (let k = 0; k < this.max; k++) { this.box.setMatrixAt(k, this.zero); this.ribbon.setMatrixAt(k, this.zero); }
    this.falls = this.falls.filter((f) => {
      f.t += dt;
      const p = this.byId(f.id);
      if (!p || f.t > fallT + 0.05) {
        if (p) { sparks.burst(p.x, p.y + 2.2, p.z, f.color, 36, 4.5, 0.6, 3); sparks.burst(p.x, p.y + 2.2, p.z, _c.set('#fff2b0'), 16, 3, 0.4, 2); this.onLand?.(); }
        return false;
      }
      const a = Math.max(0, f.t / fallT), e = a * a;
      _v.set(p.x, p.y + 2.3, p.z).sub(f.from).multiplyScalar(e).add(f.from);
      _v.y += Math.sin(a * Math.PI) * 1.5;
      const sc = 0.55 + 0.15 * Math.sin(a * 20);
      _q.setFromEuler(_e.set(f.spin + time * 3, f.spin * 2 + time * 4, 0.3));
      _m.compose(_v, _q, _s.setScalar(sc));
      this.box.setMatrixAt(f.slot, _m); this.ribbon.setMatrixAt(f.slot, _m); this.box.setColorAt(f.slot, f.color);
      if (this.rnd() < 0.7) sparks.emit(_v.x, _v.y, _v.z, 0, 0.3, 0, this.rnd() < 0.5 ? f.color : _c.set('#ffffff'), 0.45, 0.6, 0);
      return true;
    });

    // --- 선수별: 머리 위 선물, 효과 오라, 사탕 방패
    const n = Math.min(sim.players.length, this.max);
    for (let i = 0; i < this.max; i++) {
      const p = sim.players[i];
      const it = i < n ? items.held(p.id) : 0, fl = i < n ? items.flags(p.id) : 0;
      const slot = this.max + i;
      if (it && sim.state === 'race') {
        _v.set(p.x, p.y + 2.75 + Math.sin(time * 3 + i) * 0.08, p.z);
        _q.setFromEuler(_e.set(0.25, time * 1.8 + i, 0.15));
        _m.compose(_v, _q, _s.setScalar(0.42));
        this.box.setMatrixAt(slot, _m); this.ribbon.setMatrixAt(slot, _m);
        this.box.setColorAt(slot, _c.set(ITEMS[it].c));
      } else { this.box.setMatrixAt(slot, this.zero); this.ribbon.setMatrixAt(slot, this.zero); }

      let col = null;
      if (fl & FX.star) col = _c.setHSL((time * 0.6 + i * 0.1) % 1, 0.9, 0.6);
      else if (fl & FX.slow) col = _c.set('#7cc8ff');
      else if (fl & FX.boost) col = _c.set('#ff5a3c');
      if (col && i < n) {
        _m.compose(_v.set(p.x, p.y, p.z), _q.identity(), _s.set(1, 0.9 + Math.sin(time * 6) * 0.06, 1));
        this.aura.setMatrixAt(i, _m); this.aura.setColorAt(i, col);
        const r = this.rnd();
        if (fl & FX.slow && r < dt * 30) sparks.emit(p.x + (this.rnd() - 0.5) * 1.4, p.y + 2.4, p.z + (this.rnd() - 0.5) * 1.4, 0, -0.6, 0, _c.set('#e8f6ff'), 0.35, 1.2, 0.5);
        if (fl & (FX.boost | FX.star) && r < dt * 40) {
          const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
          sparks.emit(p.x - sy * 0.4 + (this.rnd() - 0.5) * 0.5, p.y + 0.4 + this.rnd() * 1.2, p.z - cy * 0.4, -sy * 2, 0.4, -cy * 2, fl & FX.star ? _c.setHSL(this.rnd(), 0.9, 0.65) : _c.set(this.rnd() < 0.5 ? '#ff4030' : '#ffd36b'), 0.45, 0.8, 0.5);
        }
      } else this.aura.setMatrixAt(i, this.zero);

      if (fl & FX.shield && i < n) {
        _q.setFromEuler(_e.set(Math.sin(time * 2 + i) * 0.25, time * 2.5, Math.cos(time * 2 + i) * 0.2));
        _m.compose(_v.set(p.x, p.y + 1.05 + Math.sin(time * 3 + i) * 0.1, p.z), _q, _s.setScalar(1));
        this.shield.setMatrixAt(i, _m);
      } else this.shield.setMatrixAt(i, this.zero);
    }

    // --- 눈덩이: 던진 친구 손에서 맞을 친구에게 포물선
    for (let k = 0; k < 16; k++) this.balls.setMatrixAt(k, this.zero);
    this.shots = this.shots.filter((s, k) => {
      s.t += dt;
      const a = s.t / s.dur;
      if (a >= 1) { this.impact(s.to, s.res, SNOWBALL); return false; }
      _v.set(s.from.x, s.from.y + 1.7, s.from.z).lerp(this._t.set(s.to.x, s.to.y + 1.4, s.to.z), a);
      _v.y += Math.sin(a * Math.PI) * 2.6;
      if (k < 16) { _m.compose(_v, _q.setFromEuler(_e.set(time * 8, time * 5, 0)), _s.setScalar(1)); this.balls.setMatrixAt(k, _m); }
      sparks.emit(_v.x, _v.y, _v.z, 0, 0, 0, _c.set('#dff3ff'), 0.4, 0.4, 0);
      return true;
    });
    // --- 눈보라: 맞은 친구 둘레를 도는 눈 회오리
    this.swirls = this.swirls.filter((w) => {
      w.t += dt;
      if (w.t > w.dur) return false;
      for (let k = 0; k < 4; k++) {
        const a = this.rnd() * 6.283, r = 0.9 + this.rnd() * 0.5;
        sparks.emit(w.p.x + Math.cos(a) * r, w.p.y + this.rnd() * 2.4, w.p.z + Math.sin(a) * r, -Math.sin(a) * 4, 0.5, Math.cos(a) * 4, _c.set(this.rnd() < 0.5 ? '#ffffff' : '#9fd8ff'), 0.45, 0.6, 0);
      }
      return true;
    });

    for (const m of [this.box, this.ribbon, this.aura, this.shield, this.balls]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    sparks.update(dt);
    this.popups.update(dt);
  }
}

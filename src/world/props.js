import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, noise2, fbm, smoothstep } from '../noise.js';
import { TRACK_WIDTH } from './terrain.js';

// 크리스마스 설원 소품. 이미지·모델 파일 없이 기본 도형과 셰이더로만 만든다.

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const near = { dist: 0, y: 0, i: 0 };
const CLEAR = TRACK_WIDTH / 2 + 18; // 측면 카메라(약 16m)가 지나는 띠는 비워 둔다

function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
const merge = (parts) => mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

/** 위를 향한 면에 노이즈 모양으로 눈이 쌓이는 재질 */
function snowyMat(opts, lo = 0.45, hi = 0.7) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = { value: new THREE.Vector2(lo, hi) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 snowP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowP = instanceMatrix * snowP;
        #endif
        vSnowW = (modelMatrix * snowP).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uSnow;
        varying vec3 vSnowW;
        float snH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float snN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(snH(i), snH(i+vec3(1,0,0)), f.x), mix(snH(i+vec3(0,1,0)), snH(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(snH(i+vec3(0,0,1)), snH(i+vec3(1,0,1)), f.x), mix(snH(i+vec3(0,1,1)), snH(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float nz = snN(vSnowW * 1.3) * 0.6 + snN(vSnowW * 4.0) * 0.4;
          float snow = smoothstep(uSnow.x, uSnow.y, wN.y + (nz - 0.5) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), snow);
          roughnessFactor = mix(roughnessFactor, 0.7, snow);
        }`);
  };
  return m;
}

/** 인스턴스마다 다른 박자로 반짝이는 전구 재질(HDR 색 → 블룸) */
function twinkleMat(time, festival) {
  // 구체 대신 카메라를 보는 두 삼각형에 발광부·별살·빛무리를 한 번에 그린다.
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uFestival: festival }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFestival; // 금빛 전환, 동작 줄이기, 가시 거리
      varying vec2 vPin;
      varying vec3 vLight;
      void main(){
        vec4 center = modelViewMatrix * instanceMatrix[3];
        float d = -center.z;
        float phase = dot(instanceMatrix[3].xyz, vec3(2.1,5.7,3.3));
        float pulse = 0.68 + 0.32 * sin(phase + 2.2*uTime) * (1.0-uFestival.y);
        float fade = smoothstep(0.6,2.4,d) * (1.0-smoothstep(0.3*uFestival.z,uFestival.z,d));
        if (fade <= 0.0) { gl_Position = vec4(2.,2.,2.,1.); return; }
        vLight = mix(instanceColor, vec3(5.4,2.45,0.33), uFestival.x) * pulse * fade;
        vPin = position.xy * 2.0;
        center.xy += vPin * max(4.5*instanceMatrix[0].x, d*0.004);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vPin;
      varying vec3 vLight;
      void main(){
        float r = dot(vPin,vPin);
        float core = 1.0-smoothstep(0.015,0.065,r);
        float ray = max(0.0,1.0-26.0*min(abs(vPin.x),abs(vPin.y)));
        float halo = max(0.0,1.0-r);
        gl_FragColor = vec4(vLight*(core + halo*halo*(0.105+0.22*ray)),1.0);
      }`,
  });
}

/** 빨강·하양 나선 줄무늬(사탕지팡이). uv.x는 길이 방향, uv.y는 둘레 방향 */
function candyMat(repeat) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRep = { value: repeat };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCandy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCandy = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRep;\nvarying vec2 vCandy;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float st = fract(vCandy.x * uRep + vCandy.y);
        float red = 1.0 - smoothstep(0.17, 0.19, abs(st - 0.3));
        float thin = 1.0 - smoothstep(0.035, 0.05, abs(st - 0.72));
        diffuseColor.rgb = mix(vec3(0.97, 0.96, 0.94), vec3(0.82, 0.04, 0.09), max(red, thin * 0.9));`);
  };
  return m;
}

/** 층층이 쌓인 전나무. userData.tiers에 각 층의 아래 높이·반지름을 남긴다(장식 위치용). 높이 ≈ 1 */
function pineGeometry(rnd, tiers = 4) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.03, 0.05, 0.22, 6);
  parts.push(paint(at(trunk, 0, 0.11, 0), '#4a3021'));
  const info = [];
  const dark = new THREE.Color('#163d2b'), light = new THREE.Color('#2f6b40'), c = new THREE.Color();
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers;
    const y0 = 0.14 + t * 0.66;
    const r = 0.38 * (1 - t * 0.78) * (0.9 + rnd() * 0.2);
    const h = 0.34 * (1 - t * 0.3);
    const cone = new THREE.ConeGeometry(r, h, 9, 2);
    cone.translate(0, h / 2, 0);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      tmpP.fromBufferAttribute(p, i);
      const rad = Math.hypot(tmpP.x, tmpP.z);
      if (rad > r * 0.9 && tmpP.y < 0.01) {
        // 가지 끝이 들쭉날쭉하게, 살짝 처지게
        const a = Math.atan2(tmpP.z, tmpP.x);
        const j = 1 + 0.16 * noise2(Math.cos(a) * 2 + k * 3.1, Math.sin(a) * 2 + rnd());
        tmpP.x *= j; tmpP.z *= j; tmpP.y -= 0.03 * rnd();
      }
      p.setXYZ(i, tmpP.x, tmpP.y + y0, tmpP.z);
    }
    cone.computeVertexNormals();
    c.copy(dark).lerp(light, t * 0.7 + rnd() * 0.2);
    parts.push(paint(cone, c));
    info.push({ y0, r, h });
  }
  const g = merge(parts);
  g.computeVertexNormals();
  g.userData.tiers = info;
  return g;
}

/** 노이즈로 찌그러뜨린 바위 */
function rockGeometry(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    tmpP.fromBufferAttribute(p, i);
    const n = 1 + 0.3 * noise2(tmpP.x * 1.7 + seed, tmpP.z * 1.7 + tmpP.y * 1.3 - seed);
    tmpP.multiplyScalar(n);
    tmpP.y = tmpP.y > 0 ? tmpP.y * 0.75 : tmpP.y * 0.5;
    p.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
  }
  g.computeVertexNormals();
  return g;
}

/** 눈사람(높이 ≈ 2.3). +z가 얼굴 방향 */
function snowmanGeometry() {
  const white = '#f3f6ff', coal = '#15151c';
  const parts = [
    paint(at(new THREE.SphereGeometry(0.62, 14, 10), 0, 0.5, 0), white),
    paint(at(new THREE.SphereGeometry(0.44, 14, 10), 0, 1.25, 0), white),
    paint(at(new THREE.SphereGeometry(0.31, 14, 10), 0, 1.86, 0), white),
    paint(at(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 12), 0, 2.28, 0), coal),
    paint(at(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14), 0, 2.1, 0), coal),
    paint(at(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 12), 0, 2.15, 0), '#c8102e'),
  ];
  const nose = new THREE.ConeGeometry(0.05, 0.3, 8); nose.rotateX(Math.PI / 2);
  parts.push(paint(at(nose, 0, 1.84, 0.42), '#ff7a1a'));
  for (const s of [-1, 1]) parts.push(paint(at(new THREE.SphereGeometry(0.04, 6, 4), s * 0.1, 1.95, 0.27), coal));
  for (const y of [1.1, 1.3, 1.5]) parts.push(paint(at(new THREE.SphereGeometry(0.045, 6, 4), 0, y, 0.43 - Math.abs(y - 1.25) * 0.3), coal));
  const scarf = new THREE.TorusGeometry(0.3, 0.07, 6, 16); scarf.rotateX(Math.PI / 2);
  parts.push(paint(at(scarf, 0, 1.6, 0), '#c8102e'));
  const tail = new THREE.BoxGeometry(0.14, 0.4, 0.05); tail.rotateZ(0.2);
  parts.push(paint(at(tail, 0.18, 1.4, 0.3), '#c8102e'));
  for (const s of [-1, 1]) {
    const arm = new THREE.CylinderGeometry(0.025, 0.03, 0.9, 5);
    arm.rotateZ(s * 1.0);
    parts.push(paint(at(arm, s * 0.72, 1.45, 0), '#4a3021'));
  }
  return merge(parts);
}

/** 리본을 두른 선물 상자(바닥이 y=0, 한 변 1) */
function giftGeometry(box, ribbon) {
  const parts = [
    paint(at(new THREE.BoxGeometry(1, 1, 1), 0, 0.5, 0), box),
    paint(at(new THREE.BoxGeometry(1.02, 1.02, 0.16), 0, 0.5, 0), ribbon),
    paint(at(new THREE.BoxGeometry(0.16, 1.02, 1.02), 0, 0.5, 0), ribbon),
  ];
  for (const s of [-1, 1]) {
    const bow = new THREE.TorusGeometry(0.14, 0.045, 6, 12);
    bow.rotateY(Math.PI / 2); bow.rotateZ(s * 0.6);
    parts.push(paint(at(bow, s * 0.12, 1.1, 0), ribbon));
  }
  return merge(parts);
}

/** 오각 별 */
function starGeometry(R = 1, r = 0.42, depth = 0.3) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r : R;
    i ? s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad) : s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 통나무 오두막(폭 6, 깊이 5). 빛나는 창문은 따로 돌려준다 */
function cabinGeometry() {
  const logs = [];
  const wood = new THREE.Color('#6e4528'), wood2 = new THREE.Color('#5a361e');
  for (let k = 0; k < 7; k++) {
    for (const [w, d, x, z] of [[6.3, 0.48, 0, 2.5], [6.3, 0.48, 0, -2.5], [0.48, 5.3, 3, 0], [0.48, 5.3, -3, 0]]) {
      const lg = new THREE.BoxGeometry(w, 0.46, d);
      logs.push(paint(at(lg, x, 0.25 + k * 0.48, z), k % 2 ? wood : wood2));
    }
  }
  const gable = new THREE.CylinderGeometry(1.75, 1.75, 5.2, 3, 1); // 세모 박공벽
  gable.rotateX(Math.PI / 2); gable.rotateZ(Math.PI / 2); gable.rotateY(Math.PI / 2);
  logs.push(paint(at(gable.scale(1.65, 0.75, 1), 0, 3.35 + 0.65, 0), wood2));
  for (const s of [-1, 1]) {
    const slab = new THREE.BoxGeometry(7.2, 0.28, 3.6);
    slab.rotateX(s * 0.62);
    logs.push(paint(at(slab, 0, 4.3, s * 1.45), '#7c2222'));
  }
  logs.push(paint(at(new THREE.BoxGeometry(0.8, 2.2, 0.8), 1.8, 5.0, -1.0), '#6d6a72'));
  logs.push(paint(at(new THREE.BoxGeometry(1.1, 2.0, 0.1), 0, 1.0, 2.76), '#3a2214'));
  const wreath = new THREE.TorusGeometry(0.34, 0.11, 6, 14);
  logs.push(paint(at(wreath, 0, 2.35, 2.84), '#1f5a32'));
  logs.push(paint(at(new THREE.SphereGeometry(0.1, 6, 4), 0, 2.02, 2.92), '#c8102e'));
  const body = merge(logs);
  const wins = [];
  for (const x of [-1.9, 1.9]) wins.push(at(new THREE.PlaneGeometry(1.0, 0.9), x, 1.6, 2.77));
  for (const z of [-1, 1]) { const w = new THREE.PlaneGeometry(1.0, 0.9); w.rotateY(Math.PI / 2); wins.push(at(w, 3.26, 1.6, z)); }
  for (const z of [-1, 1]) { const w = new THREE.PlaneGeometry(1.0, 0.9); w.rotateY(-Math.PI / 2); wins.push(at(w, -3.26, 1.6, z)); }
  return { body, windows: mergeGeometries(wins.map((w) => w.toNonIndexed())) };
}

function placeOK(track, x, z, minDist) {
  track.nearest(x, z, near);
  return near.dist > minDist;
}

const BULB_COLORS = [
  [5, 0.35, 0.3], [0.4, 4.2, 0.9], [5, 3.2, 0.6], [0.6, 1.4, 5.5], [4.2, 3.8, 3.2], [4.5, 0.6, 3.2],
].map((c) => new THREE.Color(...c));
const BALL_COLORS = ['#d01c2c', '#e8b923', '#2a56d6', '#d8dce6', '#1e8a46', '#b02ccf'].map((c) => new THREE.Color(c));

export function buildProps(track, heightFn, seed = 11) {
  const rnd = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'props';
  const time = { value: 0 };

  // 전구(반짝임)와 장식볼(광택). 모든 나무·줄 조명이 한 메시를 공유한다
  const MAX_BULBS = 8192, MAX_BALLS = 2400;
  const festival = { value: new THREE.Vector3(0, 0, 215) };
  const bulbs = new THREE.InstancedMesh(new THREE.PlaneGeometry(), twinkleMat(time, festival), MAX_BULBS);
  const balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.21, metalness: 0.25, emissive: '#000000' }), MAX_BALLS);
  bulbs.count = 0; balls.count = 0;
  bulbs.name = 'fairy-lights'; balls.name = 'baubles';
  const addBulb = (x, y, z, size, color) => {
    if (bulbs.count >= MAX_BULBS) return;
    tmpM.compose(tmpP.set(x, y, z), tmpQ.identity(), tmpS.set(size, size, size));
    bulbs.setMatrixAt(bulbs.count, tmpM); bulbs.setColorAt(bulbs.count++, color);
  };
  const addBall = (x, y, z, size, color) => {
    if (balls.count >= MAX_BALLS) return;
    tmpM.compose(tmpP.set(x, y, z), tmpQ.identity(), tmpS.set(size, size, size));
    balls.setMatrixAt(balls.count, tmpM); balls.setColorAt(balls.count++, color);
  };
  /** 나무(원점 x,y,z, 크기 sc) 층마다 장식볼, 나선으로 전구 */
  const decorate = (tiers, x, y, z, sc, rot, nBulb, ballSize, bulbSize) => {
    tiers.forEach((t, k) => {
      const n = Math.max(4, Math.round(t.r * 26));
      for (let j = 0; j < n; j++) {
        const a = rot + (j / n) * Math.PI * 2 + k * 0.7;
        const rr = t.r * 0.9 * sc;
        addBall(x + Math.cos(a) * rr, y + (t.y0 - 0.012) * sc, z + Math.sin(a) * rr, ballSize, BALL_COLORS[(j + k) % BALL_COLORS.length]);
      }
    });
    for (let j = 0; j < nBulb; j++) {
      const f = j / nBulb;
      const yy = 0.16 + f * 0.7;
      // 이 높이에서 가장 바깥 층의 반지름(층 아래쪽일수록 넓다)
      let rr = 0.02;
      for (const t of tiers) if (yy >= t.y0 && yy <= t.y0 + t.h) rr = Math.max(rr, t.r * (1 - (yy - t.y0) / t.h));
      const a = rot + f * Math.PI * 2 * 6;
      addBulb(x + Math.cos(a) * (rr + 0.012) * sc, y + yy * sc, z + Math.sin(a) * (rr + 0.012) * sc, bulbSize, BULB_COLORS[j % BULB_COLORS.length]);
    }
  };

  const gifts = [
    ['#c8102e', '#ffd23f'], ['#1f7a3a', '#f2f2f6'], ['#2b4fb8', '#f2c94c'],
    ['#f5f5f5', '#d62839'], ['#7b2cbf', '#d9d9e3'], ['#ffb703', '#c8102e'],
  ].map(([b, r]) => giftGeometry(b, r));
  const giftMat = snowyMat({ vertexColors: true, roughness: 0.5 }, 0.8, 0.95);
  const giftMeshes = gifts.map((g) => {
    const m = new THREE.InstancedMesh(g, giftMat, 80);
    m.count = 0; m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  });
  const addGift = (x, z, sc) => {
    const m = giftMeshes[Math.floor(rnd() * giftMeshes.length)];
    if (m.count >= 80) return;
    tmpQ.setFromAxisAngle(UP, rnd() * 6.28);
    tmpS.set(sc * (0.8 + rnd() * 0.5), sc * (0.6 + rnd() * 0.7), sc * (0.8 + rnd() * 0.5));
    tmpM.compose(tmpP.set(x, heightFn(x, z) - 0.05, z), tmpQ, tmpS);
    m.setMatrixAt(m.count++, tmpM);
  };

  // --- 전나무 숲(형태 4종 × 인스턴스). 노이즈로 군락을 이룬다
  const treeMat = snowyMat({ vertexColors: true, roughness: 0.9, flatShading: true }, 0.42, 0.62);
  const treeGeos = [pineGeometry(rnd, 4), pineGeometry(rnd, 5), pineGeometry(rnd, 4), pineGeometry(rnd, 6)];
  const PER_TREE = 420;
  // 주로에서 멀어 절대 근접하지 않는 숲은 눈 덮인 세 층의 실루엣만 남긴다.
  const distantGeo = merge([0,1,2].map(k => paint(at(
    new THREE.ConeGeometry(0.38 - k * 0.076, 0.49, 7, 1, true), 0, 0.32 + k * 0.22, 0),
    ['#244555','#517381','#bbd1e6'][k])));
  const distant = new THREE.InstancedMesh(distantGeo,
    new THREE.MeshLambertMaterial({vertexColors:true, flatShading:true}), PER_TREE * treeGeos.length);
  distant.count = 0;
  group.add(distant);
  for (const g of treeGeos) {
    const im = new THREE.InstancedMesh(g, treeMat, PER_TREE);
    im.castShadow = true; im.receiveShadow = true; im.count = 0;
    for (let tries = 0, placed = 0; placed < PER_TREE && tries < 6000; tries++) {
      const s = rnd() * track.length;
      track.sample(s, tmpP, null, tmpS);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = CLEAR + 2 + Math.pow(rnd(), 1.35) * 430;
      const x = tmpP.x + tmpS.x * side * off + (rnd() - 0.5) * 30;
      const z = tmpP.z + tmpS.z * side * off + (rnd() - 0.5) * 30;
      const dens = 0.18 + 0.82 * smoothstep(-0.12, 0.22, fbm(x * 0.0055 + 3, z * 0.0055 - 1, 3));
      if (rnd() > dens || !placeOK(track, x, z, CLEAR + 2)) continue;
      const batch = near.dist > 115 ? distant : im;
      const sc = 7 + rnd() * 9;
      tmpQ.setFromAxisAngle(UP, rnd() * 6.28);
      tmpM.compose(new THREE.Vector3(x, heightFn(x, z) - 0.3, z), tmpQ, tmpS.set(sc * (0.85 + rnd() * 0.3), sc, sc * (0.85 + rnd() * 0.3)));
      batch.setMatrixAt(batch.count++, tmpM);
      placed++;
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  // --- 경주로 가까이 장식한 트리들(장식볼 + 전구 + 선물)
  const decoGeo = treeGeos[1];
  const deco = new THREE.InstancedMesh(decoGeo, treeMat, 48);
  deco.castShadow = true; deco.receiveShadow = true; deco.count = 0;
  for (let i = 0; i < 48; i++) {
    const s = (i + 0.5) * (track.length / 48) + (rnd() - 0.5) * 8;
    track.sample(s, tmpP, null, tmpS);
    const side = i % 2 ? 1 : -1;
    const off = CLEAR + 3 + rnd() * 6;
    const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
    if (!placeOK(track, x, z, CLEAR + 1)) continue;
    const sc = 6 + rnd() * 2.5, rot = rnd() * 6.28, y = heightFn(x, z) - 0.3;
    tmpQ.setFromAxisAngle(UP, rot);
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, tmpS.set(sc, sc, sc));
    deco.setMatrixAt(deco.count++, tmpM);
    // 장식은 회전과 무관하게 원뿔 둘레에 배치한다(층 반지름의 들쭉날쭉함은 무시)
    decorate(decoGeo.userData.tiers, x, y, z, sc, rot, 70, 0.17, 0.075);
    const ng = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < ng; k++) {
      const a = rnd() * 6.28, r = sc * 0.3 + rnd() * 1.2;
      addGift(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.5 + rnd() * 0.5);
    }
  }
  deco.instanceMatrix.needsUpdate = true; deco.computeBoundingSphere();
  group.add(deco);

  // --- 출발선 안쪽의 거대한 크리스마스트리와 별, 선물 더미
  {
    const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
    track.sample(10, p, t, r);
    // 원점(내야) 쪽으로
    const side = r.x * -p.x + r.z * -p.z > 0 ? 1 : -1;
    const x = p.x + r.x * side * 46, z = p.z + r.z * side * 46;
    const y = heightFn(x, z) - 0.5, SC = 36;
    const bigGeo = pineGeometry(mulberry32(77), 8);
    const big = new THREE.Mesh(bigGeo, treeMat);
    big.position.set(x, y, z); big.scale.set(SC, SC, SC);
    big.castShadow = true; big.receiveShadow = true;
    group.add(big);
    decorate(bigGeo.userData.tiers, x, y, z, SC, 0.3, 520, 0.55, 0.2);
    const star = new THREE.Mesh(starGeometry(2.2, 0.95, 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5, 1.6) }));
    const topY = bigGeo.userData.tiers.at(-1);
    star.position.set(x, y + (topY.y0 + topY.h) * SC + 1.6, z);
    star.userData.spin = true; star.userData.flicker = true;
    group.add(star);
    for (let k = 0; k < 26; k++) {
      const a = rnd() * 6.28, rr = 5 + rnd() * 9;
      addGift(x + Math.cos(a) * rr, z + Math.sin(a) * rr, 1 + rnd() * 1.4);
    }
    group.userData.bigTree = new THREE.Vector3(x, y, z);
  }

  // --- 눈 덮인 바위(인스턴스)
  const rockMat = snowyMat({ color: '#5d6378', roughness: 0.9, flatShading: true }, 0.35, 0.6);
  const rockGeos = [rockGeometry(1.3), rockGeometry(5.1), rockGeometry(9.7)];
  const ROCKS = 110;
  const rockMeshes = rockGeos.map((g) => {
    const m = new THREE.InstancedMesh(g, rockMat, ROCKS);
    m.castShadow = true; m.receiveShadow = true; m.count = 0;
    group.add(m);
    return m;
  });
  for (let i = 0, tries = 0; i < ROCKS * 3 && tries < 8000; tries++) {
    const s = rnd() * track.length;
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = CLEAR + Math.pow(rnd(), 1.5) * 300;
    const x = tmpP.x + tmpS.x * side * off + (rnd() - 0.5) * 20;
    const z = tmpP.z + tmpS.z * side * off + (rnd() - 0.5) * 20;
    const big = rnd() < 0.1;
    if (!placeOK(track, x, z, big ? 70 : CLEAR)) continue;
    const sc = big ? 4 + rnd() * 8 : 0.5 + Math.pow(rnd(), 2) * 2.2;
    const m = rockMeshes[i % 3];
    tmpQ.setFromEuler(new THREE.Euler(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4));
    tmpS.set(sc * (0.8 + rnd() * 0.6), sc * (0.6 + rnd() * 0.5), sc * (0.8 + rnd() * 0.6));
    tmpM.compose(new THREE.Vector3(x, heightFn(x, z) + sc * 0.05, z), tmpQ, tmpS);
    m.setMatrixAt(m.count++, tmpM);
    i++;
  }
  rockMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); });

  // --- 눈 쌓인 작은 덤불(갓길 바깥)
  const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 1),
    snowyMat({ color: '#244a33', roughness: 1, flatShading: true }, 0.2, 0.55), 600);
  bush.count = 0; bush.castShadow = true;
  for (let tries = 0; bush.count < 600 && tries < 6000; tries++) {
    const s = rnd() * track.length;
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = TRACK_WIDTH / 2 + 5.5 + Math.pow(rnd(), 1.8) * 120;
    const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
    if (!placeOK(track, x, z, TRACK_WIDTH / 2 + 5)) continue;
    const sc = 0.5 + rnd() * 1.1;
    tmpQ.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0));
    tmpM.compose(new THREE.Vector3(x, heightFn(x, z) + sc * 0.2, z), tmpQ, tmpS.set(sc, sc * 0.7, sc));
    bush.setMatrixAt(bush.count++, tmpM);
  }
  bush.instanceMatrix.needsUpdate = true; bush.computeBoundingSphere();
  group.add(bush);

  // --- 눈사람: 경주로를 바라본다
  const snowman = new THREE.InstancedMesh(snowmanGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 44);
  snowman.count = 0; snowman.castShadow = true; snowman.receiveShadow = true;
  for (let tries = 0; snowman.count < 44 && tries < 3000; tries++) {
    const s = rnd() * track.length;
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = CLEAR + 1 + Math.pow(rnd(), 1.5) * 60;
    const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
    if (!placeOK(track, x, z, CLEAR)) continue;
    const sc = 1 + rnd() * 0.7;
    // 얼굴(+z)이 경주로 쪽을 보도록
    tmpQ.setFromAxisAngle(UP, Math.atan2(-tmpS.x * side, -tmpS.z * side) + (rnd() - 0.5) * 0.8);
    tmpM.compose(new THREE.Vector3(x, heightFn(x, z) - 0.15, z), tmpQ, new THREE.Vector3(sc, sc, sc));
    snowman.setMatrixAt(snowman.count++, tmpM);
    if (rnd() < 0.4) addGift(x + (rnd() - 0.5) * 3, z + (rnd() - 0.5) * 3, 0.5 + rnd() * 0.4);
  }
  snowman.instanceMatrix.needsUpdate = true; snowman.computeBoundingSphere();
  group.add(snowman);

  // --- 창문이 따뜻하게 빛나는 통나무 오두막
  const cab = cabinGeometry();
  const NCAB = 12;
  const cabins = new THREE.InstancedMesh(cab.body, snowyMat({ vertexColors: true, roughness: 0.85 }, 0.3, 0.5), NCAB);
  const windows = new THREE.InstancedMesh(cab.windows, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.0, 0.75), side: THREE.DoubleSide }), NCAB);
  cabins.count = 0; windows.count = 0; cabins.castShadow = true; cabins.receiveShadow = true;
  for (let tries = 0; cabins.count < NCAB && tries < 3000; tries++) {
    const s = (cabins.count + rnd()) * (track.length / NCAB);
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = CLEAR + 14 + rnd() * 70;
    const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
    if (!placeOK(track, x, z, CLEAR + 10)) continue;
    // 경사가 심한 곳은 피한다
    const h0 = heightFn(x, z);
    const slope = Math.max(...[[4, 0], [-4, 0], [0, 4], [0, -4]].map(([dx, dz]) => Math.abs(heightFn(x + dx, z + dz) - h0)));
    if (slope > 1.6) continue;
    tmpQ.setFromAxisAngle(UP, Math.atan2(-tmpS.x * side, -tmpS.z * side));
    tmpM.compose(new THREE.Vector3(x, h0 - 0.6, z), tmpQ, new THREE.Vector3(1, 1, 1));
    cabins.setMatrixAt(cabins.count++, tmpM);
    windows.setMatrixAt(windows.count++, tmpM);
    for (let k = 0; k < 3; k++) addGift(x + (rnd() - 0.5) * 9, z + (rnd() - 0.5) * 9, 0.5 + rnd() * 0.5);
  }
  for (const m of [cabins, windows]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); group.add(m); }

  // --- 사탕지팡이 기둥(25m 간격) + 기둥 사이 처진 줄 전구
  const hookPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 2.3, 0)];
  for (let k = 0; k <= 8; k++) {
    const a = Math.PI - (k / 8) * Math.PI;
    hookPts.push(new THREE.Vector3(0.34 + Math.cos(a) * 0.34, 2.3 + Math.sin(a) * 0.34, 0));
  }
  hookPts.push(new THREE.Vector3(0.68, 2.1, 0));
  const caneGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hookPts), 28, 0.075, 6, false);
  const nPoles = Math.floor(track.length / 25);
  const canes = new THREE.InstancedMesh(caneGeo, candyMat(14), nPoles * 2);
  canes.castShadow = true;
  const tang = new THREE.Vector3();
  const tops = [[], []];
  let k = 0;
  const POLE_OFF = TRACK_WIDTH / 2 + 2.2;
  for (let i = 0; i < nPoles; i++) {
    const s = (i * track.length) / nPoles;
    track.sample(s, tmpP, tang, tmpS);
    [-1, 1].forEach((side, si) => {
      const x = tmpP.x + tmpS.x * side * POLE_OFF, z = tmpP.z + tmpS.z * side * POLE_OFF;
      const y = heightFn(x, z);
      // 고리(+x)가 경주로 쪽으로 굽도록
      const dx = -tmpS.x * side, dz = -tmpS.z * side;
      tmpQ.setFromAxisAngle(UP, Math.atan2(-dz, dx));
      tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, new THREE.Vector3(1, 1, 1));
      canes.setMatrixAt(k++, tmpM);
      tops[si].push(new THREE.Vector3(x, y + 2.45, z));
    });
  }
  canes.instanceMatrix.needsUpdate = true; canes.computeBoundingSphere();
  group.add(canes);

  const wire = [];
  for (const line of tops) {
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[(i + 1) % line.length];
      const span = a.distanceTo(b), n = Math.max(6, Math.round(span / 1.3));
      let prev = a;
      for (let j = 1; j <= n; j++) {
        const f = j / n;
        const q = new THREE.Vector3().lerpVectors(a, b, f);
        q.y -= 0.55 * 4 * f * (1 - f);
        wire.push(prev.x, prev.y, prev.z, q.x, q.y, q.z);
        prev = q;
        if (j < n) addBulb(q.x, q.y - 0.07, q.z, 0.085, BULB_COLORS[(i * n + j) % 5]);
      }
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  group.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#1a3324' })));

  // --- 출발·결승 아치
  group.add(buildArch(track, heightFn, time, addBulb));

  for (const m of [bulbs, balls]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  }
  giftMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); });

  return { group, time, festival };
}

function buildArch(track, heightFn, time, addBulb) {
  const g = new THREE.Group();
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
  track.sample(0, p, t, r);
  const W = TRACK_WIDTH + 4;
  const towerGeo = new THREE.CylinderGeometry(0.85, 0.95, 11, 20, 1);
  towerGeo.translate(0, 5.5, 0);
  const candy = candyMat(9);
  const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6.5, 4.6, 1.4) });
  const starGeo = starGeometry(1.1, 0.48, 0.35);
  const rotY = Math.atan2(-r.z, r.x);
  for (const side of [-1, 1]) {
    const x = p.x + r.x * side * W / 2, z = p.z + r.z * side * W / 2;
    const tw = new THREE.Mesh(towerGeo, candy);
    tw.position.set(x, heightFn(x, z) - 0.5, z);
    tw.castShadow = true; tw.receiveShadow = true;
    g.add(tw);
    // 기둥 꼭대기의 금빛 공과 별
    const knob = new THREE.Mesh(new THREE.SphereGeometry(1.15, 18, 12), new THREE.MeshStandardMaterial({ color: '#e8b923', metalness: 0.8, roughness: 0.25 }));
    knob.position.copy(tw.position).add(new THREE.Vector3(0, 11.6, 0));
    knob.castShadow = true;
    g.add(knob);
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.copy(tw.position).add(new THREE.Vector3(0, 13.6, 0));
    star.rotation.y = rotY;
    star.userData.flicker = true;
    g.add(star);
    // 기둥을 감고 올라가는 전구
    for (let j = 0; j < 60; j++) {
      const f = j / 60, a = f * Math.PI * 2 * 5;
      addBulb(tw.position.x + Math.cos(a) * 1.0, tw.position.y + 0.6 + f * 10.2, tw.position.z + Math.sin(a) * 1.0, 0.12, BULB_COLORS[j % BULB_COLORS.length]);
    }
  }
  // 가로 현수막: 셰이더로 빨강·초록 줄무늬 + 금빛 띠 + 가장자리 전구
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(W, 2.2, 0.5),
    new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);}',
      fragmentShader: /* glsl */ `uniform float uTime; varying vec2 vUv;
        void main(){
          float c = mod(floor(vUv.x * 30.0) + floor(vUv.y * 3.0), 2.0);
          vec3 col = mix(vec3(0.55, 0.02, 0.05), vec3(0.95, 0.95, 0.92), c);
          float band = smoothstep(0.08, 0.0, abs(vUv.y - 0.5) - 0.12);
          col = mix(col, vec3(3.0, 2.1, 0.5), band);
          // 위·아래 가장자리를 따라 깜빡이는 전구 점
          vec2 q = vec2(fract(vUv.x * 40.0) - 0.5, (abs(vUv.y - 0.5) - 0.42) * 6.0);
          float dot = smoothstep(0.22, 0.12, length(q));
          float id = floor(vUv.x * 40.0);
          vec3 bc = mod(id, 3.0) < 1.0 ? vec3(4.0, 0.4, 0.3) : (mod(id, 3.0) < 2.0 ? vec3(0.4, 3.6, 0.8) : vec3(4.0, 3.0, 0.8));
          col = mix(col, bc * (0.4 + 0.6 * step(0.0, sin(uTime * 4.0 + id * 1.7))), dot);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  banner.position.set(p.x, p.y + 9.8, p.z);
  banner.rotation.y = rotY;
  banner.castShadow = true;
  g.add(banner);
  // 현수막 위에 쌓인 눈
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, W - 0.6, 4, 8), new THREE.MeshStandardMaterial({ color: '#f2f5ff', roughness: 0.8 }));
  cap.rotation.set(0, rotY, Math.PI / 2);
  cap.scale.set(1, 1, 1.3);
  cap.position.set(p.x, p.y + 11.0, p.z);
  g.add(cap);
  // 양면에 리스(화환)와 빨간 리본
  const wreathMat = snowyMat({ color: '#1d5a34', roughness: 0.8, flatShading: true }, 0.5, 0.8);
  const bowMat = new THREE.MeshStandardMaterial({ color: '#d01c2c', roughness: 0.4 });
  for (const f of [-1, 1]) {
    const o = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY)).multiplyScalar(f * 0.45);
    const wr = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.36, 7, 20), wreathMat);
    wr.position.set(p.x + o.x, p.y + 9.8, p.z + o.z);
    wr.rotation.y = rotY;
    g.add(wr);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.1, 6, 12), bowMat);
    bow.position.copy(wr.position).add(new THREE.Vector3(0, -1.2, 0)).addScaledVector(o, 0.4);
    bow.rotation.y = rotY;
    g.add(bow);
    for (let j = 0; j < 16; j++) {
      const a = (j / 16) * Math.PI * 2;
      addBulb(wr.position.x + Math.cos(rotY) * Math.cos(a) * 1.25 + o.x * 0.7, wr.position.y + Math.sin(a) * 1.25, wr.position.z - Math.sin(rotY) * Math.cos(a) * 1.25 + o.z * 0.7, 0.1, BULB_COLORS[(j % 3) * 2]);
    }
  }
  g.name = 'arch';
  return g;
}

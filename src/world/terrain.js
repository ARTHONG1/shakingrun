import * as THREE from 'three';
import { mulberry32, noise2, fbm, smoothstep, lerp, clamp } from '../noise.js';

export const TRACK_WIDTH = 16; // 주로 폭(m)
const SHOULDER = 5; // 주로 바깥 갓길

/** 닫힌 루프 경주로. 호 길이(s)로 위치·방향을 조회한다. */
export class Track {
  constructor(seed = 7) {
    const rnd = mulberry32(seed);
    const pts = [];
    const n = 14;
    const ph1 = rnd() * 6.28, ph2 = rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const r = 165 * (1 + 0.22 * Math.sin(2 * t + ph1) + 0.1 * Math.sin(3 * t + ph2));
      const x = Math.cos(t) * r * 1.45;
      const z = Math.sin(t) * r;
      const y = 2 + 5 * noise2(Math.cos(t) * 1.3 + 4, Math.sin(t) * 1.3 - 2);
      pts.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const N = 4096;
    const sp = curve.getSpacedPoints(N); // N+1개, 마지막 = 처음
    this.N = N;
    this.px = new Float32Array(N + 1);
    this.py = new Float32Array(N + 1);
    this.pz = new Float32Array(N + 1);
    let L = 0;
    for (let i = 0; i <= N; i++) {
      this.px[i] = sp[i].x; this.py[i] = sp[i].y; this.pz[i] = sp[i].z;
      if (i > 0) L += sp[i].distanceTo(sp[i - 1]);
    }
    this.length = L;
    this.ds = L / N;
    // 방향(수평 탄젠트)
    this.tx = new Float32Array(N + 1);
    this.tz = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    // 시작선이 직선 구간에 오도록, 곡률이 가장 작은 지점을 s=0으로 회전
    let best = 0, bestK = 1e9;
    for (let i = 0; i < N; i += 8) {
      let k = 0;
      for (let j = -40; j <= 40; j += 8) {
        const a = (i + j + N) % N, b = (i + j + 8 + N) % N;
        k += Math.abs(this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b]);
      }
      if (k < bestK) { bestK = k; best = i; }
    }
    this._rotate(best);
    this._buildGrid();
  }

  _rotate(off) {
    const N = this.N;
    for (const key of ['px', 'py', 'pz', 'tx', 'tz']) {
      const src = this[key], dst = new Float32Array(N + 1);
      for (let i = 0; i < N; i++) dst[i] = src[(i + off) % N];
      dst[N] = dst[0];
      this[key] = dst;
    }
  }

  /** s(m)에서의 중심선 위치, 진행 방향, 오른쪽 벡터 */
  sample(s, outPos, outTan, outRight) {
    const L = this.length;
    s = ((s % L) + L) % L;
    const f = s / this.ds;
    const i = Math.floor(f), t = f - i, j = i + 1;
    if (outPos) outPos.set(lerp(this.px[i], this.px[j], t), lerp(this.py[i], this.py[j], t), lerp(this.pz[i], this.pz[j], t));
    let tx = lerp(this.tx[i], this.tx[j], t), tz = lerp(this.tz[i], this.tz[j], t);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    if (outTan) outTan.set(tx, 0, tz);
    if (outRight) outRight.set(-tz, 0, tx);
  }

  _buildGrid() {
    // 거리 변환(chamfer)으로 전 영역의 최근접 중심선 표본 인덱스를 미리 계산
    const R = 6, H = 1900, G = Math.ceil((H * 2) / R);
    this.gRes = R; this.gHalf = H; this.gN = G;
    const idx = new Int32Array(G * G).fill(-1);
    const dist = new Float32Array(G * G).fill(1e12);
    const cx = (i) => -H + (i + 0.5) * R;
    const d2 = (cell, si) => {
      const gx = cell % G, gz = (cell / G) | 0;
      const ex = this.px[si] - cx(gx), ez = this.pz[si] - cx(gz);
      return ex * ex + ez * ez;
    };
    for (let i = 0; i < this.N; i++) {
      const gx = Math.floor((this.px[i] + H) / R), gz = Math.floor((this.pz[i] + H) / R);
      if (gx < 0 || gz < 0 || gx >= G || gz >= G) continue;
      const c = gz * G + gx, d = d2(c, i);
      if (d < dist[c]) { dist[c] = d; idx[c] = i; }
    }
    const relax = (c, n) => {
      const si = idx[n];
      if (si < 0) return;
      const d = d2(c, si);
      if (d < dist[c]) { dist[c] = d; idx[c] = si; }
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
        const c = z * G + x;
        if (x > 0) relax(c, c - 1);
        if (z > 0) { relax(c, c - G); if (x > 0) relax(c, c - G - 1); if (x < G - 1) relax(c, c - G + 1); }
      }
      for (let z = G - 1; z >= 0; z--) for (let x = G - 1; x >= 0; x--) {
        const c = z * G + x;
        if (x < G - 1) relax(c, c + 1);
        if (z < G - 1) { relax(c, c + G); if (x < G - 1) relax(c, c + G + 1); if (x > 0) relax(c, c + G - 1); }
      }
    }
    this.gIdx = idx;
  }

  /** 가장 가까운 중심선까지의 수평 거리와 높이 */
  nearest(x, z, out) {
    const G = this.gN, R = this.gRes, H = this.gHalf, N = this.N;
    const gx = Math.min(G - 1, Math.max(0, Math.floor((x + H) / R)));
    const gz = Math.min(G - 1, Math.max(0, Math.floor((z + H) / R)));
    let bi = this.gIdx[gz * G + gx];
    const dd = (i) => { const ex = this.px[i] - x, ez = this.pz[i] - z; return ex * ex + ez * ez; };
    let bd = dd(bi);
    // 거친 탐색 후 정밀 탐색
    for (const [span, step] of [[48, 6], [6, 1]]) {
      const c = bi;
      for (let k = -span; k <= span; k += step) {
        const i = (c + k + N) % N, d = dd(i);
        if (d < bd) { bd = d; bi = i; }
      }
    }
    out.dist = Math.sqrt(bd);
    out.y = this.py[bi];
    out.i = bi;
    return out;
  }
}

/** 원래 사막 높이(평탄화 전) */
export function duneHeight(x, z) {
  const wx = x + 70 * fbm(x * 0.0019, z * 0.0019, 3);
  const wz = z + 70 * fbm(x * 0.0019 + 7.1, z * 0.0019 - 3.3, 3);
  const r1 = 1 - Math.abs(noise2(wx * 0.0052, wz * 0.0031));
  const r2 = 1 - Math.abs(noise2(wx * 0.011 + 3, wz * 0.007 - 5));
  const big = fbm(x * 0.0011, z * 0.0011, 4);
  return 22 * r1 * r1 * r1 + 7 * r2 * r2 + 26 * big + 1.6 * fbm(x * 0.03, z * 0.03, 2);
}

/** 경주로 주변을 평탄화한 최종 지형 높이 */
export function makeHeightFn(track) {
  const near = { dist: 0, y: 0, i: 0 };
  return function height(x, z) {
    track.nearest(x, z, near);
    const d = near.dist;
    const dune = duneHeight(x, z);
    const amp = lerp(0.3, 1, smoothstep(30, 320, d));
    const dh = dune * amp;
    const flatY = near.y - 0.18;
    const t = smoothstep(TRACK_WIDTH / 2 + SHOULDER, TRACK_WIDTH / 2 + SHOULDER + 45, d);
    // 평탄면과 사구 사이를 사구 높이 기준으로 부드럽게 이음
    return lerp(flatY, Math.max(dh, flatY - 1), t);
  };
}

const SAND_GLSL = /* glsl */ `
float sHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(sHash(i), sHash(i+vec2(1,0)), u.x), mix(sHash(i+vec2(0,1)), sHash(i+vec2(1,1)), u.x), u.y);
}
`;

export function buildTerrain(track, heightFn) {
  const SIZE = 3200, SEG = 480;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const low = new THREE.Color('#b8653c'), mid = new THREE.Color('#d98b55'), high = new THREE.Color('#f0b47c');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightFn(x, z);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i), ny = nrm.getY(i);
    const x = pos.getX(i), z = pos.getZ(i);
    const t = clamp((h + 5) / 60, 0, 1);
    c.copy(low).lerp(mid, smoothstep(0, 0.45, t)).lerp(high, smoothstep(0.45, 1, t));
    // 경사면은 조금 더 짙게
    c.multiplyScalar(lerp(0.78, 1.0, smoothstep(0.75, 0.97, ny)));
    const v = 0.92 + 0.12 * noise2(x * 0.013, z * 0.013);
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSandW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandW;\n' + SAND_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = sNoise(vSandW.xz * 3.1) * 0.5 + sNoise(vSandW.xz * 11.0) * 0.5;
        diffuseColor.rgb *= 0.9 + 0.16 * grain;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // 바람이 만든 모래 물결
          vec2 p = vSandW.xz;
          float w = p.x * 0.55 + p.y * 0.32 + sNoise(p * 0.05) * 6.0;
          float dist = length(vSandW - cameraPosition);
          float fade = 1.0 - smoothstep(30.0, 140.0, dist);
          vec2 g = vec2(0.55, 0.32) * cos(w * 2.6) * 0.22 * fade;
          g += (vec2(sNoise(p * 1.7), sNoise(p * 1.7 + 9.0)) - 0.5) * 0.12 * fade;
          vec3 gw = vec3(-g.x, 0.0, -g.y);
          normal = normalize(normal + (viewMatrix * vec4(gw, 0.0)).xyz);
        }`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/** 경주로 리본 메시. aTrack = (가로 m, 진행 s m) */
export function buildTrackMesh(track) {
  const half = TRACK_WIDTH / 2 + SHOULDER;
  const across = 12;
  const along = 2400;
  const verts = [], attr = [], idx = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const s = (i / along) * track.length;
    track.sample(s, p, t, r);
    for (let j = 0; j <= across; j++) {
      const lat = lerp(-half, half, j / across);
      const edge = smoothstep(TRACK_WIDTH / 2, half, Math.abs(lat));
      verts.push(p.x + r.x * lat, p.y - 0.12 * edge + 0.02, p.z + r.z * lat);
      attr.push(lat, s);
    }
  }
  const row = across + 1;
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, a + 1, b, a + 1, b + 1, b); // 윗면이 하늘을 향하도록
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('aTrack', new THREE.Float32BufferAttribute(attr, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 });
  const W2 = (TRACK_WIDTH / 2).toFixed(2), HALF = half.toFixed(2), L = track.length.toFixed(3);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTrack;\nvarying vec2 vTrack;\nvarying vec3 vTrackW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTrack = aTrack;\nvTrackW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTrack;\nvarying vec3 vTrackW;\n' + SAND_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lat = vTrack.x, s = vTrack.y, al = abs(lat);
        vec3 clay = vec3(0.44, 0.13, 0.06);
        vec3 clay2 = vec3(0.36, 0.10, 0.05);
        vec3 sand = vec3(0.85, 0.55, 0.32);
        float g = sNoise(vTrackW.xz * 4.0) * 0.6 + sNoise(vTrackW.xz * 19.0) * 0.4;
        vec3 c = mix(clay2, clay, g);
        // 발자국에 다져진 가운데 부분
        c *= 0.92 + 0.1 * smoothstep(${W2}, 0.0, al);
        // 가장자리 흰 선
        float line = smoothstep(0.04, 0.0, abs(al - (${W2} - 0.35)) - 0.14);
        // 선 바로 안쪽은 살짝 어둡게 해 윤곽을 살린다
        c *= 1.0 - 0.18 * smoothstep(${W2} - 1.6, ${W2} - 0.5, al) * step(al, ${W2} - 0.45);
        // 100m마다 가로 표시선
        float sm = mod(s, 100.0);
        float mark = smoothstep(0.04, 0.0, abs(sm - 50.0) - 0.12) * step(al, ${W2} - 0.4) * 0.6;
        // 출발·결승 체크무늬
        float fin = step(mod(s + 0.5, ${L}), 2.4);
        float chk = mod(floor(lat / 0.8) + floor(s / 0.8), 2.0);
        c = mix(c, vec3(0.95, 0.92, 0.86), max(line, mark));
        c = mix(c, mix(vec3(0.02), vec3(0.9, 0.88, 0.84), chk), fin * step(al, ${W2} - 0.1));
        // 갓길은 모래로
        c = mix(c, sand * (0.9 + 0.15 * g), smoothstep(${W2} + 0.2, ${HALF}, al));
        diffuseColor.rgb = c;
      }`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'track';
  return mesh;
}

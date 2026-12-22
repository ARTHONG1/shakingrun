import * as THREE from 'three';
import { mulberry32, noise2, fbm, smoothstep, lerp } from '../noise.js';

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

/** 설원 높이(평탄화 전): 가까이는 완만한 눈언덕, 멀리는 눈 덮인 산맥 */
export function snowHeight(x, z) {
  const wx = x + 60 * fbm(x * 0.0017, z * 0.0017, 3);
  const wz = z + 60 * fbm(x * 0.0017 + 7.1, z * 0.0017 - 3.3, 3);
  const roll = 20 * fbm(x * 0.0022, z * 0.0022, 4) + 5 * fbm(x * 0.009 + 2, z * 0.009, 2);
  const r = 1 - Math.abs(noise2(wx * 0.0024, wz * 0.0024));
  const r2 = 1 - Math.abs(noise2(wx * 0.0061 + 3, wz * 0.0061 - 5));
  const far = smoothstep(420, 1250, Math.hypot(x / 1.35, z));
  const mountain = far * (30 + 215 * r ** 4 + 65 * r2 * r2 * r);
  return 10 + roll + mountain + 1.2 * fbm(x * 0.035, z * 0.035, 2);
}

/** 경주로 주변을 평탄화한 최종 지형 높이 */
export function makeHeightFn(track) {
  const near = { dist: 0, y: 0, i: 0 };
  return function height(x, z) {
    track.nearest(x, z, near);
    const d = near.dist;
    const hill = snowHeight(x, z);
    const amp = lerp(0.3, 1, smoothstep(30, 320, d));
    const dh = hill * amp;
    const flatY = near.y - 0.18;
    const t = smoothstep(TRACK_WIDTH / 2 + SHOULDER, TRACK_WIDTH / 2 + SHOULDER + 45, d);
    // 평탄면과 언덕 사이를 부드럽게 이음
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
// 눈 결정: 칸마다 다른 각도의 작은 거울. 해와 시선 사이 각도가 맞는 순간에만 켜진다.
float crystals(vec2 p, float size, vec3 n, vec3 h){
  vec2 cell = floor(p*size), q = fract(p*size)-0.5;
  float a = sHash(cell), b = sHash(cell+17.3), c = sHash(cell+41.9);
  vec3 facet = normalize(n+(vec3(a,b,c)-0.5)*1.5);
  return smoothstep(0.972,0.997,dot(facet,h))*step(0.62,fract(a*7.0+b*3.0))*(1.0-smoothstep(0.02,0.13,dot(q,q)));
}
// 멀어질수록 큰 결정으로 이어 바꿔 화면에서 점 크기를 비슷하게 유지한다.
float snowGlint(vec3 w, float d, vec3 n, vec3 h){
  float lod = log2(max(d,3.0)/3.0), k = floor(lod), f = lod-k;
  float size = 30.0/exp2(k);
  return mix(crystals(w.xz,size,n,h),crystals(w.xz,size*0.5,n,h),smoothstep(0.3,0.7,f))*(1.0-smoothstep(22.0,60.0,d));
}
// 높이 함수의 화면 미분으로 면 방향을 기울인다. 텍스처나 추가 표본이 필요 없다.
vec3 snowBump(vec3 p, vec3 n, float h){
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy,n), r2 = cross(n,sx);
  float det = dot(sx,r1);
  return normalize(abs(det)*n-sign(det)*(dFdx(h)*r1+dFdy(h)*r2));
}
`;

// 눈 속으로 들어온 빛은 붉은빛부터 흡수된다. 그늘 경계는 푸르게, 해를 마주 본 눈은 환하게.
const SNOW_LIGHT = (world, gain) => /* glsl */ `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 key = directionalLights[0].direction, eye = normalize(vViewPosition);
    vec3 power = directionalLights[0].color;
    float nl = dot(normal,key);
    float lit = reflectedLight.directDiffuse.g/(power.g*diffuseColor.g*RECIPROCAL_PI+0.001);
    float wrap = clamp((nl+0.5)/1.5,0.0,1.0)-clamp(nl,0.0,1.0);
    float through = pow(clamp(dot(eye,-normalize(key+normal*0.4)),0.0,1.0),5.0);
    reflectedLight.directDiffuse += power*diffuseColor.rgb*RECIPROCAL_PI*
      (vec3(0.05,0.12,0.26)*wrap+vec3(0.46,0.52,0.60)*through*smoothstep(0.05,0.35,lit));
    float glint = snowGlint(${world},length(vViewPosition),normal,normalize(key+eye));
    totalEmissiveRadiance += (power+vec3(0.18,0.22,0.32))*glint*smoothstep(0.1,0.4,lit)*${gain};
  }
  #endif`;

export function buildTerrain(track, heightFn) {
  const SIZE = 3200, SEG = 288;
  // 중앙 ±370m에는 5m 간격을 유지하고 산맥으로 갈수록 간격을 늘린다.
  const stretch = x => 0.45*x + 0.55*x*(x / (SIZE/2))**4;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  // 음지는 푸른 눈, 양지는 흰 눈, 가파른 산비탈은 바위
  const low = new THREE.Color('#b9c7e6'), high = new THREE.Color('#f4f7ff'), rock = new THREE.Color('#5a5f78');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = stretch(pos.getX(i)), z = stretch(pos.getZ(i));
    pos.setXYZ(i, x, heightFn(x, z), z);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i), ny = nrm.getY(i);
    const x = pos.getX(i), z = pos.getZ(i);
    c.copy(low).lerp(high, smoothstep(0.82, 0.99, ny) * 0.8 + 0.2 * smoothstep(0, 80, h));
    // 가파른 산은 눈이 못 쌓여 바위가 드러난다
    const bare = smoothstep(0.8, 0.6, ny + 0.08 * noise2(x * 0.02, z * 0.02)) * smoothstep(30, 90, h);
    c.lerp(rock, bare * 0.85);
    const v = 0.95 + 0.06 * noise2(x * 0.013, z * 0.013);
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSandW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandW;\n' + SAND_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = sNoise(vSandW.xz * 0.9) * 0.5 + sNoise(vSandW.xz * 6.0) * 0.5;
        diffuseColor.rgb *= 0.94 + 0.08 * grain;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // 바람이 다듬은 눈 물결(사스트루기)
          vec2 p = vSandW.xz;
          float dist = length(vSandW - cameraPosition);
          float fade = 1.0 - smoothstep(30.0, 160.0, dist);
          float w = p.x * 0.21 + p.y * 0.13 + sNoise(p * 0.04) * 5.0;
          vec2 g = vec2(0.21, 0.13) * cos(w * 2.0) * 0.35 * fade;
          g += (vec2(sNoise(p * 0.9), sNoise(p * 0.9 + 9.0)) - 0.5) * 0.1 * fade;
          vec3 gw = vec3(-g.x, 0.0, -g.y);
          normal = normalize(normal + (viewMatrix * vec4(gw, 0.0)).xyz);
        }`)
      .replace('#include <lights_fragment_end>', SNOW_LIGHT('vSandW','1.5'));
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/** 경주로 리본 메시. aTrack = (가로 m, 진행 s m) */
export function buildTrackMesh(track) {
  const half = TRACK_WIDTH / 2 + SHOULDER;
  const offsets = [-half,-11,-9.5,-8.8,-8,-4,0,4,8,8.8,9.5,11,half];
  const across = offsets.length-1;
  const along = 1800;
  const verts = [], attr = [], idx = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const s = (i / along) * track.length;
    track.sample(s, p, t, r);
    for (let j = 0; j <= across; j++) {
      const lat = offsets[j];
      const edge = smoothstep(8,9.6,Math.abs(lat)) * (1-smoothstep(9.6,half,Math.abs(lat)));
      const drift = 0.36 + 0.2 * noise2(s*0.25,lat*0.35);
      verts.push(p.x + r.x * lat, p.y + drift * edge + 0.02, p.z + r.z * lat);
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

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
  const W2 = (TRACK_WIDTH / 2).toFixed(2), HALF = half.toFixed(2), L = track.length.toFixed(3);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTrack;\nvarying vec2 vTrack;\nvarying vec3 vTrackW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTrack = aTrack;\nvTrackW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTrack;\nvarying vec3 vTrackW;\n' + SAND_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float snowH = 0.0;
      {
        float lat = vTrack.x, s = vTrack.y, al = abs(lat);
        // 다져진 눈길: 푸른빛 도는 흰색 + 밟힌 자국
        vec3 snowA = vec3(0.80, 0.85, 0.95);
        vec3 snowB = vec3(0.68, 0.74, 0.88);
        float g = sNoise(vTrackW.xz * 2.5) * 0.6 + sNoise(vTrackW.xz * 13.0) * 0.4;
        vec3 c = mix(snowB, snowA, g);
        // 여러 갈래 썰매 자국
        float rut = 0.0;
        for (int k = -2; k <= 2; k++) {
          float lx = float(k) * 2.9 + sin(s * 0.05 + float(k)) * 0.4;
          rut += 1.0-smoothstep(0.0,0.35,abs(lat-lx));
        }
        c *= 1.0 - 0.08 * rut * step(al, ${W2} - 1.0);
        // 스키장 정설차가 남기는 잔골. 원거리에서 모아레가 생기기 전에 제거한다.
        float groove = lat*48.0 + sin(s*0.4)*0.8;
        float detail = 1.0-smoothstep(0.6,3.0,fwidth(groove));
        c *= 1.0 + 0.044*cos(groove)*detail;
        // 같은 무늬를 실제 높낮이로도 쓴다: 정설 골 4mm, 썰매 자국 2.4cm, 밟혀 뭉친 눈.
        float near = 1.0-smoothstep(9.0,46.0,length(vViewPosition));
        snowH = 0.004*cos(groove)*detail+(0.016*sNoise(vTrackW.xz*4.0)+0.006*sNoise(vTrackW.xz*13.0)-0.024*rut*step(al, 8.0))*near;
        c = mix(c,vec3(0.27,0.56,0.82),smoothstep(5.7,7.6,al)*0.46);
        // 가장자리: 빨강·흰색 사탕지팡이 줄무늬
        float edgeD = abs(al - (${W2} - 0.4));
        float line = 1.0-smoothstep(0.22,0.27,edgeD);
        float candy = step(0.5, fract((s + lat * 0.6) / 1.6));
        vec3 lineC = mix(vec3(0.85, 0.06, 0.1), vec3(0.98, 0.97, 0.95), candy);
        // 100m마다 초록 가로 표시선
        float sm = mod(s, 100.0);
        float mark = (1.0-smoothstep(0.14,0.18,abs(sm - 50.0))) * step(al, ${W2} - 0.7);
        c = mix(c, vec3(0.1, 0.55, 0.28), mark * 0.85);
        // 청록색 방향 화살표 두 개와 금색 띠
        float x = abs(al-6.62);
        float arrow = abs(abs(mod(s + 0.88*x, 9.0)-4.5)-0.39);
        float aa = clamp(fwidth(s),0.025,0.18);
        float chevron = (1.0-smoothstep(0.09,0.09+aa,arrow))*(1.0-smoothstep(0.41,0.46,x));
        c = mix(c,vec3(0.025,0.55,0.68),chevron*0.85);
        c = mix(c,vec3(1.0,0.55,0.12),1.0-smoothstep(0.04,0.085,abs(al-7.19)));
        c = mix(c, lineC, line);
        // 출발·결승 체크무늬(빨강·흰색)
        float fin = max(step(mod(s + 0.5, ${L}), 2.4), step(abs(s-31.2),0.8));
        float chk = mod(floor(lat / 0.8) + floor(s / 0.8), 2.0);
        c = mix(c, mix(vec3(0.75, 0.04, 0.08), vec3(0.97), chk), fin * step(al, ${W2} - 0.1));
        // 갓길은 폭신한 눈둑
        c = mix(c, vec3(0.93, 0.95, 1.0) * (0.95 + 0.06 * g), smoothstep(${W2} + 0.2, ${HALF}, al));
        float bank = smoothstep(8.0,8.9,al)*(1.0-smoothstep(9.0,10.5,al));
        c = mix(c,vec3(0.47,0.68,0.94),0.45*bank);
        diffuseColor.rgb = c;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lateral = abs(vTrack.x)-9.9;
        float pool = exp(-0.36*lateral*lateral);
        vec3 tint = mix(vec3(0.08,0.31,0.52),vec3(0.72,0.22,0.05),0.5+0.5*cos(1.92*vTrack.y));
        totalEmissiveRadiance += tint * pool * (0.28+0.16*cos(vTrack.y*4.83));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = snowBump(-vViewPosition,normal,snowH);`)
      .replace('#include <lights_fragment_end>', SNOW_LIGHT('vTrackW','1.1'));
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'track';
  return mesh;
}

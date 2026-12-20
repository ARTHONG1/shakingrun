import * as THREE from 'three';

// 닉네임 이름표: 그림 파일 없이 실행 중에 캔버스에 글자를 써서 한 장의 아틀라스로 만든다.
// 칸 하나 = 선수 한 명. R 채널 = 글자, G 채널 = 글자 테두리.
// 머리 위 이름표(빌보드)와 가슴·등 번호판이 같은 아틀라스를 함께 쓴다.

const COLS = 4, ROWS = 10, CW = 256, CH = 100, SIZE = 1024;
const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
const GLSL_CELL = /* glsl */ `
  vec2 nameCell(float idx, vec2 uv) {
    float col = mod(idx, ${COLS}.0), row = floor(idx / ${COLS}.0);
    return vec2((col + uv.x) / ${COLS}.0, 1.0 - (row + 1.0 - uv.y) * ${CH}.0 / ${SIZE}.0);
  }`;

export class NameAtlas {
  constructor(max) {
    this.max = Math.min(max, COLS * ROWS);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, SIZE, SIZE);
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.anisotropy = 4;
    this.names = [];
    this.width = new Float32Array(this.max); // 칸 너비 대비 글자 폭(0~1)
  }

  /** 바뀐 이름만 다시 쓴다. 바뀌었으면 true */
  set(i, name) {
    if (i >= this.max || this.names[i] === name) return false;
    this.names[i] = name;
    const c = this.ctx, x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
    c.fillStyle = '#000';
    c.fillRect(x, y, CW, CH);
    let px = 66;
    c.font = `900 ${px}px ${FONT}`;
    const w = c.measureText(name).width;
    if (w > CW - 30) { px = Math.floor(px * (CW - 30) / w); c.font = `900 ${px}px ${FONT}`; }
    const tw = Math.min(w * px / 66, CW - 30);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.save();
    c.beginPath(); c.rect(x, y, CW, CH); c.clip();
    c.lineJoin = 'round';
    c.lineWidth = 12;
    c.strokeStyle = '#00ff00';
    c.strokeText(name, x + CW / 2, y + CH / 2 + 3);
    c.fillStyle = '#ff0000';
    c.fillText(name, x + CW / 2, y + CH / 2 + 3);
    c.restore();
    this.width[i] = Math.min(1, (tw + 14) / CW);
    this.tex.needsUpdate = true;
    return true;
  }
}

/** 머리 위 이름표: 팀 색 알약 위에 흰 글자. 항상 카메라를 보고, 멀수록 조금 커져 읽힌다 */
export function buildHeadTags(atlas, max) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const idx = new Float32Array(max), w = new Float32Array(max);
  for (let i = 0; i < max; i++) idx[i] = i;
  geo.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1));
  geo.setAttribute('aW', new THREE.InstancedBufferAttribute(w, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: atlas.tex } },
    vertexShader: /* glsl */ `
      attribute float aIdx, aW;
      varying vec2 vUv, vCell;
      varying vec3 vCol;
      varying float vA, vAsp;
      ${GLSL_CELL}
      void main(){
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(instanceMatrix[0].xyz);           // FPV에서 접힌 선수는 이름표도 숨김
        float d = -c.z;
        float k = clamp(d / 13.0, 1.0, 4.2);
        float fw = clamp(aW + 0.2, 0.42, 1.0);              // 글자 폭에 맞춘 알약 길이
        vAsp = ${(CW / CH).toFixed(3)} * fw;
        vec2 size = vec2(vAsp, 1.0) * 0.3 * k;
        c.xy += position.xy * size;
        c.y += size.y * 0.5;
        vUv = uv;
        vCell = nameCell(aIdx, vec2(0.5 + (uv.x - 0.5) * fw, uv.y));
        vCol = instanceColor;
        vA = smoothstep(1.8, 3.5, d) * (1.0 - smoothstep(110.0, 170.0, d)) * step(0.5, s);
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv, vCell;
      varying vec3 vCol;
      varying float vA, vAsp;
      void main(){
        if (vA <= 0.001) discard;
        vec2 p = (vUv - 0.5) * vec2(vAsp, 1.0);
        float hx = vAsp * 0.5 - 0.5;
        float dd = length(vec2(max(abs(p.x) - hx, 0.0), p.y)) - 0.46;
        float aa = fwidth(dd) * 1.2;
        float body = smoothstep(aa, -aa, dd);
        float rim = smoothstep(aa, -aa, dd) - smoothstep(aa, -aa, dd + 0.07);
        vec4 t = texture2D(uMap, vCell);
        float fill = t.r, outl = clamp(t.r + t.g, 0.0, 1.0);
        vec3 bg = vCol * 0.42 + 0.02;
        vec3 col = mix(bg, vCol * 1.25 + 0.15, rim);
        col = mix(col, vec3(0.02, 0.03, 0.08), outl * 0.7);
        col = mix(col, vec3(1.0), fill);
        float a = max(body * 0.86, outl) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) mesh.setColorAt(i, white);
  mesh.name = 'nametags';
  return mesh;
}

/** 가슴·등 번호판: 흰 천에 팀 색 테두리, 진한 잉크로 쓴 닉네임 (조명을 받는 재질) */
export function buildBibMaterial(atlas, bibAspect) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const base = bibAspect / (CW / CH);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNameMap = { value: atlas.tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aIdx, aW;
        varying vec2 vBib, vBibUv;
        ${GLSL_CELL}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        // 긴 이름은 비율을 지킨 채 작아진다
        float bw = max(${base.toFixed(4)}, aW + 0.08);
        vec2 q = vec2(0.5 + (uv.x - 0.5) * bw, 0.5 + (uv.y - 0.5) * bw / ${base.toFixed(4)});
        vBib = nameCell(aIdx, clamp(q, 0.0, 1.0));
        vBibUv = uv;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNameMap;
        varying vec2 vBib, vBibUv;`)
      .replace('#include <color_fragment>', `
        {
          vec2 e = min(vBibUv, 1.0 - vBibUv) * vec2(${bibAspect.toFixed(3)}, 1.0);
          float border = 1.0 - smoothstep(0.07, 0.1, min(e.x, e.y));
          vec3 team = vColor.rgb;
          diffuseColor.rgb = mix(vec3(0.96, 0.96, 0.93), team, border);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.12), texture2D(uNameMap, vBib).r);
        }`);
  };
  return m;
}

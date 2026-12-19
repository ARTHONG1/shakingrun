import * as THREE from 'three';
import { mulberry32 } from './noise.js';

/** 러너 발밑 흙먼지: 고정 크기 링버퍼 파티클 */
export class Dust {
  constructor(max = 3000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); // 남은 수명(초)
    this.attr = new Float32Array(max * 2); // (나이 비율, 크기)
    this.head = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(this.attr, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec2 aInfo;
        uniform float uScale;
        varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float age = aInfo.x;
          vA = age <= 0.0 ? 0.0 : (1.0 - age) * smoothstep(0.0, 0.08, age);
          gl_PointSize = aInfo.y * (0.6 + age * 1.8) * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = dot(c, c);
          if (d > 0.25 || vA <= 0.0) discard;
          float a = (1.0 - d * 4.0);
          gl_FragColor = vec4(vec3(0.95, 0.62, 0.40), a * a * vA * 0.42);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.rnd = mulberry32(99);
  }

  emit(x, y, z, vx, vz, n = 1, size = 0.45) {
    const r = this.rnd;
    for (let k = 0; k < n; k++) {
      const i = this.head;
      this.head = (this.head + 1) % this.max;
      this.pos[i * 3] = x + (r() - 0.5) * 0.4;
      this.pos[i * 3 + 1] = y + 0.05;
      this.pos[i * 3 + 2] = z + (r() - 0.5) * 0.4;
      this.vel[i * 3] = vx * 0.15 + (r() - 0.5) * 1.2;
      this.vel[i * 3 + 1] = 0.6 + r() * 1.3;
      this.vel[i * 3 + 2] = vz * 0.15 + (r() - 0.5) * 1.2;
      this.life[i] = 1.1 + r() * 0.9;
      this.attr[i * 2] = 0.0001;
      this.attr[i * 2 + 1] = size * (0.7 + r() * 0.8);
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.attr[i * 2] <= 0) continue;
      const total = this.life[i];
      let age = this.attr[i * 2] + dt / total;
      if (age >= 1) { this.attr[i * 2] = 0; continue; }
      this.attr[i * 2] = age;
      this.vel[i * 3 + 1] -= 0.9 * dt;
      this.vel[i * 3] *= 0.97; this.vel[i * 3 + 2] *= 0.97;
      this.pos[i * 3] += (this.vel[i * 3] + 0.8) * dt; // 바람 방향으로 살짝 흘러간다
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += (this.vel[i * 3 + 2] + 0.3) * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aInfo.needsUpdate = true;
  }
}

/** 카메라 주변에서 바람에 날리는 모래 알갱이와 반짝임 */
export function buildWindSand(count = 2500) {
  const rnd = mulberry32(5);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd();
    seed[i] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uScale;
      uniform vec3 uCam;
      varying float vA;
      void main(){
        const float B = 60.0;
        vec3 wind = vec3(7.0, 0.4, 2.5);
        vec3 p = position * B + wind * uTime * (0.6 + aSeed);
        p.y += sin(uTime * 2.0 + aSeed * 30.0) * 0.6;
        // 카메라를 중심으로 반복되는 상자
        p = mod(p - uCam + B * 0.5, B) - B * 0.5 + uCam;
        p.y = uCam.y - 6.0 + mod(position.y * 14.0 + sin(aSeed * 50.0) * 2.0, 14.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(1.0, 6.0, d) * (1.0 - smoothstep(18.0, 30.0, d));
        vA *= 0.5 + 0.5 * sin(uTime * 7.0 + aSeed * 90.0); // 반짝임
        gl_PointSize = (0.05 + aSeed * 0.07) * uScale / d;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.25, 0.0, dot(c,c));
        gl_FragColor = vec4(vec3(1.6, 1.1, 0.7) * a * vA * 0.7, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, uniforms };
}

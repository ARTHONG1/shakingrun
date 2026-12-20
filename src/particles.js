import * as THREE from 'three';
import { mulberry32 } from './noise.js';

/** 러너 발밑에서 튀는 눈가루: 활성 구간만 전송하는 고정 크기 파티클 */
export class Dust {
  constructor(max = 3000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); // 남은 수명(초)
    this.attr = new Float32Array(max * 2); // (나이 비율, 크기)
    this.count = 0;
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
          gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), a * a * vA * 0.6);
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
      if (this.count === this.max) return;
      const i = this.count++;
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
    const drag = Math.exp(-1.83*dt);
    for (let i = this.count-1; i >= 0; i--) {
      const total = this.life[i];
      let age = this.attr[i * 2] + dt / total;
      if (age >= 1) {
        const last = --this.count;
        this.life[i] = this.life[last];
        this.attr.copyWithin(i*2,last*2,last*2+2);
        this.pos.copyWithin(i*3,last*3,last*3+3);
        this.vel.copyWithin(i*3,last*3,last*3+3);
        continue;
      }
      this.attr[i * 2] = age;
      this.vel[i * 3 + 1] -= 0.9 * dt;
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += (this.vel[i * 3] + 0.8) * dt; // 바람 방향으로 살짝 흘러간다
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += (this.vel[i * 3 + 2] + 0.3) * dt;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.count);
    if (!this.count) return;
    g.attributes.position.addUpdateRange(0, this.count*3);
    g.attributes.aInfo.addUpdateRange(0, this.count*2);
    g.attributes.position.needsUpdate = true;
    g.attributes.aInfo.needsUpdate = true;
  }
}

/** 카메라 주변에 내리는 함박눈: 반복 상자 안에서 흔들리며 떨어지고, 가까운 눈송이는 크고 흐리다 */
export function buildSnowfall(count = 3500) {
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
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uScale;
      uniform vec3 uCam;
      varying float vA, vS;
      void main(){
        const float B = 56.0, H = 28.0;
        float fall = 1.3 + aSeed * 1.4;               // 큰 송이일수록 빨리 떨어진다
        vec3 p = position * vec3(B, H, B);
        p.xz += vec2(2.2, 0.9) * uTime * (0.5 + aSeed * 0.5);
        p.y -= fall * uTime;
        // 나풀거림
        float ph = aSeed * 40.0;
        p.x += sin(uTime * (0.8 + aSeed) + ph) * 0.9;
        p.z += cos(uTime * (0.7 + aSeed * 0.8) + ph * 1.3) * 0.9;
        // 카메라를 중심으로 반복되는 상자
        p.xz = mod(p.xz - uCam.xz + B * 0.5, B) - B * 0.5 + uCam.xz;
        p.y = mod(p.y - uCam.y + H * 0.4, H) - H * 0.4 + uCam.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(0.6, 3.0, d) * (1.0 - smoothstep(18.0, 27.0, d));
        vS = aSeed;
        gl_PointSize = (0.07 + aSeed * 0.1) * uScale / max(d, 0.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA, vS;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float r = dot(c, c);
        if (r > 0.25 || vA <= 0.0) discard;
        float a = 1.0-smoothstep(0.02,0.25,r);
        if (vS>0.57 && r>0.012) {
          float crystal = abs(sin(3.0*atan(c.y,c.x) + vS*21.0));
          a *= 1.0 - 0.65*smoothstep(0.035,0.21,crystal*sqrt(r));
        }
        gl_FragColor = vec4(vec3(1.0, 1.0, 1.08), a * vA * (0.55 + 0.35 * vS));
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return { points, uniforms };
}

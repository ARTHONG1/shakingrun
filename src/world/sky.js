import * as THREE from 'three';
import { SUN_DIR, MOON_DIR, PALETTE } from './atmosphere.js';

const c3 = (c) => new THREE.Vector3(c.r, c.g, c.b);

/** 크리스마스 저녁 하늘: 그라데이션 + 지는 해 + 달 + 별 + 오로라 + 눈구름 (전부 셰이더) */
export function buildSky() {
  const uniforms = {
    uTime: { value: 0 },
    uSun: { value: SUN_DIR.clone() },
    // 시간 연출이 없는 화면은 기존 저녁 하늘을 사용한다.
    uSunVis: { value: 1 },
    uStars: { value: 1 },
    uAurora: { value: 1 },
    uCloud: { value: new THREE.Vector3(.32,.34,.6) },
    uDetail: { value: 1 },
    uMoon: { value: MOON_DIR.clone() },
    uZenith: { value: c3(PALETTE.zenith) },
    uUpper: { value: c3(PALETTE.upper) },
    uHorizon: { value: c3(PALETTE.horizon) },
    uGlow: { value: c3(PALETTE.glow) },
    uSunC: { value: c3(PALETTE.sun) },
    uFog: { value: c3(PALETTE.fogFar) },
    uFogSun: { value: c3(PALETTE.fogSun) },
    uFogAway: { value: c3(PALETTE.fogAway) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSunVis, uStars, uAurora, uDetail;
      uniform vec3 uCloud;
      uniform vec3 uSun, uMoon, uZenith, uUpper, uHorizon, uGlow, uSunC, uFog, uFogSun, uFogAway;
      varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=.5; } return s; }
      // 셀마다 하나씩 반짝이는 별
      float stars(vec3 d, float scale){
        vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * scale;
        vec2 id = floor(uv), f = fract(uv) - 0.5;
        float r = h(id);
        if (r < 0.82) return 0.0;
        vec2 o = vec2(h(id + 7.1), h(id + 3.3)) - 0.5;
        float dd = length(f - o * 0.7);
        float tw = 0.6 + 0.4 * sin(uTime * (1.5 + r * 4.0) + r * 60.0);
        return (1.0-smoothstep(0.0, 0.09, dd)) * tw * (r - 0.82) * 6.0;
      }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        float sd = max(dot(d, uSun), 0.0);
        float md = max(dot(d, uMoon), 0.0);
        float away = pow(max(-dot(d, uSun), 0.0), 1.5);
        // 수평선 기준 그라데이션: 분홍 노을 → 푸른 밤하늘
        vec3 col = mix(uHorizon, uUpper, smoothstep(0.0, 0.3 - 0.12 * away, y));
        col = mix(col, uZenith, smoothstep(0.2, 0.8, y));
        // 해 반대편 수평선은 차가운 라벤더
        col = mix(col, uFogAway, away * (1.0 - smoothstep(0.0, 0.35, y)) * 0.42);
        // 해 주변 빛무리
        float az = pow(sd, 3.0);
        col += uGlow * (pow(sd, 8.0) * 0.8 + az * 0.35) * (1.0 - smoothstep(0.0, 0.5, y) * 0.7);
        col += uGlow * exp(-96.0*(y-0.11)*(y-0.11)) * (0.18 + 0.22 * sd);
        // 수평선 근처는 지형 안개와 같은 색으로 녹여 이음새를 없앤다
        vec3 fogc = mix(uFog, uFogAway, pow(max(-dot(d, uSun), 0.0), 2.0) * 0.55);
        fogc = mix(fogc, uFogSun * 1.2, pow(sd, 5.0));
        float above = smoothstep(-0.01, 0.06, y);

        if (y > 0.0) {
          // 별: 높을수록, 해에서 멀수록 많이
          if (uStars > 0.0) {
            float night = smoothstep(0.08, 0.30, y) * (1.0 - sd*sd*uSunVis*0.9);
            float st = stars(d, 64.0) * 2.1;
            if (uDetail > .5) st += stars(d.zxy, 114.0);
            col += vec3(0.78, 0.88, 1.0) * st * night * uStars * 2.2;
          }
          // 두 겹의 빛 커튼: 능선은 굽이치고 세로 줄기는 위쪽으로 흩어진다.
          float polar = uAurora * (0.72 + 0.28*smoothstep(-0.55,0.66,dot(d.xz,normalize(uMoon.xz))));
          if (polar > 0.0 && y > 0.075 && y < 0.87) {
            float a = atan(d.z,d.x);
            float f = a*3.0 + uTime*0.27;
            float base = 0.285 + 0.052*sin(f) + 0.035*sin(3.0*f+sin(5.0*f+uTime*0.33));
            float x = a + 0.13*y + 0.033*sin(f*4.0) + 0.02*uTime;
            float fibers = 0.28 + 0.58*n(vec2(x*86.0,uTime*0.21)) + 0.24*n(vec2(x*293.0,1.0));
            float u = y-base;
            float v = y-base*0.72-0.21-0.066*sin(f*2.0);
            float ribbon = smoothstep(-0.042,0.013,u)*exp(-max(u,0.0)*11.0);
            float veil = smoothstep(-0.07,0.03,v)*exp(-max(v,0.0)*9.0);
            vec3 tint = mix(vec3(0.025,0.88,0.52),vec3(0.22,0.24,0.85),smoothstep(0.0,0.19,u));
            float crown = exp(-1150.0*u*u) * (0.6+0.4*sin(13.0*f+uTime));
            col += polar*fibers*(ribbon*tint + crown*vec3(.14,.65,.36) + veil*vec3(.65,.12,.83))*(1.0-smoothstep(0.6,0.87,y));
          }
          // 부드러운 눈구름
          vec2 uv = d.xz / (y + 0.06) * 0.5 + vec2(uTime * 0.003, uTime * 0.001);
          float cl = smoothstep(0.55, 0.82, fbm(uv * 1.2) + 0.1 * n(uv * 5.0));
          if (uDetail > .5) {
            float streak = fbm(vec2(uv.x * 0.5, uv.y * 3.0) + 3.0);
            cl = max(cl, smoothstep(0.6, 0.82, streak) * 0.7);
          }
          float fadeH = smoothstep(0.005, 0.07, y) * (1.0 - smoothstep(0.3, 0.7, y));
          vec3 lit = uCloud + uGlow * sd*sd + uSunC * pow(sd, 14.0) * uSunVis;
          col = mix(col, lit, cl * fadeH * (0.32 + 0.42*uSunVis));
          // 달: 테두리 빛무리 + 크레이터 무늬
          float moon = smoothstep(0.99885, 0.99902, md);
          vec3 mpos = d - uMoon;
          float crater = 0.62 + 0.38 * n(mpos.xy * 85.0 + mpos.z * 43.0);
          col = mix(col, vec3(2.6, 2.5, 2.2) * crater, uStars * moon * (1.0 - cl * fadeH * 0.6));
          col += uStars * vec3(0.55, 0.65, 1.0) * (pow(md, 300.0) * 0.5 + pow(md, 40.0) * 0.08);
        }
        col = mix(fogc, col, above);
        // 지는 해(HDR → 블룸)
        float disk = smoothstep(0.9987, 0.99898, sd);
        col += uSunC * uSunVis * (disk * 3.6 + pow(sd, 330.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return { mesh, uniforms };
}

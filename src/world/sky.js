import * as THREE from 'three';
import { SUN_DIR, PALETTE } from './atmosphere.js';

const c3 = (c) => new THREE.Vector3(c.r, c.g, c.b);

/** 노을 하늘: 그라데이션 + 태양 원반 + 절차적 구름 */
export function buildSky() {
  const uniforms = {
    uTime: { value: 0 },
    uSun: { value: SUN_DIR.clone() },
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
      uniform float uTime;
      uniform vec3 uSun, uZenith, uUpper, uHorizon, uGlow, uSunC, uFog, uFogSun, uFogAway;
      varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        float sd = max(dot(d, uSun), 0.0);
        // 수평선 기준 그라데이션
        vec3 col = mix(uHorizon, uUpper, smoothstep(0.0, 0.28, y));
        col = mix(col, uZenith, smoothstep(0.22, 0.85, y));
        // 태양 주변의 넓은 빛무리
        float az = pow(sd, 3.0);
        col += uGlow * (pow(sd, 8.0) * 0.75 + az * 0.3) * (1.0 - smoothstep(0.0, 0.6, y) * 0.6);
        // 수평선 위 약 6° 부근의 금빛·복숭아빛 띠
        col += vec3(0.42, 0.22, 0.07) * exp(-pow((y - 0.1) / 0.09, 2.0));
        // 수평선 띠
        col += uHorizon * exp(-abs(y) * 9.0) * 0.35; // 넓은 황금 띠
        // 수평선 근처는 지형 안개와 같은 색으로 녹여 이음새를 없앤다
        vec3 fogc = mix(uFog, uFogAway, pow(max(-dot(d, uSun), 0.0), 2.0) * 0.55);
        fogc = mix(fogc, uFogSun * 1.2, pow(sd, 5.0));
        col = mix(col, fogc, 1.0 - smoothstep(-0.01, 0.06, y));

        // 구름: 하늘 평면 투영
        if (y > 0.005) {
          vec2 uv = d.xz / (y + 0.06) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);
          float cl = fbm(uv * 1.3);
          cl = smoothstep(0.52, 0.78, cl + 0.12 * n(uv * 6.0));
          // 길게 늘어진 노을 구름
          float streak = fbm(vec2(uv.x * 0.6, uv.y * 3.0) + 3.0);
          cl = max(cl, smoothstep(0.58, 0.8, streak) * 0.8);
          float fadeH = smoothstep(0.005, 0.07, y) * (1.0 - smoothstep(0.35, 0.8, y));
          // 태양 쪽은 가장자리가 빛나고 반대쪽은 보랏빛 그림자
          vec3 lit = mix(vec3(0.55, 0.22, 0.32), vec3(1.25, 0.6, 0.32), pow(sd, 2.0));
          lit += uSunC * pow(sd, 14.0) * 1.6;
          col = mix(col, lit, cl * fadeH * 0.85);
        }
        // 태양 원반(HDR → 블룸)
        float disk = smoothstep(0.99935, 0.99965, sd);
        col += uSunC * disk * 5.0;
        col += uSunC * pow(sd, 400.0) * 1.2;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return { mesh, uniforms };
}

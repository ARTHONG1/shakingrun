import * as THREE from 'three';

// 노을 방향. 하늘, 태양광, 안개가 모두 이 값을 공유한다.
export const SUN_DIR = new THREE.Vector3(-0.62, 0.085, -0.78).normalize();

// 실제 조명 방향: 화면의 해는 낮게 두되, 지면이 어둡지 않게 빛은 약 18° 위에서 비춘다.
export const LIGHT_DIR = new THREE.Vector3(-0.62, 0.32, -0.78).normalize();

export const PALETTE = {
  zenith: new THREE.Color('#3a3560'),
  upper: new THREE.Color('#8a5a80'),
  horizon: new THREE.Color('#ff9a52'),
  glow: new THREE.Color('#ffcf7a'),
  sun: new THREE.Color('#fff1c4'),
  fogFar: new THREE.Color('#e3a27c'),
  fogSun: new THREE.Color('#ffb067'),
  fogAway: new THREE.Color('#b0849a'),
};

/**
 * three.js 기본 안개를 고도·태양 방향을 고려하는 대기 안개로 교체한다.
 * 태양 쪽은 따뜻한 빛으로, 반대쪽은 보랏빛으로 물들고, 높을수록 옅어진다.
 */
export function installAtmosphereFog() {
  const v3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
  const s = SUN_DIR;

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;

  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vec4 fogWp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    fogWp = batchingMatrix * fogWp;
  #endif
  #ifdef USE_INSTANCING
    fogWp = instanceMatrix * fogWp;
  #endif
  vFogWorld = ( modelMatrix * fogWp ).xyz;
#endif`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  const vec3 ATM_SUN = vec3(${s.x.toFixed(4)}, ${s.y.toFixed(4)}, ${s.z.toFixed(4)});
  const vec3 ATM_SUNC = ${v3(PALETTE.fogSun)};
  const vec3 ATM_AWAY = ${v3(PALETTE.fogAway)};
#endif`;

  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    vec3 fv = vFogWorld - cameraPosition;
    float fd = length(fv);
    vec3 fdir = fv / max(fd, 1e-4);
    #ifdef FOG_EXP2
      float dens = fogDensity;
    #else
      float dens = 1.0 / max(fogFar, 1.0);
    #endif
    // 고도에 따라 지수적으로 옅어지는 높이 안개
    float hY = max(cameraPosition.y, 0.0);
    float k = 0.012;
    float dy = fv.y;
    float heightTerm = abs(dy) > 0.01 ? (exp(-k * hY) - exp(-k * (hY + dy))) / (k * dy) : exp(-k * hY);
    float amount = 1.0 - exp(-fd * dens * max(heightTerm, 0.08) * 1.6);
    float sunAmt = pow(max(dot(fdir, ATM_SUN), 0.0), 5.0);
    float awayAmt = pow(max(-dot(fdir, ATM_SUN), 0.0), 2.0);
    vec3 fc = fogColor;
    fc = mix(fc, ATM_AWAY, awayAmt * 0.55);
    fc = mix(fc, ATM_SUNC * 1.6, sunAmt);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, clamp(amount, 0.0, 1.0));
  }
#endif`;
}

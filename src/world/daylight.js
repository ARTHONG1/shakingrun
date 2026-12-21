import * as THREE from 'three';
import { clamp, smoothstep } from '../noise.js';
import { SUN_DIR } from './atmosphere.js';

// 한낮 → 금빛 오후 → 장밋빛 노을 → 달밤. 색 보간은 모두 선형 공간에서 한다.
const colors = (...hex) => hex.map(h => new THREE.Color(h));
const SKY = {
  uZenith: colors(0x0951b8, 0x494599, 0x21124e, 0x060c2a),
  uUpper: colors(0x339aee, 0xd67b56, 0xa341ab, 0x17295a),
  uHorizon: colors(0xc0eaff, 0xffc063, 0xff718a, 0x514b91),
  uCloud: colors(0xf6fcff, 0xffd6a3, 0xff88b7, 0x3a4a83),
  uGlow: colors(0x738ca0, 0xffb23c, 0xff5961, 0x000000),
  uSunC: colors(0xfff9e5, 0xffdd78, 0xff9460, 0xff6342),
  uFog: colors(0x91c9f9, 0xb88598, 0x965490, 0x283762),
  uFogSun: colors(0xcbeaff, 0xffb059, 0xff727f, 0x403d75),
  uFogAway: colors(0x649bda, 0x73649b, 0x503885, 0x182959),
};
const KEY = colors(0xfff5e6, 0xffb456, 0xff928c, 0x95baff);
const FILL = colors(0xc6e8ff, 0xc5cfff, 0xbebaff, 0xffdeed);
const AMBIENT = colors(0xb1d4ff, 0xb4bce8, 0xa7a6eb, 0x829ce0);

// 기존 안개 식과 눈 재질은 유지하고, 고정된 노을 상수만 하늘과 공유한다.
function bindFog(scene, props, u) {
  const fog = THREE.ShaderChunk.fog_fragment;
  if (!fog.includes('ATM_SUNC')) return;
  const chunk = fog.replaceAll('ATM_SUNC', 'uFogSun').replaceAll('ATM_AWAY', 'uFogAway').replaceAll('ATM_SUN', 'uSun');
  const materials = new Set([scene.getObjectByName('terrain')?.material, scene.getObjectByName('track')?.material]);
  props.group.traverse(o => { if (o.material?.fog) materials.add(o.material); });
  for (const mat of materials) {
    if (!mat || mat.isShaderMaterial) continue;
    const build = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + ':daylight';
    mat.onBeforeCompile = (sh, renderer) => {
      build.call(mat, sh, renderer);
      Object.assign(sh.uniforms, { uFogSun:u.uFogSun, uFogAway:u.uFogAway, uSun:u.uSun });
      sh.fragmentShader = 'uniform vec3 uFogSun, uFogAway, uSun;\n' + sh.fragmentShader.replace('#include <fog_fragment>', chunk);
    };
    mat.needsUpdate = true;
  }
}

// 유성 꼬리와 불꽃의 잔상을 같은 사각형으로 그린다. 하늘 깊이라 산과 나무에 가려진다.
function nightShow(scene, camera, clock) {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2,2));
  geo.instanceCount = 0;
  const gain = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime:clock, uGain:gain }, blending:THREE.AdditiveBlending, transparent:true, depthWrite:false,
    vertexShader: /* glsl */ `
      uniform float uTime, uGain;
      varying vec2 q;
      varying vec3 tint;
      float hash(float x){ return fract(sin(x*37.17+4.3)*13571.32); }
      void main(){
        float id = float(gl_InstanceID);
        float r = hash(id), s = hash(id+65.0);
        float az, width, tail;
        vec2 head, dir;
        q = position.xy;
        if (id < 16.) {
          // 유성우: 같은 방향으로 비스듬히, 다른 간격과 길이로
          float t = fract(uTime*(.28+.11*s)+r)*2.7;
          az = id*2.39996;
          dir = normalize(vec2(.96,-.42-.54*r));
          head = vec2(-.24,.52+.25*s)+dir*t*.62;
          tail = (.10+.12*s)*smoothstep(0.,.28,t);
          width = .005;
          tint = mix(vec3(.42,1.7,3.),vec3(3.,1.86,.76),r)*smoothstep(0.,.12,t)*(1.-smoothstep(.58,1.,t));
        } else {
          // 여섯 방위에 시차를 두고 피는 금빛·분홍·민트 불꽃
          float k = mod(id-16.,6.);
          float cycle = uTime*.15+k*.382;
          float t = fract(cycle)*4.;
          float seed = hash(floor(cycle)+k*13.);
          az = k*1.0472+.45*seed;
          float a = floor((id-16.)/6.)*2.39996+.23*r;
          vec2 v = vec2(cos(a),sin(a))*(.044+.088*s);
          head = vec2(0.,.31+.13*seed-.069*t*t)+v*(1.-exp(-3.8*t));
          dir = normalize(v*3.8*exp(-3.8*t)-vec2(0.,.138*t));
          tail = .004+.022*exp(-3.*t)+.009*t*t;
          width = .0045;
          vec3 c = seed < .34 ? vec3(3.8,.44,1.25) : seed < .67 ? vec3(.26,2.94,2.51) : vec3(3.6,1.93,.32);
          tint = mix(c,vec3(3.,2.45,1.3),r*r)*smoothstep(0.,.09,t)*(1.-smoothstep(.53,.8+.2*r,t));
        }
        tint *= uGain;
        if (max(tint.r,tint.g)<.001) { gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 p = head + dir*((q.x-1.)*.5*tail+width*q.x) + vec2(-dir.y,dir.x)*q.y*width;
        vec2 axis = vec2(sin(az),cos(az));
        vec2 xz = axis + p.x*vec2(-axis.y,axis.x);
        vec4 clip = projectionMatrix*modelViewMatrix*vec4(xz.x,p.y,xz.y,1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q;
      varying vec3 tint;
      void main(){
        float d = q.y*q.y;
        float beam = exp(-36.*d)+.23*exp(-4.*d);
        float tip = smoothstep(.4,.95,q.x);
        gl_FragColor = vec4((tint+tip*tint.g*.45)*beam*smoothstep(-1.,.96,q.x),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'nightShow';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = -10;
  scene.add(mesh);
  return (strength,level) => {
    mesh.visible = strength > .001 && level < 5;
    if (!mesh.visible) return;
    mesh.position.copy(camera.position);
    gain.value = strength;
    geo.instanceCount = 16 + 6*(level < 2 ? 52 : level < 4 ? 28 : 0);
  };
}

export function createDaylight({scene,sky,sun,fill,props,track,camera}) {
  const u = sky.uniforms, tint = new THREE.Color();
  const fields = Object.keys(SKY);
  const hemi = scene.children.find(o => o.isHemisphereLight);
  const windows = props.group.children.find(o => o.isInstancedMesh && o.material.isMeshBasicMaterial && o.material.side === THREE.DoubleSide);
  const warm = windows?.material.color.clone(), glass = new THREE.Color(0x889dbb);
  const show = nightShow(scene,camera,u.uTime);
  bindFog(scene,props,u);
  const guide = scene.getObjectByName('guideLights')?.userData.wave;
  let i, f;
  const blend = row => tint.copy(row[i]).lerp(row[i+1],f);
  function update(progress,time,level=1,reduced=false,miracle=0) {
    const p = clamp(progress,0,1);
    i = p < .36 ? 0 : p < .5 ? 1 : 2;
    f = i === 0 ? smoothstep(.20,.35,p) : i === 1 ? smoothstep(.36,.48,p) : smoothstep(.5,.66,p);
    const night = smoothstep(.52,.66,p), dusk = smoothstep(.20,.34,p);
    const aurora = Math.max(smoothstep(.8,.88,p), miracle);
    for (let j=0;j<fields.length;j++) {
      const name = fields[j];
      const c = blend(SKY[name]);
      u[name].value.set(c.r,c.g,c.b);
    }
    u.uGlow.value.multiplyScalar(1+.32*props.festival.value.x);
    u.uSunVis.value = 1-smoothstep(.5,.61,p);
    u.uStars.value = smoothstep(.48,.65,p);
    u.uAurora.value = aurora*(1.2+.25*miracle);
    u.uDetail.value = level < 3 ? 1 : 0;
    u.uTime.value = reduced ? 0 : time;
    u.uSun.value.copy(SUN_DIR).setY(.62-.345*dusk-.36*smoothstep(.36,.64,p)).normalize();
    if (scene.fog) {
      scene.fog.color.setRGB(u.uFog.value.x,u.uFog.value.y,u.uFog.value.z);
      scene.fog.density = .00135+.0003*night;
    }
    // 그림자용 광원은 산 너머로 가라앉지 않게 하고, 해 질 무렵만 긴 그림자를 만든다.
    sun.position.copy(SUN_DIR).setY(.94-.68*dusk+.29*night).setLength(250).add(sun.target.position);
    sun.color.copy(blend(KEY));
    sun.intensity = 1.83+.76*dusk-1.57*night;
    fill.color.copy(blend(FILL));
    fill.intensity = .57+.19*dusk-.22*night;
    if (hemi) {
      hemi.color.copy(blend(AMBIENT));
      hemi.intensity = .88+.16*dusk-.15*night;
    }
    if (windows) windows.material.color.copy(glass).lerp(warm,smoothstep(.48,.64,p));
    if (guide) {
      const lit = smoothstep(.55,.76,p);
      // 동작 줄이기에서는 주로 전체가 천천히 함께 켜진다.
      if (reduced) guide.set(0,0,0,lit);
      else guide.set((track.length+36)*lit,time*2.65,smoothstep(.55,.61,p),0);
    }
    show(reduced ? 0 : smoothstep(.8,.85,p),level);
  }
  return { update };
}

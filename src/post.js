import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SUN_DIR } from './world/atmosphere.js';
import { ContactShade } from './contactShade.js';

// 선형 HDR 단계에서 적용하는 빛내림(갓레이). 화면에 투영한 태양 위치에서 방사형으로 번진다.
const GodRayShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVis: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uSunVis, uAspect;
    varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
    void main(){
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      if (uSunVis <= 0.001) { gl_FragColor = vec4(base,1.0); return; }
      vec2 d = (vUv - uSun) * (1.0/14.0) * 0.9;
      vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0);
      float dither = fract(sin(dot(vUv*913.0, vec2(12.9898,78.233))) * 43758.5453);
      uv -= d * dither;
      for (int i = 0; i < 14; i++) {
        uv -= d;
        vec3 s = texture2D(tDiffuse, uv).rgb;
        acc += max(s - 1.1, 0.0) * w;   // 밝은 하늘·태양만 빛살로
        w *= 0.91;
      }
      vec2 q = (vUv - uSun); q.x *= uAspect;
      float fall = exp(-length(q) * 1.6);
      gl_FragColor = vec4(base + acc * 0.079 * uSunVis * fall * vec3(1.0,0.75,0.45), 1.0);
    }`,
};

// 톤매핑 이후(디스플레이 공간) 색보정: 차가운 겨울 톤, 비네트, 색수차, 그레인.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFever: { value: 0 },
    uRush: { value: 0 },
    uFlow: { value: new THREE.Vector2() },
    uAspect: { value: 1 },
  },
  vertexShader: GodRayShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uFever, uAspect, uRush; uniform vec2 uFlow;
    varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
      float rim = smoothstep(0.32,0.52,max(abs(c.x),abs(c.y)));
      float ca = rim*(0.001 + uFever*0.0015);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + c * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * ca).b;
      // 기존 색보정 패스 안에서 바깥쪽만 방향성 잔상 처리. 이전 컷을 참조하지 않는다.
      if (rim > 0.0 && dot(uFlow,uFlow) > 0.0001) {
        vec2 delta = (c*uFlow.x + vec2(uFlow.y,0.0))*rim*0.009;
        vec3 trail = texture2D(tDiffuse, clamp(vUv + delta,0.001,0.999)).rgb
                   + texture2D(tDiffuse, clamp(vUv + 2.0*delta,0.001,0.999)).rgb
                   + texture2D(tDiffuse, clamp(vUv + 3.0*delta,0.001,0.999)).rgb;
        col = mix(col,trail/3.0,0.69*rim);
      }
      // 리프트·감마·게인: 그림자는 겨울 남색, 하이라이트는 촛불빛
      float l = dot(col, vec3(0.299,0.587,0.114));
      col += vec3(0.0, 0.01, 0.04) * (1.0 - l) * (1.0 - l);
      col *= mix(vec3(1.0), vec3(1.03, 1.0, 0.95), smoothstep(0.4, 1.0, l));
      col = mix(vec3(l), col, 1.03);
      col = (col - 0.5) * 1.09 + 0.5;
      // 비네트
      col *= 1.0 - smoothstep(0.3, 1.2, r2) * (0.3 + uFever * 0.2);
      col += vec3(0.25, 0.04, 0.0) * uFever * smoothstep(0.3, 1.0, r2) * (0.6 + 0.4 * sin(uTime * 8.0));
      // 피사체와 이름표는 선명하게 두고 가장자리에만 원근 방향으로 빛살을 흘린다.
      if (uRush > 0.01 && rim > 0.0) {
        vec2 q = c * vec2(uAspect,1.0);
        float angle = atan(q.y,q.x);
        float spoke = sin(angle*103.0 + 7.0*sin(angle*23.0));
        float run = max(0.0,sin(length(q)*17.0-uTime*15.0+sin(angle*47.0)*5.0));
        col += vec3(0.65,0.87,1.0)*smoothstep(0.94,1.0,spoke)*run*rim*uRush*0.24;
      }
      // 필름 그레인
      float g = fract(sin(dot(vUv * vec2(1920.0,1080.0) + uTime * 61.0, vec2(12.9898,78.233))) * 43758.5453);
      col += (g - 0.5) * 0.016 * smoothstep(0.0, 0.35, l);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.camera = camera;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    // 장면을 그릴 때 생긴 깊이를 접촉 그늘이 그대로 읽는다.
    rt.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.contact = new ContactShade(camera);
    this.composer.addPass(this.contact);
    this.god = new ShaderPass(GodRayShader);
    this.composer.addPass(this.god);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.5, 0.55, 1.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.fxaa = new FXAAPass();
    this.composer.addPass(this.fxaa);
    this._v = new THREE.Vector3();
  }

  setSize(w, h, pr, level = 0) {
    // composer는 생성 시 배율 1. 중간 버퍼를 두 번 할당하지 않고 실제 픽셀 크기를 한 번에 적용한다.
    this.level = level;
    this.composer.setSize(Math.max(1, Math.floor(w*pr)), Math.max(1, Math.floor(h*pr)));
    this.contact.enabled = level < 3;
    this.bloom.enabled = level < 4;
    this.fxaa.enabled = level < 5;
    const k = [.65,.54,.4,.3,.1,.1][level];
    this.bloom.setSize(Math.max(32, Math.round(w*pr*k)), Math.max(32, Math.round(h*pr*k)));
    this.god.uniforms.uAspect.value = w / h;
    this.grade.uniforms.uAspect.value = w / h;
  }

  render(time, fever, rush, dt, flow, sun = SUN_DIR, daylight = 1, night = 0) {
    const cam = this.camera;
    // 태양을 화면에 투영해 빛살 중심으로 사용
    const v = this._v.copy(sun).multiplyScalar(3000).add(cam.position).project(cam);
    this.god.uniforms.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    const edge = Math.max(Math.abs(v.x), Math.abs(v.y));
    const facing = cam.getWorldDirection(this._v).dot(sun);
    this.god.enabled = this.level < 2 && daylight > .001 && facing > 0 && edge < 1.2;
    // 해를 거의 정면으로 보면 빛살이 화면 중앙을 하얗게 덮으므로 다시 약하게
    const glare = THREE.MathUtils.smoothstep(facing, 0.85, 0.97);
    this.god.uniforms.uSunVis.value = daylight * THREE.MathUtils.smoothstep(facing, 0.1, 0.6) * (1 - glare * 0.6) * (1 - THREE.MathUtils.smoothstep(edge, 0.95, 1.2));
    // 해를 정면으로 보면 눈이 적응하듯 노출을 낮춘다
    const dip = THREE.MathUtils.smoothstep(facing, 0.6, 0.95);
    this.exposure = THREE.MathUtils.lerp(this.exposure ?? 1, 1 - daylight * (dip * 0.28 + glare * 0.14), 1-Math.exp(-4*dt));
    // 달밤에는 노출을 낮춰 눈밭이 아니라 전구와 창문이 빛나 보이게 한다.
    this.renderer.toneMappingExposure = this.exposure * (1-.2*night);
    this.grade.uniforms.uTime.value = time;
    this.grade.uniforms.uFever.value = fever;
    this.grade.uniforms.uRush.value = rush;
    const direction = this.grade.uniforms.uFlow.value;
    if (flow && this.level < 4) direction.copy(flow);
    else direction.set(0,0);
    this.composer.render();
  }
}

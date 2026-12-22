import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }';
const DEPTH = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uRange;
  float metres(vec2 uv){
    float z = texture2D(tDepth,uv).x;
    return uRange.x*uRange.y/(uRange.y-z*(uRange.y-uRange.x));
  }`;

/**
 * 발밑·썰매 밑·눈둑이 맞닿는 곳의 그늘. 장면을 다시 그리지 않고 이미 있는 깊이만 읽는다.
 * 절반 해상도로 계산한 뒤 깊이가 비슷한 이웃끼리만 섞어 윤곽이 번지지 않는다.
 */
export class ContactShade extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter });
    this.range = new THREE.Vector2();
    this.lens = new THREE.Vector2();
    const common = { tDepth: { value: null }, uRange: { value: this.range } };
    this.measure = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, depthTest: false, depthWrite: false,
      uniforms: { ...common, uLens: { value: this.lens }, uTexel: { value: new THREE.Vector2() } },
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform vec2 uLens, uTexel;
        ${DEPTH}
        vec3 at(vec2 uv){ float d = metres(uv); return vec3((uv*2.-1.)*uLens*d,-d); }
        void main(){
          vec3 p = at(vUv);
          float fade = 1.-smoothstep(34.,62.,-p.z);
          if (fade <= 0.) { gl_FragColor = vec4(1.); return; }
          // 양쪽 중 가까운 이웃으로 면 방향을 구해 윤곽선에서 법선이 꺾이지 않게 한다.
          vec3 r = at(vUv+vec2(uTexel.x,0.))-p, l = p-at(vUv-vec2(uTexel.x,0.));
          vec3 u = at(vUv+vec2(0.,uTexel.y))-p, d = p-at(vUv-vec2(0.,uTexel.y));
          vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
          float turn = 6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          vec2 reach = min(vec2(.62)/(uLens*-p.z)*.5, vec2(.09));
          float sum = 0.;
          for (int i=0;i<9;i++) {
            float k = (float(i)+.5)/9.;
            float a = turn+float(i)*2.39996;
            vec3 v = at(vUv+vec2(cos(a),sin(a))*reach*sqrt(k))-p;
            float dd = dot(v,v);
            sum += max(0.,dot(v,n)-.02+.0012*p.z)/(dd+.035)*(1.-smoothstep(.36,1.1,dd));
          }
          float shade = clamp(1.-sum*.105,0.,1.);
          gl_FragColor = vec4(vec3(mix(1.,shade*shade,fade)),1.);
        }`,
    }));
    this.apply = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, depthTest: false, depthWrite: false,
      uniforms: { ...common, tDiffuse: { value: null }, tShade: { value: this.target.texture }, uTexel: this.measure.material.uniforms.uTexel },
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDiffuse, tShade;
        uniform vec2 uTexel;
        ${DEPTH}
        void main(){
          vec4 c = texture2D(tDiffuse,vUv);
          float z = metres(vUv);
          if (z < 62.) {
            float sum = 0., total = 0.;
            for (int y=0;y<3;y++) for (int x=0;x<3;x++) {
              vec2 uv = vUv+(vec2(float(x),float(y))-1.)*uTexel*1.34;
              float w = 1./(1.+36.*abs(metres(uv)-z)/z*8.);
              sum += w*texture2D(tShade,uv).r; total += w;
            }
            // 눈 그늘은 회색이 아니라 하늘빛으로 가라앉는다. 스스로 빛나는 전구는 어두워지지 않는다.
            float shade = sum/total;
            shade = mix(shade,1.,smoothstep(.95,1.8,max(c.r,max(c.g,c.b))));
            c.rgb *= mix(vec3(.24,.31,.47),vec3(1.),shade);
          }
          gl_FragColor = c;
        }`,
    }));
  }

  setSize(w, h) {
    const x = Math.max(1, w >> 1), y = Math.max(1, h >> 1);
    this.target.setSize(x, y);
    this.measure.material.uniforms.uTexel.value.set(1/x, 1/y);
  }

  render(renderer, writeBuffer, readBuffer) {
    const { camera } = this, tall = Math.tan(camera.fov*Math.PI/360);
    this.range.set(camera.near, camera.far);
    this.lens.set(tall*camera.aspect, tall);
    for (const quad of [this.measure, this.apply]) quad.material.uniforms.tDepth.value = readBuffer.depthTexture;
    this.apply.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.target);
    this.measure.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.apply.render(renderer);
  }

  dispose() {
    this.target.dispose();
    for (const quad of [this.measure, this.apply]) { quad.material.dispose(); quad.dispose(); }
  }
}

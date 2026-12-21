import * as THREE from 'three';

// 선수 한 명의 리본 5줄과 별빛을 한 지오메트리로 묶는다. 시간축은 정답 직후 1 → 0인
// boost 자체라서 재시작·선수 교체·오랜 정지에도 이전 궤적이 남지 않는다.
const LANES = 5, SPARKS = 8, BURST = 12;

function trailGeometry() {
  const xyz = [], index = [];
  // x = 꼬리 방향 진행률, y = 양 가장자리, z = 리본/별 번호
  for (let id = 0; id <= LANES + SPARKS + BURST; id++) {
    const segments = id < LANES ? 8 : 1;
    for (let i = 0; i <= segments; i++) {
      const k = xyz.length / 3;
      xyz.push(i / segments, -1, id, i / segments, 1, id);
      if (i) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  return g;
}

const vertexShader = /* glsl */ `
  attribute vec4 aBoost; // 잔여 에너지, 연속 정답, 선수별 위상, 황금별 잔여 시간
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vStar;

  vec3 spectrum(float n) {
    return 0.04 + 0.96 * pow(0.5 + 0.5 * cos(1.25664 * n + vec3(0., -2.094, 2.094)), vec3(2.));
  }
  void main() {
    float b = aBoost.x, age = 1. - b, streak = aBoost.y, phase = aBoost.z;
    float id = position.z;
    // 마지막 한 장은 카메라를 향하는 황금별. 이름표 옆에서 떠오른다.
    if (id == ${LANES + SPARKS + BURST}.0) {
      float left = aBoost.w;
      if (left <= 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      vec4 v = modelViewMatrix * instanceMatrix * vec4(0.,1.75,0.,1.);
      float k = clamp(-v.z/17., 1., 4.);
      vUv = vec2(position.x*2.-1.,position.y);
      v.xy += (vec2(.84,.28+.35*(1.8-left)) + vUv*(.51+.05*sin(9.*left))) * k;
      vStar = 2.;
      vTint = vec4(1.,.68,.04,smoothstep(0.,.38,left)*smoothstep(1.2,3.,-v.z));
      gl_Position = projectionMatrix * v;
      return;
    }
    bool burst = id >= ${LANES + SPARKS}.0;
    float count = streak >= 10. ? 5. : streak >= 5. ? 4. : streak >= 3. ? 3. : 2.;
    vStar = step(${LANES}.0, id);
    if ((vStar == 0. && id >= count) || (burst && (streak < 15. || age >= 0.6))) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    vec3 tint = streak >= 10. ? spectrum(id + age * 1.5) :
                streak >= 5. ? mix(vec3(1.,0.26,0.01), vec3(1.,0.79,0.04), mod(id,2.)) :
                streak >= 3. ? mix(vec3(0.02,0.18,1.), vec3(0.02,0.72,1.), mod(id,2.)) :
                               vec3(0.08,0.94,0.63);
    if (aBoost.w > 0.) tint = mix(vec3(1.,.31,.01), vec3(1.,.86,.14), mod(id,2.));
    mat4 mv = modelViewMatrix * instanceMatrix;
    float alpha = smoothstep(0., 0.52, b);
    float reach = (1.4 + count * 0.75) * (0.32 + 0.68 * b) * (0.55 + 0.45 * smoothstep(0., 0.13, age));
    vec4 view;
    if (vStar == 0.) {
      float t = position.x, side = mod(id, 2.) * 2. - 1.;
      float lane = floor(id * 0.5);
      float wave = sin(phase + 10. * age - t * 5. + lane);
      vec3 p = vec3(side * (0.26 + 0.08 * lane + t * (0.20 + 0.12 * wave)),
                    0.47 + lane * 0.39 + 0.09 * side + t * (0.16 * wave - 0.13),
                    -0.14 - t * reach * (1. - 0.12 * lane));
      view = mv * vec4(p, 1.);
      // 진행 축을 카메라에 투영한 수직 방향으로 폭을 펼쳐 탑뷰에서도 얇아지지 않는다.
      vec2 across = vec2(mv[2].y, -mv[2].x);
      view.xy += across / max(0.08, length(across)) * position.y * (0.155 - 0.11*t);
      vUv = position.xy;
      alpha *= (1. - t*t);
    } else {
      float a = phase + id * 2.4;
      float u = fract(1.72 * age + id * 0.618 + phase);
      vec3 p = vec3(cos(a) * (0.49 + u * 0.28), 0.9 + sin(a) * 0.6 + 0.26 * u, -0.18 - u * reach);
      float size = 0.16 * sin(3.14159 * u);
      if (burst) {
        float t = age / 0.6, radius = 0.48 + 1.12 * (1. - (1.-t)*(1.-t));
        a = id * 0.523599 + phase + t * 0.6;
        p = vec3(cos(a) * radius, 0.93 + sin(a) * radius * 0.58, -t * 1.55 + cos(3.*a)*0.4);
        size = 0.25 * (1. - t*t);
        alpha *= 1. - t*t;
      }
      vUv = vec2(position.x * 2. - 1., position.y);
      view = mv * vec4(p, 1.);
      view.xy += vUv * size * clamp(-view.z / 18., 1., 2.);
    }
    vTint = vec4(tint, alpha * smoothstep(1.3, 3.3, -view.z) * (1. - smoothstep(90., 155., -view.z)));
    gl_Position = projectionMatrix * view;
  }`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vStar;
  void main() {
    vec2 p = abs(vUv);
    if (vStar > 1.5) {
      // 원 둘레를 다섯 구간으로 접어 별의 꼭짓점과 안쪽 모서리를 잇는다.
      float angle = abs(mod(atan(vUv.x,vUv.y)+.628319,1.256637)-.628319);
      float edge = length(vUv) * (cos(angle) + 2.57*sin(angle));
      vec3 gold = mix(vec3(1.,.37,.01),vec3(1.,.94,.18),smoothstep(-.7,.55,vUv.y));
      gold = mix(gold,vec3(1.,.97,.74),smoothstep(.77,.83,edge));
      gl_FragColor = vec4(gold, vTint.a*(1.-smoothstep(.91,.99,edge)));
      #include <colorspace_fragment>
      return;
    }
    float d = vStar > 0.5 ? p.x + p.y + 3.8 * p.x * p.y : p.y;
    float rim = 1. - smoothstep(0.08, 1., d);
    float core = 1. - smoothstep(0., 0.4, d);
    vec3 color = vTint.rgb * (1.4 + 0.7 * core) + core * mix(0.27, 2.2, vStar);
    gl_FragColor = vec4(color, vTint.a * rim * 0.94);
    #include <colorspace_fragment>
  }`;

export class MathFX {
  constructor(capacity) {
    const geo = trailGeometry();
    this.boost = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aBoost', this.boost);
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.name = 'math-boost';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2; // 머리 위 이름표보다 먼저
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  add(root, player, i) {
    const slot = this.mesh.count++;
    this.mesh.setMatrixAt(slot, root);
    this.boost.setXYZW(slot, player.boost, player.streak, i * 1.73, player.starTime);
  }

  flush() {
    this.mesh.visible = this.mesh.count > 0;
    if (this.mesh.visible) this.boost.needsUpdate = true;
  }
}

import * as THREE from 'three';

const MAX = 3072, LIFE = 15;

/** 발자국과 썰매 날 자국. 눌린 자리는 어둡고 밀려난 둘레는 밝다. 드로 콜 하나로 모두 그린다. */
export function createPrints(scene, camera) {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI/2));
  const born = new THREE.InstancedBufferAttribute(new Float32Array(MAX*2).fill(-1e4), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aBorn', born);
  const clock = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    // 아래 눈의 밝기에 곱한다. 낮·밤·그림자·안개를 따로 계산하지 않아도 어울린다.
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec2 aBorn;
      uniform float uTime;
      varying vec2 q;
      varying float vGain, vSled;
      void main(){
        q = uv*2.-1.; vSled = aBorn.y;
        vec4 view = modelViewMatrix*instanceMatrix*vec4(position,1.);
        float age = uTime-aBorn.x;
        vGain = (1.-smoothstep(${(LIFE*.55).toFixed(1)},${LIFE.toFixed(1)},age))*(1.-smoothstep(26.,58.,-view.z));
        gl_Position = vGain > .003 && age >= 0. ? projectionMatrix*view : vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q;
      varying float vGain, vSled;
      void main(){
        float d;
        if (vSled > .5) d = abs(q.x)*1.45;
        else {
          // 앞꿈치와 뒤꿈치 두 덩이
          vec2 toe = (q-vec2(0.,.27))/vec2(.62,.52), heel = (q+vec2(0.,.5))/vec2(.46,.32);
          d = min(length(toe),length(heel));
        }
        float press = 1.-smoothstep(.62,1.,d);
        float rim = smoothstep(.86,1.06,d)*(1.-smoothstep(1.06,1.42,d));
        if (vSled < .5) rim *= 1.-smoothstep(.82,1.,max(abs(q.x),abs(q.y)));
        vec3 c = mix(vec3(1.),vec3(.4,.53,.76),press*.88)+rim*.2;
        gl_FragColor = vec4(mix(vec3(1.),c,vGain),1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.name = 'snowPrints';
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  scene.add(mesh);
  const node = new THREE.Object3D(), last = new Map(), trails = new Map();
  node.rotation.order = 'YXZ';
  let next = 0, clockWas = 0;

  function stamp(sled) {
    node.updateMatrix();
    mesh.setMatrixAt(next, node.matrix);
    born.setXY(next, clock.value, sled);
    mesh.instanceMatrix.addUpdateRange(next*16, 16);
    born.addUpdateRange(next*2, 2);
    mesh.instanceMatrix.needsUpdate = born.needsUpdate = true;
    mesh.count = Math.max(mesh.count, ++next);
    if (next === MAX) next = 0;
  }
  function clear() { mesh.count = next = 0; last.clear(); trails.clear(); }

  function update(sim, time, level, playback) {
    mesh.visible = !playback && level < 5;
    if (!mesh.visible || sim.state === 'finish') return;
    if (sim.state !== 'race' || sim.stateTime < clockWas) clear();
    clockWas = sim.stateTime;
    clock.value = time;
    if (sim.state !== 'race') return;
    const far = level < 3 ? 60*60 : 34*34;
    for (const p of sim.players) {
      const step = Math.floor(p.phase/Math.PI), before = last.get(p.id);
      if (step === before) continue;
      last.set(p.id, step);
      if (before === undefined || p.pose !== 'run' || p.speed < .4 || camera.position.distanceToSquared(p) > far) continue;
      const side = step % 2 ? -.15 : .15, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      node.position.set(p.x+c*side, p.y+.035, p.z-s*side);
      node.rotation.set(0, p.yaw+Math.PI+side*.7, 0);
      node.scale.set(.3, 1, .54);
      stamp(0);
    }
    if (!sim.teamMode) return;
    const width = Math.min(2.6, 14/sim.teamCount)/2.6;
    for (const sled of sim.squads) {
      if (!sled.members.length) continue;
      const t = trails.get(sled.teamIdx);
      if (!t) { trails.set(sled.teamIdx, { x:sled.x, y:sled.y, z:sled.z }); continue; }
      const dx = sled.x-t.x, dy = sled.y-t.y, dz = sled.z-t.z, flat = Math.hypot(dx,dz);
      if (flat < 1.1) continue;
      if (flat < 5 && camera.position.distanceToSquared(sled) < far*1.6) {
        const yaw = Math.atan2(dx,dz), c = Math.cos(yaw), s = Math.sin(yaw);
        node.rotation.set(-Math.atan2(dy,flat), yaw, 0);
        node.scale.set(.2, 1, flat*1.01);
        for (const side of [-.82,.82]) {
          node.position.set((sled.x+t.x)/2+c*side*width, (sled.y+t.y)/2+.04, (sled.z+t.z)/2-s*side*width);
          stamp(1);
        }
      }
      t.x = sled.x; t.y = sled.y; t.z = sled.z;
    }
  }
  return { update, mesh };
}

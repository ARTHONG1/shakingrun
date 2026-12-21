import * as THREE from 'three';
import { mulberry32, smoothstep } from '../noise.js';
import { TRACK_WIDTH } from './terrain.js';
import { MAX_PLAYERS } from '../net/proto.js';

// 교사 화면 전용. 갓길의 고정 표식은 트랙 좌표에 굽혀 놓고, 눈은 발의 위상으로 복원한다.
export function createRush(scene, track, camera) {
  const rng = mulberry32(178), n = Math.round(track.length / 16) * 4;
  const point = new THREE.Vector3(), forward = point.clone(), right = point.clone(), next = point.clone();
  const node = new THREE.Object3D(), edge = TRACK_WIDTH / 2;
  const ice = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshStandardMaterial({ roughness:.23, metalness:.36, flatShading:true }), n);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial(), n*5);
  // 표식마다 경주로 위 거리를 저장해 둔다. 점등과 파동은 색 버퍼를 갱신하지 않고 처리한다.
  const meters = new THREE.InstancedBufferAttribute(new Float32Array(n*5), 1);
  lights.geometry.setAttribute('aMeters', meters);
  const wave = lights.userData.wave = new THREE.Vector4(track.length+40, 0, 0, 0);
  lights.material.onBeforeCompile = sh => {
    sh.uniforms.uGuide = { value: wave };
    sh.vertexShader = 'attribute float aMeters; uniform vec4 uGuide;\n' + sh.vertexShader.replace(
      '#include <color_vertex>', `#include <color_vertex>
        float front = max(uGuide.w,smoothstep(0.,36.,uGuide.x-aMeters));
        float crest = max(0.,cos(aMeters*.08727-uGuide.y));
        crest *= crest;
        vColor.rgb *= mix(.15,1.,front) + uGuide.z*(front*crest*crest*.66 + 3.*front*(1.-front));`);
  };
  const flakes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.5),
    new THREE.MeshBasicMaterial({ color:'#e5faff', transparent:true, opacity:.78, depthWrite:false }), MAX_PLAYERS*64);
  ice.name = 'iceStandards'; lights.name = 'guideLights'; flakes.name = 'strideSnow';
  ice.count = lights.count = flakes.count = 0;
  flakes.frustumCulled = false;
  flakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(ice,lights,flakes);
  const gold = new THREE.Color(3.6,1.8,.42), cyan = new THREE.Color(.18,2.3,3.8);
  const blue = new THREE.Color('#63dde9'), purple = new THREE.Color('#9082fa');
  function stamp(mesh,x,y,z,color,s) {
    if (mesh === lights) meters.setX(mesh.count,s);
    node.scale.set(x,y,z);
    node.updateMatrix();
    mesh.setMatrixAt(mesh.count,node.matrix);
    mesh.setColorAt(mesh.count++,color);
  }
  for (let j=0; j<n; j++) {
    const s = j*track.length/n;
    if (Math.min(s, track.length-s) < 6) continue; // 출발 아치와 겹치지 않게
    track.sample(s,point,forward,right);
    track.sample(s+1,next);
    const yaw = Math.atan2(forward.x,forward.z), light = j%4 ? cyan : gold;
    for (const sign of [-1,1]) {
      node.rotation.set(-Math.atan(next.y-point.y),yaw,0,'YXZ');
      node.position.copy(point).addScaledVector(right,sign*(edge-.18));
      node.position.y += .09;
      stamp(lights,.105,.055,2.6,light,s);
      node.rotation.set(0,yaw,0,'YXZ');
      node.position.copy(point).addScaledVector(right,sign*(edge+1));
      node.position.y += .98;
      stamp(lights,.09,1.95,.09,light,s);
      if (j%2) continue;
      const size = 2.5+rng()*2.1;
      node.position.copy(point).addScaledVector(right,sign*(edge+2.45));
      node.position.y += size*.63;
      node.rotation.z = sign*.19;
      stamp(ice,.9,size,1.1,j%4 ? blue : purple);
      node.position.addScaledVector(right,-sign*.75);
      node.position.y += size*.28;
      stamp(lights,.07,size*.95,.09,light,s);
    }
  }
  const seeds = Array.from({length:64},()=>({ delay:rng()*.11, spread:rng()-.5, height:rng(), r:rng() }));
  const budget = [64,56,40,24,12,0];
  let rewards;
  function update(players,level,active,typing = false) {
    if (typing) rewards ??= typingRewards(scene);
    rewards?.(typing ? players : [], camera, level);
    flakes.count = 0;
    const limit = active ? budget[level] : 0;
    if (!limit) return;
    for (const p of players) {
      if (p.pose !== 'run' || p.speed < 1) continue;
      const d = camera.position.distanceToSquared(p);
      if (d > 32*32) continue;
      const count = d < 14*14 ? limit : limit >> 2;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), strength = smoothstep(.8,6,p.speed);
      for (let j=0;j<count;j++) {
        const {delay,spread,height,r} = seeds[j];
        const phase = p.phase/Math.PI-delay, step = Math.floor(phase), u = phase-step;
        const lateral = (step%2 ? -.21 : .21)+spread*(.15+1.35*u);
        const back = .21+u*(2.25+1.7*r)*strength;
        node.position.set(p.x+c*lateral-s*back,p.y+.08+u*(1-u)*(.35+height*1.65)*strength,p.z-s*lateral-c*back);
        node.rotation.set(u*5,p.yaw,r*4);
        node.scale.setScalar((.04+.12*r)*(1-u*u)*strength);
        node.updateMatrix();
        flakes.setMatrixAt(flakes.count++,node.matrix);
      }
    }
    if (flakes.count) flakes.instanceMatrix.needsUpdate = true;
  }
  return { update };
}

// 한 드로 콜에 금빛 궤적과 양쪽 날개의 깃을 모은다. 위상만 사용해 리플레이에서도 같은 모양을 복원한다.
function typingRewards(scene) {
  const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ toneMapped:false }), MAX_PLAYERS * 22);
  mesh.name = 'typingRewards';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const gold = new THREE.Color('#ffb514'), light = new THREE.Color('#fff2a6');
  const node = new THREE.Object3D(), root = new THREE.Matrix4();
  function stamp(x, y, z, width, height, depth, angle, tint) {
    node.position.set(x,y,z);
    node.rotation.set(0,0,angle);
    node.scale.set(width,height,depth);
    node.updateMatrix();
    mesh.setMatrixAt(mesh.count,node.matrix.premultiply(root));
    mesh.setColorAt(mesh.count++,tint);
  }
  return (players, camera, level) => {
    mesh.count = 0;
    for (const p of players) {
      if (p.pose !== 'run' || !(p.streak >= 3)) continue;
      const dist2 = camera.position.distanceToSquared(p);
      if (dist2 < 2.4*2.4 || dist2 > 90*90) continue; // 1인칭 렌즈를 가리지 않는다.
      root.makeRotationY(p.yaw).setPosition(p.x,p.y,p.z);
      const n = level > 3 ? 3 : 6;
      for (let side = -1; side <= 1; side += 2) {
        for (let j = 0; j < n; j++) {
          const t = (j + (p.phase / Math.PI) % 1) / n;
          const size = .09 * (1 - t);
          stamp(side*(.24 + .3*t), .36 + .12*Math.sin(5*t+p.phase), -.24-3.1*t,
            size, size, 2.8/n, 0, j%2 ? light : gold);
        }
        if (p.streak < 5) continue;
        for (let j = 0; j < 5; j++) {
          const angle = .73 - j*.245 + .12*Math.sin(p.phase);
          const reach = .66 - j*.065;
          stamp(side*(.16 + reach*Math.cos(angle)), 1.02 + reach*Math.sin(angle), -.3-j*.042,
            reach, .135, .085, side*angle, j%2 ? gold : light);
        }
      }
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  };
}

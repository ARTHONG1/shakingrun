import * as THREE from 'three';
import { STRIDE } from './highlights.js';
import { mulberry32 } from './noise.js';

export const SHUTTER = .8;
const SPAN = .6, smooth = THREE.MathUtils.smoothstep;

// Highlights의 10Hz 기록 중 끊기지 않은 마지막 구간만 읽는다. finish 중에는 슬롯이 바뀌지 않는다.
// highlights.js의 비공개 형식이 달라지면 결승 좌표를 사용한다. 점수·순위는 복사하지 않는다.
function tail(tape, sim) {
  if (!tape?.matches(sim)) return null;
  const h = tape.history, end = h.length - 1, last = h[end];
  if (!last || last.data.length !== tape.actors.length * STRIDE || Math.abs(sim.duration - last.time) > .25) return null;
  const start = last.time - SPAN;
  let first = end;
  while (first && h[first - 1] && h[first].time > start) first--;
  if (h[first].time > start + .05) return null;

  const actors = tape.actors.map(p => ({ id:p.id, teamIdx:p.teamIdx, color:p.color, pulling:p.pulling, pose:'run' }));
  const players = actors.slice(0, tape.players.length), squads = actors.slice(players.length);
  for (let i = 0; i < squads.length; i++) squads[i].members = tape.targets[i].members.map(j => players[j]);
  const frame = { players, squads, time:0, look:new THREE.Vector3() };
  function sample(u) {
    const time = frame.time = Math.max(h[first].time, last.time - SPAN * (1 - u));
    let j = first;
    while (j < end && h[j + 1].time <= time) j++;
    const a = h[j].data, b = j === end ? a : h[j + 1].data;
    const t = j === end ? 0 : (time - h[j].time) / (h[j + 1].time - h[j].time);
    for (let i = 0; i < actors.length; i++) {
      const p = actors[i], k = i * STRIDE;
      p.x = a[k] + t * (b[k] - a[k]);
      p.y = a[k+1] + t * (b[k+1] - a[k+1]);
      p.z = a[k+2] + t * (b[k+2] - a[k+2]);
      const d = b[k+3] - a[k+3];
      p.yaw = a[k+3] + t * (Math.abs(d) > Math.PI ? Math.atan2(Math.sin(d), Math.cos(d)) : d);
      p.phase = a[k+4] + t * (b[k+4] - a[k+4]);
      p.speed = a[k+5] + t * (b[k+5] - a[k+5]);
      p.dist = a[k+6] + t * (b[k+6] - a[k+6]);
      p.lat = a[k+7] + t * (b[k+7] - a[k+7]);
      p.boost = a[k+10]; p.starTime = a[k+11]; p.streak = a[k+15];
    }
    return frame;
  }
  return sample;
}

// 결승 판정이 아니라 서로 나란히 달리는 순간을 찾는다. 셔터 순간 얼굴을 가릴 방향은 피한다.
function compose(frame, team, still = false) {
  const radius = team ? 6.3 : 4.85, angle = team ? 1.11 : .77;
  let focus, side, best = -Infinity, front = -Infinity;
  for (const p of frame.players) front = Math.max(front,p.dist);
  for (const p of frame.players) {
    if (!still && p.speed < .3) continue;
    for (let s = -1; s <= 1; s += 2) {
      const yaw = p.yaw + s * angle, x = Math.sin(yaw), z = Math.cos(yaw);
      let score = Math.min(p.speed, 10) * .22 - Math.max(0, -s*p.lat) * 2 - Math.min(6,(front-p.dist)*.17);
      for (const q of frame.players) {
        if (q === p) continue;
        const dx = q.x - p.x, dz = q.z - p.z;
        const depth = dx*x + dz*z, across = Math.abs(dx*z - dz*x);
        if (depth > 0 && depth < radius + 1) {
          score -= 12 * Math.max(0, 1.15 - across);
          if (depth > radius-2) score -= 8 * Math.max(0, 2 - across);
        }
        if (depth < .6 && depth > -4 && across > .65 && across < 2.6) score += 4 + depth;
      }
      if (score > best) { best = score; focus = p; side = s; }
    }
  }
  return focus && { focus, side, radius, angle };
}

// 렌즈 가장자리의 두 불꽃과 금박 종이. 카메라 앞 1m 평면에 한 번에 그려 비율이 바뀌어도 원형을 유지한다.
function makeGold(scene) {
  const rand = mulberry32(1225), temp = new THREE.Object3D(), color = new THREE.Color();
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    fog:false, depthWrite:false, depthTest:false, transparent:true, side:THREE.DoubleSide, forceSinglePass:true,
  }), 320);
  mesh.name = 'photo-gold'; mesh.frustumCulled = mesh.visible = false; mesh.renderOrder = 100;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const palette = [0xffb219,0xffe457,0xfff4c3,0xff7b14,0xffca44];
  const seeds = Array.from({ length:mesh.count }, (_, i) => {
    // 불꽃 한 가닥을 꼬리·파편·빛나는 끝점 세 조각으로 나눈다.
    if (i < 180) {
      const ray = Math.floor(i/6), part = Math.floor(i/2)%3;
      const a = ray * Math.PI/15 + (i%2)*.17 + rand()*.044;
      mesh.setColorAt(i, color.set(palette[part]).multiplyScalar(1.6 + part));
      return { a, r:(.35 + .11*Math.cos(ray*2.4)) * (.4 + .3*part), k:part };
    }
    mesh.setColorAt(i, color.set(palette[i % 5]).multiplyScalar(.76 + rand()*1.8));
    return { a:rand()*Math.PI*2, r:rand(), k:rand() };
  });
  scene.add(mesh);
  function draw(camera, u) {
    mesh.visible = u > .15;
    if (!mesh.visible) return;
    const half = 1 / camera.projectionMatrix.elements[5], aspect = camera.aspect;
    mesh.position.copy(camera.position); mesh.quaternion.copy(camera.quaternion); mesh.translateZ(-1);
    mesh.scale.setScalar(half * Math.min(1,aspect));
    const w = Math.max(1,aspect), h = Math.max(1,1/aspect);
    for (let i = 0; i < seeds.length; i++) {
      const {a,r,k} = seeds[i], side = i % 2 ? 1 : -1;
      if (i < 180) {
        const t = smooth(u, side > 0 ? .54 : .44, 1.18), d = r*t;
        temp.position.set(side*w*.69 + Math.cos(a)*d, h*(side > 0 ? .46 : .57) + Math.sin(a)*d - .53*d*d, 0);
        temp.rotation.set(0,0,a - .53*d*Math.cos(a));
        temp.scale.set(t*(.083 - .034*k), t*(.004 + .002*k), 1);
      } else {
        const t = smooth(u, .15 + k*.38, 1.15);
        const size = (.009 + .039*r*r)*t;
        temp.position.set(side*w*(1.08 - (.13 + k*.68)*t), h*(-1 + t*(1.6 + Math.sin(a)) - .66*t*t), 0);
        temp.rotation.set(0, a + t*8, a + t*4);
        temp.scale.set(size, size*2.1, 1);
      }
      temp.updateMatrix(); mesh.setMatrixAt(i,temp.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  function dispose() { scene.remove(mesh); mesh.dispose(); mesh.material.dispose(); mesh.geometry.dispose(); }
  return { mesh, draw, dispose };
}

export function createPhotoFinish({ scene, camera, renderer, sim, highlights, renderRace }) {
  const gold = makeGold(scene);
  let sample, shot, width, height;
  // 기록이 짧거나 결승 직전에 멈춘 경우에도 실제 배치로 한 장을 남긴다.
  function start(calm) {
    if (sim.state !== 'finish' || !sim.players.length) return false;
    sample = tail(highlights.tape,sim);
    shot = sample && compose(sample(1),sim.teamMode);
    if (!shot) {
      const copies = new Map(sim.players.map(p => [p, {...p}]));
      const players = [...copies.values()];
      const squads = sim.squads.map(s => ({ ...s, members:s.members.map(p => copies.get(p)) }));
      const frame = {players, squads, time:sim.duration, look:new THREE.Vector3()};
      shot = compose(frame,sim.teamMode,true);
      sample = () => frame;
    }
    if (calm && shot) {
      const frame = sample(1);
      sample = () => frame;
    }
    width = height = -1;
    return !!shot;
  }
  function render(dt, age) {
    const canvas = renderer.domElement, frozen = age >= SHUTTER;
    // 셔터 뒤에는 마지막 합성 화면 자체를 유지한다. 해상도가 바뀔 때만 다시 노출한다.
    if (frozen && width === canvas.width && height === canvas.height) return;
    const u = Math.min(1, age / SHUTTER), push = smooth(u,0,1);
    const frame = sample(u), { focus:p, side, radius, angle } = shot;
    const yaw = p.yaw + side * (angle + .51*(1-push)), range = radius + 2.15*(1-push);
    const x = p.x + range*Math.sin(yaw), z = p.z + range*Math.cos(yaw);
    camera.position.set(x, Math.max(p.y + .88 + 1.32*(1-push), sim.heightFn(x,z) + .45), z);
    camera.up.set(0,1,0);
    camera.lookAt(frame.look.set(p.x, p.y + .78, p.z));
    camera.rotateZ(side*(.08 - .05*push));
    camera.fov = Math.min(72, (43 - 6*push) / Math.min(1,camera.aspect));
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    gold.draw(camera,u);
    renderRace(frozen ? 0 : dt * SPAN / SHUTTER,frame);
    if (frozen) { width = canvas.width; height = canvas.height; }
  }
  function stop() { gold.mesh.visible = false; sample = shot = null; }
  return { start, render, stop, dispose:gold.dispose };
}

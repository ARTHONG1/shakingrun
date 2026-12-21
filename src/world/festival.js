import * as THREE from 'three';
import { smoothstep } from '../noise.js';
import { TRACK_WIDTH } from './terrain.js';
import { MAX_PLAYERS } from '../net/proto.js';

const ICE = new THREE.Color(0.16, 1.3, 3.6), GOLD = new THREE.Color(5.2, 2.15, 0.18);
const GO = new THREE.Color(0.1, 4, 1.35), AMBER = new THREE.Color(5, 0.63, 0.04);
const BLUE = new THREE.Color(0.025, 0.085, 0.19), SIDES = [-1, 1];
const POOL = 0, PRINT = 1, STAR = 2, BLADE = 3;
const RANGE = [125, 96, 76, 60, 46, 36], NEAR = [14, 11, 9, 7, 5, 4];

// 전구와 설면 무늬를 각각 한 번에 그린다. 전구는 가산, 눈에 팬 홈은 일반 알파 합성.
function batch(group, lamps, capacity) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  geo.setAttribute('aMark', data.setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: lamps ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aMark;
      varying vec2 q;
      varying vec4 tint;
      varying float kind;
      void main(){
        q = position.xy;
        kind = aMark.x;
        tint = vec4(instanceColor, aMark.y);
        ${lamps ? `
          vec4 v = modelViewMatrix * instanceMatrix[3];
          tint.a *= smoothstep(0.8, 3., -v.z);
          v.xy += q * instanceMatrix[0].x;
        ` : `vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.);`}
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q;
      varying vec4 tint;
      varying float kind;
      void main(){
        float r = dot(q,q);
        float soft = max(0.,1.-r);
        vec4 c = tint;
        ${lamps ? `
          float ray = max(0.,1.-17.*min(abs(q.x),abs(q.y)));
          c.a *= 1.-smoothstep(.025,.065,r) + soft*soft*(.13+.23*ray);
        ` : `
          if(kind < .5){
            c.a *= soft*soft;
          }else if(kind < 1.5){
            // 밑창: 앞볼과 뒤축, 햇빛을 받는 한쪽 눈턱
            vec2 p = vec2(q.x*1.2, (q.y-.32)*1.67);
            vec2 h = vec2(q.x*1.45, (q.y+.55)*2.7);
            float d = min(dot(p,p),dot(h,h));
            c.rgb += vec3(.55,.75,1.) * smoothstep(.46,.94,d) * max(0.,q.x);
            c.a *= 1.-smoothstep(.7,1.12,d);
          }else if(kind < 2.5){
            float a = abs(mod(atan(q.x,q.y+.0001)+.62832,1.25664)-.62832);
            float d = length(q)*cos(a-1.25664);
            c.a *= .2*soft*soft + .8*(1.-smoothstep(.245,.305,d));
          }else{
            float x = abs(q.x);
            c.rgb += vec3(.78,.94,1.) * smoothstep(.18,.68,x);
            c.a *= 1.-smoothstep(.52,1.,x);
          }
        `}
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.name = lamps ? 'festival-lights' : 'festival-snow';
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = lamps ? 1 : -1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, ICE);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  const matrix = new THREE.Matrix4();
  return {
    begin() { mesh.count = 0; },
    add(x, y, z, w, color, alpha, kind = POOL, h = w, tx = 0, tz = 1, grade = 0) {
      if (mesh.count >= capacity || alpha < 0.005) return;
      const i = mesh.count++;
      // local +x = 트랙 오른쪽, +y = 진행 방향(경사 포함). 앞면은 하늘 쪽.
      if (lamps) matrix.makeScale(w, w, w).setPosition(x, y, z);
      else matrix.set(-tz*w, tx*h, 0, x, 0, grade*h, 1, y, tx*w, tz*h, 0, z, 0, 0, 0, 1);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
      data.setXY(i, kind, alpha);
    },
    flush() {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor, data]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, mesh.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    },
  };
}

// 선수별 최근 여섯 걸음만 보관. 카메라 컷이나 차선 변경에도 찍힌 자국은 움직이지 않는다.
const STEPS = 6;
function history() {
  return { owner: null, next: 0, prints: Array.from({ length: STEPS }, () => ({ time: -Infinity })) };
}
function step(row, p, time, grade) {
  const delta = p.dist - row.dist;
  if (row.owner !== p || delta < 0 || delta > 8 || Math.abs(p.lat - row.lat) > 0.9) {
    row.owner = p;
    row.next = 0;
    for (const mark of row.prints) mark.time = -Infinity;
  } else if (delta >= 1.12) {
    const mark = row.prints[row.next];
    const lateral = row.next % 2 ? .145 : -.145;
    row.next = (row.next + 1) % STEPS;
    mark.tx = Math.sin(p.yaw); mark.tz = Math.cos(p.yaw);
    mark.x = p.x - lateral * mark.tz; mark.z = p.z + lateral * mark.tx;
    mark.y = p.y + .046; mark.grade = grade;
    mark.time = time; mark.star = p.starTime > 0;
  } else return;
  row.dist = p.dist; row.lat = p.lat;
}

/** 교사 화면 전용. 경기 시계·선수 데이터는 읽기만 한다. */
export function createFestival({ scene, track, sim, props, sky, camera }) {
  const group = new THREE.Group();
  group.name = 'festival';
  scene.add(group);
  const lamps = batch(group, true, 192), snow = batch(group, false, 384);
  const cam = camera.position, p = new THREE.Vector3(), t = p.clone(), r = p.clone(), ahead = p.clone();
  const baseGlow = sky.uniforms.uGlow.value.clone();
  const light = new THREE.Color(), tint = new THREE.Color();
  const start = sim.sCenter(sim.ghost), edge = TRACK_WIDTH / 2 + .66;
  const historyRows = Array.from({ length: MAX_PLAYERS }, history);
  const near = [], nodes = [];
  const rows = Array.from({ length: MAX_PLAYERS }, (_, i) => ({ i }));
  const byDistance = (a, b) => a.priority - b.priority;
  const gradeAt = (s, y) => { track.sample(s + .7, ahead); return (ahead.y - y) / .7; };
  // 정지 조명 위치/경사는 한 번만 계산. 아치(s=0)와 실제 출발 대열(s=30)은 다르다.
  const n = Math.round(track.length / 3), gridCenter = Math.round(start * n / track.length);
  for (let i = 0; i < n; i++) {
    const s = i * track.length / n;
    track.sample(s, p, t, r);
    nodes.push({ s, p: p.clone(), t: t.clone(), r: r.clone(), grade: gradeAt(s, p.y) });
  }
  const arch = nodes[0];
  function signals(time, level, reduced, gold) {
    const intro = sim.state === 'intro', count = sim.state === 'countdown';
    const go = (count && sim.countdown === 0) || (sim.state === 'race' && sim.stateTime < 1.4);
    const range = RANGE[level], phase = count ? 4 - sim.countdown : 0;
    const accent = go ? GO : count ? AMBER : light.copy(ICE).lerp(GOLD, gold);
    if (cam.distanceToSquared(arch.p) < 150 ** 2) {
      for (const side of SIDES) for (let j = 0; j < 3; j++) {
        const d = side * (7.1 - 1.9 * j);
        const on = go || (count ? j < phase : !intro || sim.players.length > j);
        lamps.add(arch.p.x + d*arch.r.x, arch.p.y + 8.65, arch.p.z + d*arch.r.z,
          1.75, intro ? GOLD : accent, on ? .94 : .07);
      }
    }
    for (let i = 0; i < n; i++) {
      const node = nodes[i], d2 = cam.distanceToSquared(node.p);
      if (d2 > range*range) continue;
      const { s, p, r, t, grade } = node;
      const grid = s <= start + 30;
      if (!(grid && (intro || count || go)) && i % (level < 2 ? 2 : 3)) continue;
      const fade = 1 - smoothstep(.45*range*range, range*range, d2);
      const wave = reduced ? 0 : .5 + .5 * Math.cos(s*.35 - time*3.1);
      for (const side of SIDES) {
        // 대기 중 출발선부터 안팎으로 한 명당 한 등씩 채운다(20쌍).
        const index = i >= gridCenter ? (i-gridCenter)*2 : (gridCenter-i)*2-1;
        const joined = intro && index*2 + (side > 0 ? 1 : 0) < sim.players.length;
        const lit = go || (count && grid && i < phase*7);
        const strength = fade * (joined || lit ? .96 : count || intro ? .12 : .47 + .26*wave);
        const color = joined ? GOLD : lit || !count ? accent : ICE;
        lamps.add(p.x + r.x*side*edge, p.y + .49, p.z + r.z*side*edge,
          lit || joined ? 1.02 : .71, color, strength);
        if (d2 < 55**2 && (level < 4 || lit || joined || gold > 0)) {
          snow.add(p.x + r.x*side*7.74, p.y + .058, p.z + r.z*side*7.74, 2.15,
            color, .41*strength, POOL, 1.95, t.x, t.z, grade);
        }
      }
    }
  }

  // 견인 주자 열을 따라 실제 별을 받은 위치에서 썰매 연결부까지 한 줄의 빛을 보낸다.
  function tow(s, j, width, reduced) {
    const m = s.members, runner = m[j], col = j % 2, row = Math.floor(j/2);
    const side = m.length === 1 ? 1 : col ? -1 : 1;
    const u = (row + 1) * (reduced ? 1 : 1 - runner.starTime / 1.8);
    const k = Math.min(row, Math.floor(u)), f = u - k;
    const a = m[(row-k)*2 + col], b = k === row ? s : m[(row-k-1)*2 + col];
    const x = b === s ? .98*width*side : .18*side, z = b === s ? 1.36 : 0;
    p.set(a.x + .18*side*Math.cos(a.yaw), a.y+.98, a.z - .18*side*Math.sin(a.yaw));
    ahead.set(b.x + x*Math.cos(b.yaw) + z*Math.sin(b.yaw), b.y + (b === s ? .68 : .98),
      b.z - x*Math.sin(b.yaw) + z*Math.cos(b.yaw));
    p.lerp(ahead, f);
    p.y -= 4*f*(1-f)*(.19-.15*Math.min(1,s.speed/8));
    lamps.add(p.x, p.y, p.z, .52, GOLD, .96);
  }

  function trails(time, level, reduced) {
    const racing = sim.state === 'race';
    const width = Math.min(1, 14 / sim.teamCount / 2.6);
    // 실제 견인 주자는 s.dist가 아니라 2인 한 줄씩 앞쪽에 배치된다.
    if (sim.teamMode) for (const s of sim.squads) {
      let star = false, signals = 0;
      for (let j = 0; j < s.members.length; j++) {
        const m = s.members[j];
        rows[m.num-1].offset = 3.6 + Math.floor(j/2)*1.85;
        if (racing && m.starTime > 0) {
          star = true;
          if (signals < 2 && (cam.distanceToSquared(m) < 50**2 || cam.distanceToSquared(s) < 50**2)) {
            tow(s, j, width, reduced);
            signals++;
          }
        }
      }
      if (cam.distanceToSquared(s) > 58**2) continue;
      const center = sim.sCenter(s);
      track.sample(center, p, t, r);
      snow.add(s.x, s.y+.05, s.z, 1.63*width, BLUE, .48, POOL, 1.93,t.x,t.z,gradeAt(center,s.y));
      if (!racing) continue;
      const segments = 8-level;
      tint.copy(BLUE).lerp(s.color, .18);
      for (let i = 0; i < segments; i++) {
        const back = 1.1 + i*1.25;
        if (s.dist <= back) break;
        const at = center-back;
        track.sample(at,p,t,r);
        const slope = gradeAt(at,p.y);
        for (const side of SIDES) {
          const lat = s.lat + side*.98*width;
          snow.add(p.x+r.x*lat,p.y+.047,p.z+r.z*lat,.155,star ? GOLD : tint,
            (.72 - .66*i/segments) * smoothstep(0,.6,s.speed),BLADE,.65,t.x,t.z,slope);
        }
      }
    }
    near.length = 0;
    for (let i = 0; i < Math.min(rows.length,sim.players.length); i++) {
      const m = sim.players[i], row = rows[i], h = historyRows[i];
      const d2 = cam.distanceToSquared(m);
      if (!racing || d2 > 48**2) h.owner = null;
      if (d2 > 64**2) continue;
      const at = sim.sCenter(m) + (sim.teamMode ? row.offset : 0);
      const slope = gradeAt(at,m.y);
      snow.add(m.x,m.y+.042,m.z,.64,BLUE,.41,POOL,.83,Math.sin(m.yaw),Math.cos(m.yaw),slope);
      if (!racing || d2 > 48**2) continue;
      step(h,m,time,slope);
      row.priority = d2 * (m.starTime > 0 ? .18 : 1);
      near.push(row);
    }
    near.sort(byDistance);
    for (let i = 0; i < Math.min(NEAR[level], near.length); i++) {
      const h = historyRows[near[i].i];
      for (let j = 0; j < STEPS - Math.floor(level/2); j++) {
        const mark = h.prints[(h.next-1-j+STEPS)%STEPS];
        const fade = (1-j/STEPS)*(1-smoothstep(.6,1.9,time-mark.time));
        if (fade <= 0) continue;
        snow.add(mark.x,mark.y,mark.z,mark.star ? .385 : .146,mark.star ? GOLD : BLUE,
          fade*(mark.star ? 1 : .63),mark.star ? STAR : PRINT,mark.star ? .385 : .245,mark.tx,mark.tz,mark.grade);
      }
    }
  }

  function update(dt, time, level = 1, reduced = false, playback) {
    const gold = sim.state === 'finish' ? 1 : sim.state === 'race' ? smoothstep(0,1.5,10-sim.timeLeft) : 0;
    props.festival.value.set(gold, reduced ? 1 : 0, 90+RANGE[level]);
    sky.uniforms.uGlow.value.copy(baseGlow).multiplyScalar(1 + .32*gold);
    lamps.begin(); snow.begin();
    signals(time,level,reduced,gold);
    if (playback) {
      // 기록된 위치에만 접촉 그림자를 그린다. 현재 경기의 발자국 기록과 섞지 않는다.
      const width = Math.min(1, 14 / sim.teamCount / 2.6);
      for (const s of playback.squads) snow.add(s.x,s.y+.05,s.z,1.63*width,BLUE,.48,POOL,1.93,Math.sin(s.yaw),Math.cos(s.yaw),0);
      for (const m of playback.players) snow.add(m.x,m.y+.042,m.z,.64,BLUE,.41,POOL,.83,Math.sin(m.yaw),Math.cos(m.yaw),0);
    } else trails(time,level,reduced);
    lamps.flush(); snow.flush();
  }
  return { update };
}

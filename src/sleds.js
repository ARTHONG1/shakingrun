import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAX_PLAYERS } from './net/proto.js';

// 썰매 로컬 좌표: +z가 앞. 폭 2.6m 원형을 차선 수에 맞춰 x축으로만 줄인다.
const GOLD = 0xffbd37, CREAM = 0xfff1ce, RED = 0xe42345, PINE = 0x008a69;
const SIDES = [-1, 1], HITCH_X = 0.98, HITCH_Y = 0.68, HITCH_Z = 1.36;
const LINKS = 5;

function paint(g, color) {
  const c = new THREE.Color(color);
  const a = new Float32Array(3 * g.attributes.position.count);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
const box = (w, h, d, color, x, y, z) => paint(new THREE.BoxGeometry(w, h, d), color).translate(x, y, z);
const ball = (r, color, x, y, z) => paint(new THREE.SphereGeometry(r, 8, 5), color).translate(x, y, z);
const merge = (parts) => mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));

function star(radius) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = i % 2 ? radius * 0.49 : radius;
    if (!i) s.moveTo(0, r);
    else s.lineTo(r * Math.sin(a), r * Math.cos(a));
  }
  s.closePath();
  return paint(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), GOLD);
}

function sleigh() {
  // 도색할 판재와 고정색 장식을 분리해 팀 색은 instanceColor로만 교체한다.
  const body = [box(2.38, 0.51, 0.12, 0xffffff, 0, 0.66, 1.04),
    box(2.38, 0.77, 0.13, 0xffffff, 0, 0.79, -1.18)];
  const trim = [box(2.43, 0.15, 2.4, 0x823244, 0, 0.36, -0.07),
    box(2.5, 0.07, 2.43, GOLD, 0, 0.44, -0.07),
    box(2.48, 0.085, 0.17, CREAM, 0, 1.18, -1.18),
    box(2.48, 0.085, 0.17, CREAM, 0, 0.92, 1.04),
    star(0.3).rotateY(Math.PI).translate(0, 0.8, -1.24)];
  const edge = [[-1.34, 1.21], [-1.13, 1.17], [-0.6, 0.87], [0.16, 0.75], [0.77, 0.8], [1.19, 1]];
  const wall = new THREE.Shape();
  wall.moveTo(-1.17, 0.44);
  for (const [z, y] of edge) wall.lineTo(z, y);
  wall.lineTo(1.05, 0.44);
  wall.closePath();
  const blade = [[-1.44, 0.19], [-1.16, 0.085], [0.94, 0.085], [1.36, 0.19], [1.54, 0.45], [1.5, 0.62], [HITCH_Z, HITCH_Y]];
  for (const side of SIDES) {
    const x = side * HITCH_X;
    const rail = (path, offset, radius) => {
      const curve = new THREE.CatmullRomCurve3(path.map(([z, y]) => new THREE.Vector3(offset, y, z)));
      return paint(new THREE.TubeGeometry(curve, 18, radius, 6), GOLD);
    };
    body.push(paint(new THREE.ExtrudeGeometry(wall, { depth: 0.12, bevelEnabled: false }), 0xffffff)
      .rotateY(-Math.PI / 2).translate(side * 1.16 + 0.06, 0, 0));
    trim.push(rail(edge, side * 1.16, 0.061), rail(blade, x, 0.078),
      ball(0.104, RED, x, HITCH_Y, HITCH_Z), ball(0.09, GOLD, x, 0.19, -1.44),
      star(0.154).rotateY(side * Math.PI / 2).translate(side * 1.215, 0.66, -0.48),
      box(0.58, 0.057, 0.035, GOLD, side * 0.7, 0.79, -1.25));
    for (const z of [-0.89, 0.72]) trim.push(box(0.12, 0.29, 0.13, GOLD, x, 0.21, z));
    for (const z of [-0.91, -0.07, 0.38, 0.83]) trim.push(ball(0.044, CREAM, side * 1.22, 0.61, z));
  }
  return [merge(body), merge(trim)];
}

function gifts() {
  const parts = [];
  function gift(x, base, z, w, h, d, paper, ribbon, bow = true) {
    const y = base + h / 2, top = base + h;
    parts.push(box(w, h, d, paper, x, y, z), box(w + 0.04, 0.1, d + 0.04, paper, x, top - 0.05, z),
      box(w * 0.17, h + 0.014, d + 0.052, ribbon, x, y, z),
      box(w + 0.052, h + 0.02, d * 0.17, ribbon, x, y, z));
    if (!bow) return;
    for (const side of SIDES) {
      const loop = new THREE.TorusGeometry(0.106, 0.031, 4, 10);
      parts.push(paint(loop, ribbon).scale(1.28, 0.63, 1).rotateZ(side * 0.47)
        .translate(x + side * 0.125, top + 0.09, z));
    }
    parts.push(ball(0.07, ribbon, x, top + 0.06, z));
  }
  gift(-0.51, 0.46, -0.57, 1, 0.91, 0.96, RED, GOLD, false);
  gift(-0.51, 1.37, -0.57, 0.71, 0.42, 0.65, PINE, CREAM);
  gift(0.54, 0.46, -0.57, 0.91, 1.1, 0.94, 0x4764d7, CREAM);
  gift(-0.56, 0.46, 0.45, 0.89, 0.67, 0.9, GOLD, RED);
  gift(0.49, 0.46, 0.45, 1.02, 0.85, 0.88, 0xf43f69, CREAM);
  return merge(parts);
}

// runners.js의 골반 위치와 동일하게 준비 자세, 보폭, 골인 반동을 반영한다.
function harness(out, p, side, time) {
  const run = p.pose === 'run' ? Math.min(1, p.speed / 6) : 0;
  const stride = Math.sin(p.phase ?? 0);
  const bob = p.pose === 'ready' ? -0.12 : p.pose === 'win' ? 0.12 * Math.abs(Math.sin(time * 5))
    : run * (0.082 * stride * stride - 0.016);
  const yaw = (p.yaw ?? 0) + stride * 0.18 * run;
  return out.set(p.x + side * 0.18 * Math.cos(yaw), p.y + 0.98 + bob, p.z - side * 0.18 * Math.sin(yaw));
}

export class TeamSleds {
  constructor(scene, sim) {
    this.scene = scene;
    this.sim = sim;
  }

  build() {
    this.group = new THREE.Group();
    this.group.name = 'team-sleds';
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 });
    const batch = (geo, count = 8) => {
      const m = new THREE.InstancedMesh(geo, material, count);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    const [body, trim] = sleigh();
    this.body = batch(body);
    this.trim = batch(trim);
    this.cargo = batch(gifts());
    // 홀수 팀의 마지막 한 명은 양쪽 줄을 함께 당긴다.
    this.rope = batch(paint(new THREE.CylinderGeometry(0.032, 0.032, 1, 6, 1, true), 0xa95b29), (MAX_PLAYERS + 8) * LINKS);
    this.rope.castShadow = false;
    this.root = new THREE.Object3D();
    this.load = new THREE.Object3D();
    this.link = new THREE.Object3D();
    this.up = new THREE.Vector3(0, 1, 0);
    this.start = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.next = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.phase = new Float64Array(8);
    this.scene.add(this.group);
  }

  span(sag) {
    const { start, end, prev, next, dir, link, rope } = this;
    prev.copy(start);
    for (let j = 1; j <= LINKS; j++) {
      const t = j / LINKS;
      next.lerpVectors(start, end, t);
      next.y -= 4 * sag * t * (1 - t);
      dir.subVectors(next, prev);
      link.position.lerpVectors(prev, next, 0.5);
      link.scale.y = dir.length() + 0.012;
      link.quaternion.setFromUnitVectors(this.up, dir.normalize());
      link.updateMatrix();
      rope.setMatrixAt(rope.count++, link.matrix);
      prev.copy(next);
    }
    start.copy(end);
  }

  update(dt, time) {
    const { sim } = this;
    if (sim.teamMode !== true || !sim.squads?.length) {
      if (this.group) this.group.visible = false;
      return;
    }
    if (!this.group) this.build();
    const { root, load, body, trim, cargo, rope } = this;
    this.group.visible = true;
    const width = Math.min(2.6, 14 / sim.teamCount);
    root.scale.x = width / 2.6;
    rope.count = 0;
    let i = 0;
    for (const s of sim.squads) {
      const { members, speed, teamIdx } = s;
      if (!members.length) continue;
      const run = Math.min(1, speed / 8);
      this.phase[teamIdx] += dt * (5 + run * 10);
      const phase = this.phase[teamIdx] + teamIdx * 2.4;
      const bounce = run * Math.sin(phase);
      const slope = Math.atan2(members[0].y - s.y, 3.6);
      root.position.set(s.x, s.y + run * 0.02 + bounce * 0.019, s.z);
      root.rotation.set(-slope + bounce * 0.013, s.yaw, run * 0.018 * Math.sin(phase * 0.54), 'YXZ');
      root.updateMatrix();
      body.setMatrixAt(i, root.matrix);
      body.setColorAt(i, s.color);
      trim.setMatrixAt(i, root.matrix);
      load.position.y = run * 0.029 * (1 - Math.cos(phase));
      load.rotation.z = run * 0.026 * Math.sin(phase * 0.54 - 0.7);
      load.updateMatrix();
      cargo.setMatrixAt(i++, load.matrix.premultiply(root.matrix));

      // 같은 열의 허리를 차례로 잇는다. 장거리 직선 줄이 커브에서 다른 팀을 가로지르지 않는다.
      const first = members[0];
      const firstSide = (first.x - s.x) * Math.cos(s.yaw) - (first.z - s.z) * Math.sin(s.yaw) < 0 ? -1 : 1;
      for (const side of SIDES) {
        this.start.set(side * HITCH_X, HITCH_Y, HITCH_Z).applyMatrix4(root.matrix);
        const col = side === firstSide ? 0 : 1;
        for (let row = 0; row < members.length; row += 2) {
          harness(this.end, members[row + col] ?? members[row], side, time);
          this.span((0.19 - 0.15 * run + 0.018 * Math.sin(phase + row + col)) * (row === 0 ? 1 : 0.7));
        }
      }
    }
    body.count = trim.count = cargo.count = i;
    if (i) body.instanceColor.needsUpdate = true;
    for (const mesh of this.group.children) mesh.instanceMatrix.needsUpdate = true;
  }
}

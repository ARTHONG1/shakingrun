import * as THREE from 'three';
import { DIM } from './runners.js';

// poses는 원래 선수 순서. 빈 슬롯도 압축하지 않아 피부·유니폼이 바뀌지 않는다.
export function poseHeroes(runners, poses) {
  const links = runners.scarf.count / Math.max(1, runners.head.count);
  if (runners.mathFX) runners.mathFX.mesh.visible = false;
  const { _root: root, _b: chest, _m: m, _t: t, _r: r } = runners;
  const parts = [runners.shorts, runners.torso, runners.head, runners.band];
  const hidden = runners._c.makeTranslation(0, -500, 0);
  for (let i = 0; i < runners.head.count; i++) {
    const p = poses[i];
    if (!p) {
      for (const mesh of parts) mesh.setMatrixAt(i, hidden);
      for (const mesh of runners.limbs) {
        mesh.setMatrixAt(2*i, hidden); mesh.setMatrixAt(2*i+1, hidden);
      }
      for (let j = 0; j < links; j++) runners.scarf.setMatrixAt(i * links + j, hidden);
      continue;
    }
    root.makeRotationY(p.yaw).setPosition(p.x, 0, p.z);
    runners.shorts.setMatrixAt(i, m.copy(root).multiply(t.makeTranslation(0, p.hip - .02, 0)));
    chest.copy(root).multiply(t.makeTranslation(0, p.hip, 0)).multiply(r.makeRotationY(p.twist))
      .multiply(r.makeRotationX(p.lean));
    p.chest.copy(chest); // 장갑과 트로피는 같은 좌표계
    runners.torso.setMatrixAt(i, m.copy(chest).multiply(t.makeTranslation(0, .02, 0)));
    const knot = runners._a.copy(chest).multiply(t.makeTranslation(.155, .642, -.097));
    for (let j = 0; j < links; j++) {
      const wave = Math.sin(p.time * 5 - j * .75);
      m.copy(knot).multiply(r.makeRotationZ(.29 + .08 * wave)).multiply(r.makeRotationX(.55 + .19 * wave));
      runners.scarf.setMatrixAt(i * links + j, m);
      knot.setPosition(runners._v.set(0, -.096, 0).applyMatrix4(m));
    }
    runners.mood.setXY(i, p.eye, -p.smile);
    m.copy(chest).multiply(t.makeTranslation(0, .86, .02)).multiply(r.makeRotationY(p.turn))
      .multiply(r.makeRotationX(p.nod - p.lean)).multiply(r.makeRotationZ(p.tilt));
    runners.head.setMatrixAt(i, m); runners.band.setMatrixAt(i, m);
    for (let k = 0; k < 2; k++) {
      const side = k * 2 - 1, slot = i * 2 + k;
      start.set(side * DIM.shoulderX, DIM.shoulderY, 0);
      bend.set(side * .86, -.78, .05);
      chain(chest, slot, runners.upper, runners.fore, DIM.upper - .03, DIM.fore, p.hands[k]);
      start.set(side * DIM.hipX, p.hip - .04, 0);
      bend.set(side * .23, 0, 1);
      chain(root, slot, runners.thigh, runners.shin, DIM.thigh - .04, DIM.shin - .02, p.feet[k]);
      runners.shoe.setMatrixAt(slot, m.copy(root).multiply(t.makeTranslation(...p.feet[k]))
        .multiply(r.makeRotationY(side * .17)).multiply(r.makeRotationX(p.toe[k])));
    }
  }
  runners.mood.needsUpdate = true;
  for (const mesh of [...parts, ...runners.limbs, runners.scarf]) mesh.instanceMatrix.needsUpdate = true;
}

// 시상 전용 리그. 경기의 스윙/위상 계산과 분리하고 같은 인스턴스·색 버퍼를 쓴다.
// 두 마디의 교점을 굽힘 방향으로 고른다. 장갑과 부츠 끝점은 소품/얼음에 고정.
const down = new THREE.Vector3(0, -1, 0);
const axis = new THREE.Vector3(), joint = new THREE.Vector3(), dir = new THREE.Vector3();
const start = new THREE.Vector3(), bend = new THREE.Vector3();
const rot = new THREE.Quaternion(), scale = new THREE.Vector3(), bone = new THREE.Matrix4();
function chain(parent, slot, first, second, a, b, end) {
  axis.subVectors(end, start);
  const d = axis.length();
  axis.divideScalar(d);
  const reach = Math.max(1, d / (a + b));
  const along = (d * d + (a * a - b * b) * reach * reach) / (2 * d);
  const across = Math.sqrt(Math.max(0, (a * reach) ** 2 - along * along));
  joint.copy(bend).addScaledVector(axis, -bend.dot(axis)).normalize().multiplyScalar(across)
    .addScaledVector(axis, along).add(start);
  scale.set(1, reach, 1);
  rot.setFromUnitVectors(down, dir.subVectors(joint, start).normalize());
  first.setMatrixAt(slot, bone.compose(start, rot, scale).premultiply(parent));
  rot.setFromUnitVectors(down, dir.subVectors(end, joint).normalize());
  second.setMatrixAt(slot, bone.compose(joint, rot, scale).premultiply(parent));
}

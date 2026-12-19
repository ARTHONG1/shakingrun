import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, noise2, fbm, lerp } from '../noise.js';
import { TRACK_WIDTH } from './terrain.js';

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const near = { dist: 0, y: 0, i: 0 };

function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** 노이즈로 찌그러뜨린 바위 */
function rockGeometry(seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    tmpP.fromBufferAttribute(p, i);
    const n = 1 + 0.32 * noise2(tmpP.x * 1.7 + seed, tmpP.z * 1.7 + tmpP.y * 1.3 - seed) + 0.12 * noise2(tmpP.x * 4 - seed, tmpP.y * 4);
    tmpP.multiplyScalar(n);
    tmpP.y = tmpP.y > 0 ? tmpP.y * 0.8 : tmpP.y * 0.5; // 윗면은 납작하게
    p.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
  }
  g.computeVertexNormals();
  return g;
}

/** 지층 줄무늬가 있는 메사(탁상 대지) */
function mesaGeometry(seed) {
  const g = new THREE.CylinderGeometry(1, 1.25, 1, 40, 14, false);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color('#a14a2a'), b = new THREE.Color('#c9713f'), c = new THREE.Color('#7a3423');
  const tc = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    tmpP.fromBufferAttribute(p, i);
    const ang = Math.atan2(tmpP.z, tmpP.x);
    const y = tmpP.y + 0.5; // 0..1
    const r = Math.hypot(tmpP.x, tmpP.z);
    // 침식된 가장자리: 계단식 층
    const step = Math.floor(y * 7) / 7;
    const er = 1 + 0.18 * noise2(Math.cos(ang) * 2 + seed, Math.sin(ang) * 2 + step * 3) + 0.08 * noise2(ang * 6, y * 9 + seed);
    const flare = 1 + Math.pow(1 - y, 3) * 0.6;
    if (r > 0.01) { tmpP.x *= er * flare; tmpP.z *= er * flare; }
    p.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
    const band = 0.5 + 0.5 * Math.sin(y * 38 + noise2(ang * 2, seed) * 2);
    tc.copy(a).lerp(b, band).lerp(c, Math.max(0, 0.4 - y) * 1.2);
    col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 사와로 선인장 */
function cactusGeometry(rnd) {
  const parts = [];
  const H = 4.5 + rnd() * 3;
  const trunk = new THREE.CapsuleGeometry(0.42, H, 6, 10);
  trunk.translate(0, H / 2 + 0.4, 0);
  parts.push(trunk);
  const arms = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < arms; k++) {
    const side = k % 2 === 0 ? 1 : -1;
    const ang = rnd() * Math.PI * 2;
    const y0 = H * (0.35 + rnd() * 0.3);
    const out = 1.1 + rnd() * 0.5, up = 1.4 + rnd() * 1.6;
    const h1 = new THREE.CapsuleGeometry(0.3, out, 4, 8);
    h1.rotateZ(Math.PI / 2);
    h1.translate((side * out) / 2, y0, 0);
    const v1 = new THREE.CapsuleGeometry(0.3, up, 4, 8);
    v1.translate(side * out, y0 + up / 2, 0);
    for (const g of [h1, v1]) { g.rotateY(ang); parts.push(g); }
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  // 세로 주름(능선)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    tmpP.fromBufferAttribute(p, i);
    const a = Math.atan2(tmpP.z, tmpP.x);
    const rib = 1 + 0.06 * Math.cos(a * 12);
    p.setXYZ(i, tmpP.x * rib, tmpP.y, tmpP.z * rib);
  }
  g.computeVertexNormals();
  return paint(g, '#4f6b34');
}

function placeOK(track, x, z, minDist) {
  track.nearest(x, z, near);
  return near.dist > minDist;
}

export function buildProps(track, heightFn, seed = 11) {
  const rnd = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'props';

  // --- 원경 메사
  const mesaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false });
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + rnd() * 0.3;
    const dist = 620 + rnd() * 700;
    const x = Math.cos(ang) * dist * 1.2, z = Math.sin(ang) * dist;
    const m = new THREE.Mesh(mesaGeometry(i * 3.7), mesaMat);
    const r = 40 + rnd() * 90, h = 50 + rnd() * 90;
    m.scale.set(r, h, r * (0.6 + rnd() * 0.6));
    m.rotation.y = rnd() * Math.PI;
    m.position.set(x, heightFn(x, z) - 6 + h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }

  // --- 경주로 주변 바위(인스턴스)
  const rockMat = new THREE.MeshStandardMaterial({ color: '#9c4f31', roughness: 0.92 });
  const rockGeos = [rockGeometry(1.3), rockGeometry(5.1), rockGeometry(9.7)];
  const ROCKS = 520;
  const rockMeshes = rockGeos.map((g) => {
    const m = new THREE.InstancedMesh(g, rockMat, ROCKS);
    m.castShadow = true; m.receiveShadow = true; m.count = 0;
    group.add(m);
    return m;
  });
  for (let i = 0, tries = 0; i < ROCKS * 3 && tries < 20000; tries++) {
    const s = rnd() * track.length;
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = TRACK_WIDTH / 2 + 7 + Math.pow(rnd(), 1.6) * 260;
    const x = tmpP.x + tmpS.x * side * off + (rnd() - 0.5) * 20;
    const z = tmpP.z + tmpS.z * side * off + (rnd() - 0.5) * 20;
    const big = rnd() < 0.08;
    // 측면 카메라(약 16m)가 지나는 띠는 비워 둔다. 큰 바위는 더 멀리
    if (!placeOK(track, x, z, big ? 70 : TRACK_WIDTH / 2 + 18)) continue;
    const sc = big ? 4 + rnd() * 9 : 0.4 + Math.pow(rnd(), 2) * 2.4;
    const m = rockMeshes[i % 3];
    tmpQ.setFromEuler(new THREE.Euler(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4));
    tmpS.set(sc * (0.8 + rnd() * 0.6), sc * (0.6 + rnd() * 0.5), sc * (0.8 + rnd() * 0.6));
    tmpM.compose(new THREE.Vector3(x, heightFn(x, z) + sc * 0.15, z), tmpQ, tmpS);
    m.setMatrixAt(m.count++, tmpM);
    i++;
  }
  rockMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); });

  // --- 선인장(형태 6종 × 인스턴스)
  const cactusMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const CVAR = 6, PER = 40;
  for (let v = 0; v < CVAR; v++) {
    const im = new THREE.InstancedMesh(cactusGeometry(rnd), cactusMat, PER);
    im.castShadow = true; im.receiveShadow = true; im.count = 0;
    for (let tries = 0; im.count < PER && tries < 2000; tries++) {
      const s = rnd() * track.length;
      track.sample(s, tmpP, null, tmpS);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = TRACK_WIDTH / 2 + 10 + Math.pow(rnd(), 1.3) * 180;
      const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
      if (!placeOK(track, x, z, TRACK_WIDTH / 2 + 20)) continue;
      const sc = 0.7 + rnd() * 0.6;
      tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      tmpM.compose(new THREE.Vector3(x, heightFn(x, z) - 0.3, z), tmpQ, tmpS.set(sc, sc, sc));
      im.setMatrixAt(im.count++, tmpM);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  // --- 마른 덤불(텀블위드 느낌)
  const bushGeo = new THREE.IcosahedronGeometry(0.6, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: '#8a7344', roughness: 1, flatShading: true });
  const bush = new THREE.InstancedMesh(bushGeo, bushMat, 700);
  bush.count = 0; bush.castShadow = true;
  for (let tries = 0; bush.count < 700 && tries < 6000; tries++) {
    const s = rnd() * track.length;
    track.sample(s, tmpP, null, tmpS);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = TRACK_WIDTH / 2 + 5.5 + Math.pow(rnd(), 1.8) * 120;
    const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
    if (!placeOK(track, x, z, TRACK_WIDTH / 2 + 5)) continue;
    const sc = 0.5 + rnd() * 1.1;
    tmpQ.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0));
    tmpM.compose(new THREE.Vector3(x, heightFn(x, z) + sc * 0.3, z), tmpQ, tmpS.set(sc, sc * 0.7, sc));
    bush.setMatrixAt(bush.count++, tmpM);
  }
  bush.instanceMatrix.needsUpdate = true; bush.computeBoundingSphere();
  group.add(bush);

  // --- 경주로 표시 깃대(50m 간격), 끝에 작은 등불
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6); poleGeo.translate(0, 1.6, 0);
  const flagGeo = new THREE.PlaneGeometry(1.1, 0.7, 6, 1); flagGeo.translate(0.55, 2.75, 0);
  const lampGeo = new THREE.SphereGeometry(0.16, 10, 8); lampGeo.translate(0, 3.3, 0);
  const nPoles = Math.floor(track.length / 25);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.6 }), nPoles * 2);
  const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.7 }), nPoles * 2);
  const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.9), toneMapped: true }), nPoles * 2);
  poles.castShadow = true; flags.castShadow = true;
  const flagCols = ['#ffd23f', '#ff5d73', '#3ec5ff', '#7cff6b'].map((c) => new THREE.Color(c));
  let k = 0;
  const tang = new THREE.Vector3();
  for (let i = 0; i < nPoles; i++) {
    const s = i * 25;
    track.sample(s, tmpP, tang, tmpS);
    for (const side of [-1, 1]) {
      const off = TRACK_WIDTH / 2 + 2.2;
      const x = tmpP.x + tmpS.x * side * off, z = tmpP.z + tmpS.z * side * off;
      const y = heightFn(x, z);
      tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-tang.x, -tang.z) + Math.PI / 2);
      tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, tmpS.clone().set(1, 1, 1));
      poles.setMatrixAt(k, tmpM); flags.setMatrixAt(k, tmpM); lamps.setMatrixAt(k, tmpM);
      flags.setColorAt(k, flagCols[(i + (side > 0 ? 1 : 0)) % 4]);
      k++;
    }
  }
  flags.userData.wave = true;
  flags.material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = flags.userData.time = { value: 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float fx = max(position.x, 0.0);
        transformed.z += sin(fx * 4.0 - uTime * 7.0 + instanceMatrix[3].x * 0.3) * 0.12 * fx;`);
  };
  for (const m of [poles, flags, lamps]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); group.add(m); }

  // --- 출발·결승 아치
  group.add(buildArch(track, heightFn));

  return { group, flags };
}

function buildArch(track, heightFn) {
  const g = new THREE.Group();
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
  track.sample(0, p, t, r);
  const W = TRACK_WIDTH + 4;
  const stone = new THREE.MeshStandardMaterial({ color: '#b5653f', roughness: 0.85 });
  const towerGeo = new THREE.BoxGeometry(1.8, 11, 1.8);
  towerGeo.translate(0, 5.5, 0);
  for (const side of [-1, 1]) {
    const tw = new THREE.Mesh(towerGeo, stone);
    tw.position.set(p.x + r.x * side * W / 2, heightFn(p.x + r.x * side * W / 2, p.z + r.z * side * W / 2) - 0.5, p.z + r.z * side * W / 2);
    tw.castShadow = true; tw.receiveShadow = true;
    g.add(tw);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 4), stone);
    cap.position.copy(tw.position).add(new THREE.Vector3(0, 12.1, 0));
    cap.rotation.y = Math.PI / 4;
    cap.castShadow = true;
    g.add(cap);
    // 횃불
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.6) }));
    fire.position.copy(tw.position).add(new THREE.Vector3(0, 13.6, 0));
    fire.userData.flicker = true;
    g.add(fire);
  }
  // 가로 현수막: 캔버스 없이 셰이더로 체크무늬 + 빛나는 띠
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(W, 2.2, 0.5),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);}',
      fragmentShader: /* glsl */ `varying vec2 vUv;
        void main(){
          float c = mod(floor(vUv.x * 30.0) + floor(vUv.y * 3.0), 2.0);
          vec3 col = mix(vec3(0.03), vec3(0.95), c);
          float band = smoothstep(0.08, 0.0, abs(vUv.y - 0.5) - 0.12);
          col = mix(col, vec3(3.2, 1.3, 0.35), band);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  banner.position.set(p.x, p.y + 9.8, p.z);
  banner.rotation.y = Math.atan2(-r.z, r.x);
  banner.castShadow = true;
  g.add(banner);
  g.name = 'arch';
  return g;
}

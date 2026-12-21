import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep as ease, lerp } from './noise.js';

const vec = () => new THREE.Vector3();
export function newPose() {
  return { feet: [vec(), vec()], toe: [0, 0], hands: [vec(), vec()], chest: new THREE.Matrix4(),
    prize: new THREE.Object3D() };
}

// All times are shot-local. The exact same transform drives both grips and the metal.
export function animate(p, rank, u, time, phase, yaw, gaze) {
  const first = rank === 1, silver = rank === 2;
  const drop = 1 - ease(0, .074, u), step = 1 - ease(.035, .14, u);
  const squash = ease(.045, .102, u) * (1 - ease(.102, .228, u));
  const rise = ease(.18, .24, u) * (1 - ease(.24, .31, u));
  const reveal = ease(.09, .24, u), lift = ease(.33, .525, u);
  const flex = ease(.265, .34, u) * (1 - ease(.34, .43, u));
  const punch = ease(.43, .52, u) * (1 - ease(.52, .63, u));
  const wave = Math.sin(time * 4.6 + phase);
  p.time = time + phase;
  p.yaw = yaw;
  p.hip = .922 + .176 * drop - .194 * squash + .012 * rise - .08 * flex + .011 * punch + .007 * wave;
  p.feet[0].set(-.19, .094 + .255 * drop, .106 + .09 * drop);
  p.feet[1].set(.197, .094 + .315 * step, -.09 - .24 * step);
  p.toe[0] = -.34 * drop; p.toe[1] = .72 * step;
  p.twist = (silver ? 1 : -1) * (.38 * (1 - reveal) + .115 * lift) + wave * .032;
  p.lean = .34 * squash + .12 * drop + .085 * flex - .042 * lift;
  p.turn = gaze - p.twist * .86 + (silver ? .31 * (lift - ease(.55, .77, u)) : 0);
  p.nod = .36 * (1 - reveal) + .12 * flex - (first ? .29 : .105) * punch - .028 * lift + wave * .024;
  p.tilt = (silver ? -.11 : .085) * lift + wave * .018;
  p.eye = (1 - squash) * (1 - punch * .96);
  p.smile = .24 + .45 * reveal + .31 * lift;
  const prize = p.prize;
  if (first) {
    // Low carry, brief countermovement, then clear the brim of the hat.
    prize.position.set(.026 * wave, .235 - .05 * flex + .932 * lift + .024 * punch,
      .362 + .128 * Math.sin(lift * Math.PI) - .157 * lift);
    prize.rotation.set(-.07 + .085 * wave, -p.twist * .61, .042 * wave);
    prize.updateMatrix();
    for (let k = 0; k < 2; k++) p.hands[k].set((2*k-1) * .317, 0, 0).applyMatrix4(prize.matrix);
  } else {
    const show = silver ? lift : 0;
    prize.position.set(.366 * show + .019 * wave, .342 + .496 * show + .025 * punch,
      .197 + .158 * show + .04 * squash);
    prize.rotation.set(-.12 + .13 * Math.sin(p.time * 8), -.33 * show, .12 * wave);
    prize.updateMatrix();
    p.hands[1].set(.39, .137, .103 + .074 * wave);
    if (silver) {
      p.hands[1].set(.046, -.112, -.025).applyMatrix4(prize.matrix);
      p.hands[0].set(-.394 - .16 * lift, .15 + .155 * lift, .15);
    } else {
      p.hands[0].set(lerp(-.39, -.129, lift), .19 + .326 * lift + .039 * punch, .25 + .038 * lift);
    }
  }
}

// Revolved, stepped profiles. The raised star and midnight enamel are part of the
// same batch as the turned metal, including the two swept handles of the cup.
function jewel(cup) {
  const pieces = [];
  function add(g, tint = 1) {
    const part = g.index ? g.toNonIndexed() : g;
    part.deleteAttribute('uv');
    part.setAttribute('finish', new THREE.BufferAttribute(new Float32Array(part.attributes.position.count).fill(tint), 1));
    pieces.push(part);
  }
  function turn(points, enamel = 1) {
    const g = new THREE.LatheGeometry(points.map(([r,y]) => new THREE.Vector2(r,y)), 40);
    add(cup ? g : g.rotateX(Math.PI / 2), enamel);
  }
  if (cup) {
    turn([[0,-.027],[.144,-.027],[.16,-.019],[.16,-.008],[.127,.004],[.127,.058],[.14,.064],
      [.135,.076],[.073,.082],[.052,.111],[.051,.15],[.086,.167],[.084,.184],[.104,.195],
      [.153,.215],[.198,.267],[.223,.346],[.225,.408],[.239,.418],[.24,.436],[.229,.444],
      [.214,.438],[.209,.342],[.184,.281],[.126,.237],[0,.214]]);
    turn([[.129,.002],[.13,.009],[.13,.05],[.129,.057]], 0);
    turn([[.226,.369],[.229,.373],[.229,.39],[.226,.394]], .45);
    for (const s of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3([[.211,.347],[.315,.382],[.378,.324],[.361,.196],
        [.317,0],[.255,-.002],[.22,.091],[.15,.22]].map(([x,y]) => new THREE.Vector3(s*x,y,0)));
      add(new THREE.TubeGeometry(path, 28, .023, 8));
    }
  } else {
    turn([[0,-.022],[.117,-.022],[.131,-.011],[.131,.013],[.124,.023],[.115,.026],
      [.11,.018],[.103,.016],[.1,.022],[.096,.022],[.091,.016],[0,.016]]);
    add(new THREE.TorusGeometry(.025,.008,6,16).translate(0,.143,0));
  }
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .041 : .077, a = i * Math.PI / 5;
    star[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), r * Math.cos(a));
  }
  star.closePath();
  if (cup) add(new THREE.CylinderGeometry(.091,.091,.038,32).rotateX(Math.PI/2).translate(0,.318,.211), 0);
  add(new THREE.ExtrudeGeometry(star, { depth: .009, bevelThickness: .006, bevelSize: .004, bevelSegments: 1 })
    .translate(0,cup ? .318 : 0,cup ? .231 : .017), cup ? 1 : .35);
  return mergeGeometries(pieces);
}

// Analytic studio reflections: horizon, soft boxes, pin lights. No cube capture.
export function regalia(scene, capacity, uniforms) {
  const metal = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float finish;
      varying vec3 N, V;
      varying float f;
      void main(){
        vec4 p = instanceMatrix * vec4(position,1.);
        V = cameraPosition - p.xyz;
        N = mat3(instanceMatrix) * normal;
        f = finish;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 alloy;
      varying vec3 N, V;
      varying float f;
      void main(){
        vec3 n = normalize(N), v = normalize(V), r = reflect(-v,n);
        float rim = pow(1.-abs(dot(n,v)),3.);
        float h = r.y+.16*r.x;
        float sky = smoothstep(-.14,.19,h) * (1.-smoothstep(.26,1.,h));
        float strip = 1.-smoothstep(.015,.18,abs(r.x-.49*r.y+.57));
        float spot = pow(max(0.,dot(r,normalize(vec3(.68,.29,.67)))),36.);
        vec3 light = alloy*(.19+1.34*sky+.74*abs(h)+3.2*strip+6.*spot+1.7*rim);
        light += vec3(.83,.92,1.) * (spot*2.6+rim*.49+strip*strip*.65);
        vec3 ink = vec3(.009,.017,.059)*(1.+4.*sky)+vec3(.08,.21,.42)*(strip+rim);
        gl_FragColor = vec4(mix(ink,light,f*f),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  function batch(g, mat, n) {
    const mesh = new THREE.InstancedMesh(g,mat,n);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const cup = batch(jewel(true), metal, capacity), medal = batch(jewel(false), metal, capacity);
  const ribbon = batch(new THREE.BoxGeometry(1,1,1), new THREE.MeshStandardMaterial({color:0xaf204b}), 4*capacity);
  const a = vec(), b = vec(), mid = vec(), d = vec(), up = vec().set(0,1,0), temp = new THREE.Object3D();
  function strap(chest, from, to) {
    temp.position.lerpVectors(from, to, .5);
    temp.scale.set(.039, from.distanceTo(to) + .007, .011);
    temp.quaternion.setFromUnitVectors(up, d.subVectors(from,to).normalize());
    temp.updateMatrix();
    ribbon.setMatrixAt(ribbon.count++, temp.matrix.premultiply(chest));
  }
  return (actors, first) => {
    cup.count = medal.count = ribbon.count = 0;
    const prize = first ? cup : medal;
    for (const p of actors) {
      prize.setMatrixAt(prize.count++, temp.matrix.multiplyMatrices(p.chest,p.prize.matrix));
      if (first) continue;
      b.set(0,.148,0).applyMatrix4(p.prize.matrix);
      for (const s of [-1,1]) {
        a.set(s*.134,.635,.115);
        mid.lerpVectors(a,b,.49);
        const raised = ease(.52,.97,b.y);
        mid.x += .17 * raised;
        mid.y -= .026 + .234 * raised;
        mid.z += .045 + .013 * Math.sin(p.time*8);
        strap(p.chest,a,mid); strap(p.chest,mid,b);
      }
    }
    prize.instanceMatrix.needsUpdate = ribbon.instanceMatrix.needsUpdate = true;
  };
}

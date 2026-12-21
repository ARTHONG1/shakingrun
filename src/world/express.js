import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothstep } from '../noise.js';

const PI = Math.PI, H = PI / 2, SIDES = [-1, 1];
const RED = 0xe40833, WINE = 0x820f2c, GOLD = 0xffae27, BRASS = 0xffdd79, PINE = 0x007458;
const INK = 0x171a32, STEEL = 0x405074, ICE = 0xc6e6ff, SNOW = 0xfffaff;
const LIT = new THREE.Color(4.8, 1.75, .26), WHITE = new THREE.Color(8, 5, 1.8);
const R = 78, OFFSET = 11.75, DECK = 1.85, BAY = 6;

// 같은 관절에 속한 부품은 정점색을 입혀 한 번에 그린다. 원통의 기본 축은 Y.
function workshop() {
  const parts = [], c = new THREE.Color();
  function add(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const a = new Float32Array(g.attributes.position.count * 3);
    c.set(color);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    parts.push(g.translate(x, y, z));
  }
  const box = (color,x,y,z,w,h,d,rx,ry,rz) => add(new THREE.BoxGeometry(w,h,d),color,x,y,z,rx,ry,rz);
  const drum = (color,x,y,z,r,h,top=r,rx=0,rz=0,n=18) =>
    add(new THREE.CylinderGeometry(top,r,h,n),color,x,y,z,rx,0,rz);
  const ball = (color,x,y,z,w,h=w,d=w) => add(new THREE.SphereGeometry(1,10,7).scale(w,h,d),color,x,y,z);
  const ring = (color,x,y,z,r,t,ry=0,rx=0) => add(new THREE.TorusGeometry(r,t,6,24),color,x,y,z,rx,ry);
  function star(color,x,y,z,r,ry=0) {
    const path = new THREE.Shape();
    for (let i=0; i<10; i++) {
      const a = i*PI/5, s = i%2 ? r*.46 : r;
      if (!i) path.moveTo(0,s); else path.lineTo(Math.sin(a)*s,Math.cos(a)*s);
    }
    add(new THREE.ShapeGeometry(path),color,x,y,z,0,ry);
  }
  function pack() {
    const g = mergeGeometries(parts);
    parts.length = 0;
    return g;
  }
  return { box, drum, ball, ring, star, pack };
}

// 선로는 주로의 바깥으로 휜다. 교각과 차량 모두 같은 호 길이를 사용한다.
function place(obj, s) {
  const a = s/R;
  obj.position.set(OFFSET+R*(1-Math.cos(a)), DECK, R*Math.sin(a));
  obj.rotation.set(0,a,0);
}

function bridge({box,drum}) {
  box(INK,0,-.47,0,4.5,.48,6.18);
  box(ICE,0,-.26,0,4.65,.12,6.18);
  for (let i=-2; i<=2; i++) box(0x86443a,0,-.18,i*1.2,3.65,.15,.36);
  box(STEEL,0,-3.65,0,3.8,5.9,.64);
  for (const v of SIDES) {
    box(STEEL,1.36*v,-.08,0,.21,.16,6.15);
    box(ICE,1.36*v,-.02,0,.24,.05,6.15);
    const x = 2.23*v;
    box(WINE,x,-.56,0,.22,.63,6.2);
    box(GOLD,x,-.76,0,.25,.07,6.2);
    box(RED,x,-3.62,0,.46,5.8,.5);
    box(GOLD,x,-1.36,0,.5,.15,.59);
    for (const side of SIDES) {
      box(PINE,x,-1.7,side*1.45,.28,.31,3.66,-side*.55);
      box(BRASS,x+v*.1,-1.76,side*1.45,.12,.085,3.68,-side*.55);
      box(LIT,x+v*.14,-.48,side*1.5,.06,.22,.22,PI/4);
    }
    box(PINE,x,-.12,0,.29,.35,.34);
    drum(LIT,x,.16,0,.14,.32,.17,0,0,6);
    drum(GOLD,x,.39,0,.24,.18,0,0,0,6);
  }
}

function engine({box,drum,ball,ring,star}) {
  // 암적색 프레임, 금띠 두른 보일러와 황동 배관
  box(INK,0,1.56,0,2.52,1.3,9.7);
  box(WINE,0,2.25,0,3.53,.31,10.3);
  box(GOLD,0,2.43,0,3.6,.09,10.36);
  drum(RED,0,3.57,.83,1.43,6.56,1.43,H,0,32);
  drum(INK,0,3.57,4.45,1.43,.82,1.43,H,0,32);
  for (const z of [-2,-.37,1.26,2.89,4.06,4.84]) {
    drum(GOLD,0,3.57,z,1.49,.15,1.49,H,0,32);
    drum(BRASS,0,3.57,z+.06,1.5,.04,1.5,H,0,32);
  }
  for (const v of SIDES) {
    for (const y of [3,3.88]) drum(BRASS,1.48*v,y,1.08,.055,6.62,.055,H,0,8);
    for (let i=0; i<14; i++) ball(BRASS,1.77*v,2.25,i*.73-4.7,.055);
    drum(WINE,1.63*v,1.36,3.29,.35,1.33,.35,H);
    for (const z of [2.66,3.89]) drum(GOLD,1.63*v,1.36,z,.39,.16,.39,H);
    drum(BRASS,1.795*v,1.36,2.05,.085,1.2,.085,H);
  }
  // 부채꼴 제설판과 완충기
  box(RED,0,1.7,5.07,3.94,.54,.47);
  box(BRASS,0,1.96,5.07,3.97,.08,.5);
  for (let i=-6; i<=6; i++) {
    const d = 1.25-.09*Math.abs(i);
    box(i%2 ? RED : GOLD,i*.27,.87,5.19+d*.5,.17,Math.hypot(1.33,d),.18,-Math.atan(d/1.33));
  }
  for (const v of SIDES) {
    box(WINE,.84*v,.21,6.15,.24,.21,1.95,0,-v*1.26);
    drum(INK,1.35*v,1.7,5.4,.27,.34,.27,H);
    drum(LIT,1.35*v,1.7,5.58,.17,.04,.17,H);
  }
  // 정면 리스 안의 전조등과 리본
  ring(PINE,0,3.57,4.94,1.08,.23);
  for (let i=0; i<20; i++) {
    const a=i*PI/10;
    ball(i%2 ? RED : LIT,1.09*Math.sin(a),3.57+1.09*Math.cos(a),5.15,i%2 ? .118 : .075);
  }
  for (const v of SIDES) {
    ball(RED,v*.32,2.57,5.31,.34,.23,.12);
    box(RED,v*.22,2.26,5.31,.2,.62,.08,0,0,v*.42);
  }
  ball(GOLD,0,2.56,5.43,.16);
  drum(GOLD,0,3.57,5.14,.72,.59,.63,H);
  ring(BRASS,0,3.57,5.43,.56,.09);
  ball(WHITE,0,3.57,5.46,.51,.51,.18);
  // 나팔 굴뚝, 증기 돔, 종
  drum(GOLD,0,5,3.36,.68,.42,.43);
  drum(INK,0,5.46,3.36,.43,.75,.37);
  drum(BRASS,0,5.82,3.36,.48,.14);
  drum(RED,0,6.2,3.36,.44,.72,.84);
  drum(GOLD,0,6.61,3.36,.89,.21);
  drum(INK,0,6.74,3.36,.75,.07);
  drum(GOLD,0,5.18,-1.02,.54,.64);
  ball(BRASS,0,5.51,-1.02,.54,.38,.54);
  ring(GOLD,0,5.32,1.12,.58,.065,0);
  drum(GOLD,0,5.46,1.12,.42,.59,.18);
  ball(BRASS,0,5.12,1.12,.14);
  // 운전실의 눈 쌓인 지붕과 내민 창틀
  box(RED,0,3.35,-3.63,3.64,1.82,2.97);
  box(GOLD,0,4.23,-3.63,3.84,.18,3.14);
  box(INK,0,5.13,-3.63,3.36,1.78,2.87);
  for (const v of SIDES) {
    const x = v*1.83;
    box(WINE,x,3.32,-3.63,.08,1.16,2.44);
    for (const y of [2.74,3.9]) box(GOLD,x,y,-3.63,.14,.055,2.51);
    star(BRASS,1.9*v,3.32,-3.63,.52,v*H);
    for (const z of [-5,-2.26]) box(RED,x,5.08,z,.27,1.76,.26);
    for (const z of [-5.09,-2.17]) {
      box(LIT,v*.88,5.08,z,1.24,1.42,.07);
      box(GOLD,v*.88,5.15,z,.08,1.54,.12);
      box(GOLD,v*.88,5.31,z,1.32,.09,.12);
    }
    box(LIT,x,5.08,-3.63,.085,1.5,2.48);
    box(GOLD,x,5.42,-3.63,.13,.1,2.52);
    box(GOLD,x,5.08,-3.63,.13,1.54,.095);
  }
  box(PINE,0,6,-3.63,4.36,.35,3.65);
  box(GOLD,0,5.85,-3.63,4.41,.11,3.72);
  ball(SNOW,0,6.16,-3.63,2.32,.45,2.02);
  for (const v of SIDES) for (let j=-4; j<=4; j++) {
    ball(j%2 ? LIT : RED,v*2.19,5.8,-3.63+j*.39,.094);
  }
  star(LIT,0,6.06,-1.76,.4);
}

function tender({box,ball,drum,star}) {
  box(INK,0,1,-.1,2.55,.68,6.5);
  box(RED,0,1.92,0,3.65,1.43,6.1);
  for (const y of [1.28,2.55]) box(GOLD,0,y,0,3.82,.14,6.19);
  for (const v of SIDES) for (let j=-2; j<=2; j++) star(BRASS,v*1.84,1.93,j*1.1,.36,v*H);
  // 추월 뒤에도 보이는 후미등과 금별
  box(PINE,0,1.92,-3.08,2.3,1.11,.09);
  star(LIT,0,1.92,-3.14,.5,PI);
  for (const v of SIDES) {
    drum(GOLD,v*1.45,1.96,-3.14,.27,.22,.27,H);
    ball(LIT,v*1.45,1.96,-3.26,.186);
    box(GOLD,v*.78,1.92,-3.14,.61,.077,.06);
  }
  // 솔잎 사이 전구와 십자 띠 선물 상자
  for (let i=0; i<3; i++) {
    const r = 1.44-.3*i, y = 3.54+i*.84;
    drum(PINE,.12,y,-1.19,r,1.98,.09);
    drum(SNOW,.12,y+.3,-1.19,r*.79,1.66,.06);
    for (let j=0; j<12; j++) {
      const a = j*PI/6;
      ball(j%2 ? LIT : RED,.12+r*.91*Math.cos(a),y-.78,-1.19+r*.91*Math.sin(a),.104);
    }
  }
  star(LIT,.12,6.44,-1.19,.54,-1.07);
  for (let j=0; j<4; j++) {
    const x = j%2 ? .88 : -.88, z = j<2 ? .68 : 2.13, h = 1.03+j*.26;
    box([0x0c947c,WINE,0x7543c7,RED][j],x,2.6+h/2,z,1.48,h,1.34);
    box(BRASS,x,2.6+h/2,z,1.51,h+.03,.2);
    box(GOLD,x,2.6+h/2,z,.21,h+.05,1.37);
    for (const v of SIDES) ball(GOLD,x,2.63+h,z+v*.18,.16,.17,.23);
  }
}

function wheels({drum,box,ring}) {
  // 차축 단위로 복제한다. 구동륜과 탄수차 바퀴는 반지름에 따라 회전수가 다르다.
  drum(INK,0,0,0,.18,2.74,.18,0,H);
  for (const v of SIDES) {
    const x = v*1.36;
    ring(INK,x,0,0,.92,.135,H);
    ring(GOLD,x+v*.095,0,0,.89,.069,H);
    ring(RED,x,0,0,.8,.081,H);
    for (let j=0; j<6; j++) box(RED,x,0,0,.152,1.61,.104,j*PI/6);
    drum(BRASS,x,0,0,.26,.34,.26,0,H);
    box(WINE,x,0,-.57,.18,.67,.23);
    drum(BRASS,x+v*.16,.49,0,.13,.21,.13,0,H,10);
  }
}

function snowman({drum,ball,box,ring},hat) {
  ball(SNOW,0,0,0,.53,.6,.53);
  ball(SNOW,0,.76,0,.49);
  ring(hat,0,.36,0,.44,.104,0,H);
  box(hat,-.24,.12,.48,.18,.56,.1,0,0,-.21);
  for (const v of SIDES) {
    ball(INK,v*.177,.84,.445,.061,.082,.052);
    ball(0xff7785,v*.273,.66,.39,.086,.051,.042);
  }
  for (let j=-2; j<=2; j++) ball(INK,j*.078,.556+.016*j*j,.442,.032);
  drum(0xff7005,0,.722,.6,.095,.4,0,H,0,9);
  if (hat===RED) {
    drum(INK,0,1.16,0,.56,.088);
    drum(INK,0,1.4,0,.346,.47,.397);
    drum(RED,0,1.29,0,.38,.14);
    ball(SNOW,0,1.64,0,.38,.084,.38);
  } else {
    drum(RED,0,1.32,0,.53,.73,0);
    ring(SNOW,0,1,0,.445,.104,0,H);
    ball(SNOW,0,1.66,0,.144);
  }
  ball(hat,-.49,.12,.29,.17);
}

// 김은 푸른 그림자에서 살구색으로 밝아지는 부드러운 덩어리. 불티도 같은 평면을 쓴다.
function sprites(parent,count,glow) {
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader:`
      varying vec2 q;
      void main(){
        vec4 p = modelViewMatrix * instanceMatrix[3];
        q = position.xy;
        p.xy += instanceMatrix[0].xy * q;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader:`
      varying vec2 q;
      void main(){
        float r = dot(q,q);
        float f = max(0.,1.-r);
        ${glow ? `
          float ray = max(0.,1.-28.*min(abs(q.x),abs(q.y)));
          gl_FragColor = vec4(3.,1.38,.3, f*f*(.13+.33*ray)+.85*smoothstep(.96,1.,f));` : `
          vec3 col = mix(vec3(.34,.46,.8),vec3(1.35,1.1,1.),.52+.48*q.y);
          gl_FragColor = vec4(col,.67*smoothstep(0.,.83,f));`}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),mat,count);
  mesh.frustumCulled = false;
  mesh.renderOrder = glow ? 2 : 1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(mesh);
  return mesh;
}

export function createScene({scene,camera}) {
  const root = new THREE.Group(), loco = new THREE.Group(), car = new THREE.Group();
  root.name = 'express';
  root.visible = false;
  root.add(loco,car);
  scene.add(root);
  const kit = workshop(), {box,ball,drum,pack} = kit;
  // 해를 등졌을 때도 에나멜과 금박의 색이 남도록 정점색으로 반사광을 보충한다.
  const paint = new THREE.MeshPhongMaterial({vertexColors:true,specular:0x625548,shininess:38});
  paint.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .34;');
  };
  function part(parent) {
    const m = new THREE.Mesh(pack(),paint);
    parent.add(m);
    return m;
  }
  function batch(parent,n) {
    const m = new THREE.InstancedMesh(pack(),paint,n);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(m);
    return m;
  }
  bridge(kit);
  const spans = batch(root,25), node = new THREE.Object3D();
  engine(kit);
  box(GOLD,-2.2,4.26,-3.63,.93,.13,1.84);
  box(RED,-2.2,4.1,-3.63,.88,.2,1.72);
  const body = part(loco);
  tender(kit);
  box(INK,0,1.26,3.67,.46,.36,1.55);
  const cargo = part(car);
  wheels(kit);
  const axles = batch(loco,5), small = new THREE.InstancedMesh(axles.geometry,paint,2);
  small.frustumCulled = false;
  small.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  car.add(small);
  for (const v of SIDES) {
    box(GOLD,v*1.64,0,-1.71,.11,.195,4.68);
    box(WINE,v*1.706,0,-1.71,.024,.065,4.44);
    for (let j=-1; j<=1; j++) drum(BRASS,v*1.67,0,-1.71+2.21*j,.165,.18,.165,0,H,12);
  }
  const rods = part(loco);
  for (const v of SIDES) {
    box(BRASS,v*1.795,0,0,.1,.13,2.16);
    drum(GOLD,v*1.795,0,1.08,.15,.14,.15,0,H,12);
  }
  const link = part(loco);
  // 창밖의 기관사와 선물 더미 위의 조수
  snowman(kit,RED);
  const driver = part(loco);
  snowman(kit,PINE);
  const helper = part(car);
  helper.scale.setScalar(1.18);
  drum(0x6a3024,0,.32,0,.051,.7,.048,0,0,7);
  drum(SNOW,0,.59,0,.14,.1);
  ball(RED,0,.78,0,.17,.217,.16);
  ball(RED,-.146,.734,.023,.098);
  const arm = part(driver), arm2 = arm.clone();
  helper.add(arm2);
  arm.position.set(.36,.16,.22);
  arm2.position.copy(arm.position);

  const steam = sprites(loco,60,false), sparks = sprites(loco,75,true);
  const matrix = new THREE.Matrix4();
  function puff(mesh,x,y,z,w,h=w) {
    matrix.makeTranslation(x,y,z);
    matrix.elements[0] = w;
    matrix.elements[1] = h;
    mesh.setMatrixAt(mesh.count++,matrix);
  }
  function plume(t,level,reduced) {
    const n = 10-level, lobes = level<3 ? 4 : 3;
    steam.count = sparks.count = 0;
    for (let i=0; i<n; i++) {
      const a = (t+i/n)%1, z = 3.36-14*a*a, y = 6.83+5.8*a+Math.sin(a*11)*.21;
      const r = (.42+2.05*a)*(1-smoothstep(.72,1,a));
      for (let j=0; j<lobes; j++) {
        const b = j*2.4+a*6;
        puff(steam,r*.6*Math.sin(b),y+r*.46*Math.cos(b),z+r*.73*Math.cos(b*2),r*(1-j*.095));
      }
    }
    puff(sparks,0,3.57,5.68,2.3);
    for (let v=-1; v<=1; v+=2) {
      puff(sparks,v*1.35,1.7,5.65,.67);
      for (let i=0; i<6; i++) {
        const a = (t*2+i/6)%1;
        puff(steam,v*(1.88+a),.71+.43*a,3.56-3.75*a,.48*Math.sin(PI*a),.31*Math.sin(PI*a));
      }
      for (let j=-4; j<=4; j++) puff(sparks,v*2.26,5.8,-3.63+j*.39,.27+.11*Math.cos(j+t*7));
    }
    if (!reduced) for (let i=0; i<54-level*10; i++) {
      const a = (t*1.4+i*.618)%1, b = i*3.87;
      const r = (.065+.11*Math.sin(b)**2)*Math.sin(PI*a);
      puff(sparks,Math.cos(b)*a*3.2,6.84+a*(3+Math.sin(b)*3),3.35-13*a,r,r*1.5);
    }
    sparks.instanceMatrix.needsUpdate = steam.instanceMatrix.needsUpdate = true;
  }

  // 선수는 전경, 열차는 후경. 두 시선의 이등분선을 기준으로 차선과 화면비에 맞춰 화각을 맞춘다.
  const foot = new THREE.Vector3(), head = foot.clone(), stack = foot.clone(), roof = foot.clone();
  const nose = foot.clone(), lamp = foot.clone(), focus = [foot,head,stack,roof,nose,lamp];
  function frame(u,x,reduced,eye,look) {
    const catchUp = reduced ? 1 : smoothstep(0,.4,u);
    const lift = reduced ? 0 : smoothstep(.39,.64,u)-smoothstep(.64,.86,u);
    const turn = reduced ? 0 : smoothstep(.45,.81,u);
    const leave = reduced ? 0 : smoothstep(.8,1,u);
    const far = (7-x)/14, aspect = camera?.aspect || 16/9;
    eye.set(x+.65-1.7*far-(6.35+2.1*far)*catchUp-4.5*lift+(6.8+1.8*far)*leave,
      3.45+9.8*lift+.6*leave,5.2+1.74*catchUp-13*turn);
    eye.x -= 7*(1-smoothstep(.48,.95,aspect));
    foot.set(x,0,0);
    head.set(x,2.4,0);
    const c = Math.cos(loco.rotation.y), s = Math.sin(loco.rotation.y);
    const px = loco.position.x, pz = loco.position.z;
    stack.set(px+s*3.36,DECK+6.8,pz+c*3.36);
    roof.set(px-2*c-3.63*s,DECK+6.54,pz+2*s-3.63*c);
    nose.set(px-1.8*c+5.5*s,DECK+.3,pz+1.8*s+5.5*c);
    lamp.set(px+5.5*s,DECK+3.57,pz+5.5*c);
    const a = 1/Math.hypot(x-eye.x,eye.z), b = 1/Math.hypot(px-eye.x,pz-eye.z);
    const yaw = Math.atan2((x-eye.x)*a+(px-eye.x)*b,-eye.z*a+(pz-eye.z)*b);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    let top = -PI, bottom = PI;
    for (let i=0; i<focus.length; i++) {
      const p = focus[i], d = dx*(p.x-eye.x)+dz*(p.z-eye.z);
      const angle = Math.atan2(p.y-eye.y,d);
      top = Math.max(top,angle);
      bottom = Math.min(bottom,angle);
    }
    const pitch = (top+bottom)*.5+.015, cp = Math.cos(pitch), sp = Math.sin(pitch);
    look.set(eye.x+dx*cp*10,eye.y+sp*10,eye.z+dz*cp*10);
    let width = 0;
    for (let i=0; i<focus.length; i++) {
      const p = focus[i], vx = p.x-eye.x, vz = p.z-eye.z;
      width = Math.max(width,Math.abs(vx*dz-vz*dx)/((vx*dx+vz*dz)*cp+(p.y-eye.y)*sp));
    }
    const horizontal = 2*Math.atan(1.18*width/aspect);
    return Math.max(32,Math.min(92,Math.max(horizontal,(top-bottom)*1.27)*180/PI));
  }

  function update(u,x,level,reduced,eye,look) {
    // 추월 직전 속도를 맞췄다가 마지막에 가속. 바퀴와 침목은 같은 주행거리로 움직인다.
    const s = reduced ? -.8 : -16*(1-smoothstep(-.1,.39,u)) + 4*u-1.7 + 18*smoothstep(.73,1.06,u);
    const travel = u*(reduced ? 15 : 76), roll = travel+s;
    const t = u*(reduced ? 1.4 : 4.6), phase = t*2*PI;
    place(loco,s);
    place(car,s-9.25);
    const shift = travel%BAY;
    for (let i=0; i<spans.count; i++) {
      // 양 끝은 설원 아래로 완만하게 사라져 경간을 순환시켜도 이음매가 보이지 않는다.
      const d = (i-12)*BAY-shift, end = Math.max(0, Math.abs(d)-36);
      place(node,d);
      node.position.y -= end*end*.006;
      node.rotateX(Math.sign(d)*Math.atan(.012*end));
      node.updateMatrix();
      spans.setMatrixAt(i,node.matrix);
    }
    spans.instanceMatrix.needsUpdate = true;
    const theta = roll/1.055;
    for (let i=0; i<7; i++) {
      const r = i<3 ? 1 : .61, m = i<5 ? axles : small;
      const z = i<3 ? -3.92+i*2.21 : i<5 ? 2.42+(i-3)*1.53 : (i===5 ? -2 : 2);
      node.position.set(0,1.055*r,z);
      node.scale.set(1,r,r);
      node.rotation.set(theta/r,0,0);
      node.updateMatrix();
      m.setMatrixAt(i%5,node.matrix);
    }
    node.scale.setScalar(1);
    axles.instanceMatrix.needsUpdate = small.instanceMatrix.needsUpdate = true;
    rods.position.set(0,1.055+.49*Math.cos(theta),.49*Math.sin(theta));
    const dy = 1.36-rods.position.y, dz = Math.sqrt(2.16**2-dy*dy);
    link.rotation.x = -Math.atan2(dy,dz);
    link.position.set(0,rods.position.y+dy*.5,rods.position.z+.5+dz*.5);
    body.position.y = .024*Math.sin(theta*2);
    cargo.rotation.z = .011*Math.sin(phase*2);
    driver.position.set(-2.47,4.43+.06*Math.sin(phase*2),-3.68);
    helper.position.set(-1.15,4+.095*Math.sin(phase*2+.8),.74);
    const waveBack = reduced ? 0 : smoothstep(.49,.93,u);
    driver.rotation.y = -1.14+.14*Math.cos(phase)-.93*waveBack;
    helper.rotation.y = -1.1+.18*Math.sin(phase)-1.14*waveBack;
    arm.rotation.z = -.84+.59*Math.sin(phase*1.76);
    arm2.rotation.z = -.81+.61*Math.sin(phase*1.54+1);
    plume(t,level,reduced);
    return frame(u,x,reduced,eye,look);
  }
  return {root,update};
}

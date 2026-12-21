import * as THREE from 'three';
import { mulberry32, smoothstep } from '../noise.js';

const TAU = Math.PI * 2, { sin, cos, abs, min, max } = Math;
const SIDES = [-1, 1];
const SNOW = 0xf3fcff, ICE = 0x75dfff, BLUE = 0x438de9, INDIGO = 0x4242ab, INK = 0x161436;
const GOLD = 0xffac29, RED = 0xff1749, MINT = 0x00c6a5, VIOLET = 0xad4aff;
const SUN = new THREE.Color(4.6, 1.95, .24), FROST = new THREE.Color(.32, 2.3, 3.7);
const PALETTE = [RED, SUN, MINT, FROST, VIOLET, 0xff4787];

// 같은 원형을 재사용하고, 면마다 하늘빛과 아래쪽 푸른 반사를 구워 한 버퍼에 담는다.
function workshop() {
  const box = new THREE.BoxGeometry(), gem = new THREE.OctahedronGeometry(), bead = new THREE.IcosahedronGeometry();
  const ball = new THREE.SphereGeometry(1, 10, 7);
  function prism(r,b) {
    const g = new THREE.CylinderGeometry(r,b,1,8,1,false,Math.PI/8).toNonIndexed();
    g.computeVertexNormals();
    return g;
  }
  const tube = prism(1, 1), point = prism(0, 1), skirt = prism(.54, 1), bell = prism(1, .32);
  const node = new THREE.Object3D(), n = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color();
  const normal = new THREE.Matrix3();
  const xyz = [], rgb = [], indices = [];
  function put(g, color, x, y, z, w, h = w, d = w, roll = 0, yaw = 0, pitch = 0) {
    node.position.set(x,y,z);
    node.scale.set(w,h,d);
    node.rotation.set(pitch,yaw,roll,'YXZ');
    node.updateMatrix(); normal.getNormalMatrix(node.matrix);
    const base = xyz.length / 3, a = g.attributes;
    tint.set(color);
    for (let i = 0; i < a.position.count; i++) {
      p.fromBufferAttribute(a.position,i).applyMatrix4(node.matrix);
      n.fromBufferAttribute(a.normal,i).applyMatrix3(normal).normalize();
      const light = .74 + .36*n.y + .28*n.x + .18*abs(n.z) + .14*(p.y-y)/h;
      xyz.push(p.x,p.y,p.z);
      rgb.push(tint.r*light, tint.g*(.16+.88*light), tint.b*(.37+.78*light));
    }
    if (g.index) for (const i of g.index.array) indices.push(base+i);
    else for (let i = 0; i < a.position.count; i++) indices.push(base+i);
  }
  function line(color,x,y,z,X,Y,Z,w,d=w) {
    const dx = X-x, dy = Y-y, dz = Z-z, span = Math.hypot(dx,dz);
    put(box,color,(X+x)/2,(Y+y)/2,(Z+z)/2,w,Math.hypot(span,dy)+w*.16,d,-Math.atan2(span,dy),Math.atan2(-dz,dx));
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(indices);
    xyz.length = rgb.length = indices.length = 0;
    return g;
  }
  return { put, line, finish, box, gem, bead, ball, tube, point, skirt, bell };
}

// 빛무리와 십자 광선. 블룸을 끈 단계에서도 전구의 심지가 보인다.
function sparkles(parent, pins) {
  const clock = { value: 0 };
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { clock },
    vertexShader: /* glsl */ `
      uniform float clock;
      varying vec2 q;
      varying vec3 light;
      void main(){
        vec4 p = modelViewMatrix * instanceMatrix[3];
        float wave = sin(clock + dot(instanceMatrix[3].xyz, vec3(3.2,1.8,2.1)));
        light = instanceColor * (.68 + .31*wave) * smoothstep(1.,4.,-p.z);
        q = position.xy;
        p.xy += q * instanceMatrix[0].x * (1.+.13*wave);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q;
      varying vec3 light;
      void main(){
        float r = dot(q,q), a = max(0.,1.-r);
        float ray = max(0.,1.-32.*min(abs(q.x),abs(q.y)));
        gl_FragColor = vec4(light * (1.-smoothstep(.008,.045,r) + a*a*(.13+.27*ray)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), pins.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  pins.forEach(([x,y,z,r,color],i) => {
    mesh.setMatrixAt(i,m.makeScale(r,r,r).setPosition(x,y,z));
    mesh.setColorAt(i,c.set(color));
  });
  parent.add(mesh);
  return clock;
}

// 끝이 두 갈래로 갈라지는 비단 깃발. 깃대 쪽 세 정점은 고정한다.
function pennants(parent, flags) {
  const xyz = [], rgb = [], idx = [], c = new THREE.Color();
  for (const [x,y,z,s,color] of flags) {
    for (let i = 0; i <= 10; i++) {
      const t = i/10, k = xyz.length/3;
      for (let j = 0; j < 3; j++) {
        const notch = j === 1 ? max(0,t-.7)*.72 : 0;
        xyz.push(x + s*(t-notch),y-j*s*.21,z);
        c.set(j === 0 ? GOLD : color);
        rgb.push(c.r,c.g,c.b);
        if (i && j) idx.push(k+j-4,k+j-3,k+j,k+j-4,k+j,k+j-1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const pos = new THREE.Float32BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',pos); g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3)); g.setIndex(idx);
  parent.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  return (time) => {
    for (let i = 0; i < pos.count; i += 3) {
      const t = i%33/30, a = time - 7*t + xyz[i*3+2];
      const dy = t*(.2*sin(a)+.18), dz = t*.55*cos(a);
      for (let j = i; j < i+3; j++) {
        pos.setY(j,xyz[j*3+1]+dy); pos.setZ(j,xyz[j*3+2]+dz);
      }
    }
    pos.needsUpdate = true;
  };
}

function palace(parent, w, material, rnd) {
  const { put, line, finish, box, gem, bead, tube, point, skirt, bell } = w;
  const pins = [], flags = [], doors = [];
  function pin(x,y,z,r,color=SUN) { pins.push([x,y,z,r,color]); }
  function flake(x,y,z,r) {
    for (let i=0; i<6; i++) {
      const a = TAU*i/6, dx = sin(a)*r, dy = cos(a)*r;
      line(FROST,x,y,z,x+dx,y+dy,z,r*.075);
      for (const s of SIDES) {
        const X=x+dx*.56, Y=y+dy*.56;
        line(SNOW,X,Y,z,X+r*.36*sin(a+s*.78),Y+r*.36*cos(a+s*.78),z,r*.067);
      }
    }
    put(gem,SUN,x,y,z,r*.27,r*.35,r*.18);
  }
  // 양쪽 문짝은 탑 안으로 수납. 닫혀 있을 때도 아래로 다른 주자와 썰매가 통과한다.
  for (const s of SIDES) {
    put(box,INDIGO,5*s,7.95,0,10,8.8,.52);
    for (let i=0; i<5; i++) {
      const x = (1+2*i)*s;
      put(box,i%2 ? BLUE : 0x3164cc,x,7.95,0,1.85,8.65,.58);
      put(gem,ICE,x,7.8,0,.83,3.9,.46);
      put(gem,FROST,x,3.65,0,.48,.55,.4);
    }
    for (const y of [3.65,4.1,11.55]) put(box,GOLD,5*s,y,0,10,.18,.88);
    put(box,SUN,.13*s,7.92,0,.22,8.72,.88);
    for (const f of SIDES) {
      put(gem,GOLD,2.75*s,7.75,.46*f,2.45,3.48,.31);
      put(gem,INK,2.75*s,7.75,.55*f,2.22,3.15,.3);
      flake(2.75*s,7.75,.87*f,1.76);
    }
    const door = new THREE.Mesh(finish(),material);
    parent.add(door); doors.push(door);
  }
  function tower(x,z,r,h,roof,flag=false) {
    const peak = h + 2.6*r;
    put(tube,BLUE,x,(h-4)/2,z,r,h+4,r);
    for (const y of [h*.4,h-.55]) {
      put(tube,ICE,x,y,z,r*1.13,.72,r*1.13);
      put(tube,GOLD,x,y-.4,z,r*1.14,.14,r*1.14);
    }
    put(skirt,roof,x,h+.62*r,z,r*1.29,1.34*r,r*1.29);
    put(point,roof,x,h+1.84*r,z,r*.8,1.66*r,r*.8);
    put(skirt,SNOW,x,h+.09*r,z,r*1.34,.27*r,r*1.34);
    put(tube,GOLD,x,h+1.15*r,z,r*.78,.14,r*.78);
    for (let i=0; i<8; i++) {
      const a=i*TAU/8, dx=sin(a)*r, dz=cos(a)*r;
      const y = h-.99*r-.55;
      put(box,INDIGO,x+.926*dx,y,z+.926*dz,.4*r,1.32*r,.15,0,a);
      put(gem,i%3 ? SUN : FROST,x+.95*dx,y,z+.95*dz,.16*r,.64*r,.22,0,a);
      put(gem,ICE,x+dx,h-.93,z+dz,.18*r,.5*r,.18*r);
      if (flag) {
        put(gem,ICE,x+.94*dx,h*.2,z+.94*dz,.21*r,h*.21,.21*r);
        pin(x+dx,y,z+dz,.56);
      }
    }
    put(gem,SUN,x,peak,z,.38,.82,.38); pin(x,peak,z,1.2);
    if (flag) {
      put(tube,GOLD,x,peak+1.25,z,.069,2.5,.069);
      flags.push([x,peak+2.49,z,4.3,RED]);
    }
  }
  // 금빛 테두리가 양면으로 이어지는 뾰족 아치와 눈꽃 문장.
  const arch = x => 12.18 - .25*x - 2.9*(x/10)**5;
  for (const s of SIDES) {
    for (let i=0; i<10; i++) {
      const h = arch(i), next = arch(i+1);
      put(box,i%2 ? BLUE : ICE,s*(i+.5),(14+h)*.5,0,1,14-h,2.5);
      line(INDIGO,s*i,h,0,s*(i+1),next,0,1.3,2.9);
      line(GOLD,s*i,h,0,s*(i+1),next,0,.66,3.04);
      line(FROST,s*i,h,0,s*(i+1),next,0,.16,3.14);
      put(gem,ICE,s*(i+.5),next-.42,0,.34,.46+rnd()*.9,.42);
      for (const f of SIDES) pin(s*i,h,1.62*f,.69,FROST);
    }
    put(box,BLUE,21*s,3,0,22,14,2.8);
    put(box,SNOW,21*s,10,0,22,.44,3.2);
    for (let i=0; i<11; i++) put(box,ICE,(11+2*i)*s,10.7,0,1.15,1.2,2.8);
    tower(13.35*s,0,3.42,14,INDIGO,true);
    tower(20*s,2,3.45,18.4,0x673dcd,true);
    tower(28*s,0,3,10,INDIGO);
    tower(10.63*s,-2.1,1.34,9.8,BLUE);
    // 문 앞에서 바깥으로 피어나는 청빙 결정. 깎인 끝에만 빛을 얹는다.
    for (let i=0; i<18; i++) {
      const x=s*(11.6+i*.9), z=-4.5-rnd()*1.9, h=2.2+rnd()*6.5, a=-s*(rnd()-.2)*.64;
      put(gem,i%3 ? ICE : BLUE,x,1,z,1.18,h,1.08,a);
      put(gem,i%3 ? BLUE : INDIGO,x,0,z-.46,.92,.72*h,.94,a);
      pin(x-h*sin(a),1+h*cos(a),z,.68,FROST);
    }
    for (let i=0; i<4; i++) tower((21+i%2*3)*s,12+i*13,3.1,12+6*(i%2),i%2 ? BLUE : INDIGO,true);
    put(box,BLUE,s*23,2,31,3.4,15,58);
    put(box,SNOW,s*23,9.6,31,4,.42,58);
    for (let i=0; i<5; i++) {
      const x=(2+i*2)*s;
      put(point,i%2 ? INDIGO : BLUE,x,15.4,0,1.12,3.8,1.12);
      put(gem,SUN,x,17.26,0,.21,.52,.21);
    }
  }
  put(box,SNOW,0,14,0,21,.5,2.9);
  put(point,INDIGO,0,17.6,0,2.8,7.7,2.8);
  put(gem,SUN,0,21.45,0,.5,1.35,.5); pin(0,21.7,0,2.1);
  for (const f of SIDES) {
    put(tube,GOLD,0,14,1.6*f,2.56,.52,2.56,0,0,Math.PI/2);
    put(tube,INK,0,14,1.91*f,2.26,.2,2.26,0,0,Math.PI/2);
    flake(0,14,2.08*f,2);
    pin(0,14,2.5*f,1.8);
  }

  // 광장의 두 단 관람석과 눈 위에 늘어진 전구 장식.
  for (const s of SIDES) {
    for (let j=0; j<2; j++) {
      const top = 1.18+j*1.58, x = s*(11.34+2.5*j);
      put(box,INDIGO,x,top/2-2,26,2.5,top+4,43);
      put(box,ICE,x,top-.36,26,2.58,.46,43);
      put(box,SNOW,x,top-.09,26,2.65,.19,43);
    }
    for (let i=0; i<17; i++) {
      const z=6+i*2.5;
      put(gem,i%2 ? GOLD : MINT,s*10.02,.55,z,.18,.48,.52);
      if (i%4) continue;
      // 관람석 앞 금관 나팔의 벨에서 색종이가 솟는다.
      const a=.54*s;
      put(tube,GOLD,s*9.92,1.39,z,.14,1.68,.14,a);
      put(bell,GOLD,s*9.35,2.34,z,.53,.84,.53,a);
      put(tube,SUN,s*9.12,2.72,z,.55,.12,.55,a);
      put(tube,INK,s*9.08,2.78,z,.43,.12,.43,a);
      pin(s*8.98,2.91,z,.79);
      put(tube,GOLD,s*14.8,5,z,.08,5,.08);
      flags.push([14.8*s,7.46,z,2.8,i%8 ? RED : VIOLET]);
      if (i===16) continue;
      for (let k=0; k<14; k++) {
        const t=k/14, y=6.4-1.65*sin(t*Math.PI);
        line(GOLD,s*14.8,y,z+t*10,s*14.8,6.4-1.65*sin((k+1)*Math.PI/14),z+(k+1)*10/14,.038);
        pin(s*14.8,y-.1,z+10*t,.74,PALETTE[k%6]);
      }
    }
    // 오각별과 층마다 늘어뜨린 금줄, 보석 오너먼트.
    const x=s*16.15, z=s>0 ? 31 : 19;
    put(tube,0x813337,x,2,z,.91,7,.91);
    for (let i=0; i<6; i++) {
      const r=5.1-.74*i, y=4+2.21*i, h=5.7-.42*i;
      put(point,i%2 ? 0x078669 : 0x055c57,x,y+h/2,z,r,h,r);
      put(point,SNOW,x,y+.43+h*.48,z,r*.82,h*.96,r*.82);
      const steps=40-i*5;
      for (let k=0; k<steps; k++) {
        const a=TAU*k/steps, b=TAU*(k+1)/steps;
        const X=x+.87*r*sin(a), Y=y+1.05+.36*sin(4*a), Z=z+.87*r*cos(a);
        line(GOLD,X,Y,Z,x+.87*r*sin(b),y+1.05+.36*sin(4*b),z+.87*r*cos(b),.078);
        put(bead,k%2 ? RED : SUN,X,Y-.18,Z,.21);
        pin(X,Y-.18,Z,1,PALETTE[(i+k)%6]);
      }
    }
    for (let i=0; i<5; i++) {
      const a=i*TAU/5;
      put(gem,SUN,x+.72*sin(a),18.65+.72*cos(a),z,.55,1.11,.48,-a);
    }
    pin(x,18.65,z,3.5);
  }
  parent.add(new THREE.Mesh(finish(),material));
  const clock=sparkles(parent,pins), wave=pennants(parent,flags);
  return (u,reduced) => {
    const open = reduced ? .72+.28*smoothstep(.05,.68,u) : smoothstep(.065,.355,u);
    doors[0].position.x = -10.2*open; doors[1].position.x = 10.2*open;
    clock.value = u*(reduced ? 2 : 21);
    wave(u*(reduced ? 3 : 39));
  };
}

function moving(parent,geo,material,count) {
  const mesh = new THREE.InstancedMesh(geo,material,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

// 눈사람은 몸통과 양팔 두 묶음. 목도리와 털모자, 장갑에만 각자의 응원색을 입힌다.
function fans(parent,w,material,rnd) {
  const { put, finish, box, bead, ball, tube, point, skirt } = w;
  put(ball,SNOW,0,.65,0,.72,.69,.69);
  put(ball,SNOW,0,1.55,0,.585,.55,.585);
  for (const s of SIDES) {
    put(bead,INK,.196*s,1.62,.537,.069,.087,.056);
    put(bead,0xff7391,.34*s,1.48,.456,.086,.054,.04);
  }
  for (let i=-2; i<=2; i++) put(bead,INK,.092*i,1.36+.023*i*i,.543-.004*i*i,.038);
  put(point,0xff6107,0,1.52,.743,.108,.47,.108,0,0,Math.PI/2);
  for (const y of [.52,.83]) put(bead,INK,0,y,.68,.083);
  put(bead,SNOW,.13,2.47,0,.165);
  const snow = finish();
  put(tube,SNOW,0,1.16,0,.56,.2,.56);
  put(box,SNOW,-.29,.94,.57,.2,.62,.12,-.19);
  put(skirt,SNOW,0,2.21,0,.51,.45,.51,-.17);
  put(tube,SNOW,0,1.97,0,.59,.18,.59);
  const clothes=finish();
  put(box,0x582b22,0,.4,0,.083,.86,.083);
  put(bead,SNOW,0,.87,0,.19,.23,.17);
  put(bead,SNOW,.14,.82,0,.104);
  const mitten=finish();
  const count=68, body=moving(parent,snow,material,count), hats=moving(parent,clothes,material,count);
  const arms=moving(parent,mitten,material,count*2);
  const node=new THREE.Object3D(), arm=new THREE.Object3D(), matrix=new THREE.Matrix4();
  const seats=[], tint=new THREE.Color(), knits=[RED,MINT,VIOLET,0xff8b13,0x2761ff,0xff3387];
  for (let i=0; i<count; i++) {
    const s=i%2 ? 1 : -1, row=i>=34 ? 1 : 0, z=6+Math.floor(i%34/2)*2.5+row*.65;
    tint.set(knits[Math.floor(rnd()*knits.length)]);
    hats.setColorAt(i,tint); arms.setColorAt(2*i,tint); arms.setColorAt(2*i+1,tint);
    seats.push({x:s*(11.2+row*2.5), y:1.18+row*1.58, z, size:.86+rnd()*.24,
      yaw:-s*Math.PI/2, phase:rnd()*1.7-z*.46, power:.48+rnd()*.5});
  }
  return (time,travel,level,reduced) => {
    const n=level>=4 ? count/2 : count;
    body.count=hats.count=n; arms.count=2*n;
    for (let i=0; i<n; i++) {
      const p=seats[i], a=time+p.phase;
      const jump=max(0,sin(a)), sway=sin(a*.5), force=reduced ? .07 : p.power;
      node.position.set(p.x,p.y+force*jump*jump,p.z);
      node.rotation.set(0,p.yaw-.84*Math.atan((p.z+travel)/p.x),sway*force*.15,'YXZ');
      node.scale.setScalar(p.size); node.updateMatrix();
      body.setMatrixAt(i,node.matrix); hats.setMatrixAt(i,node.matrix);
      for (let j=0; j<2; j++) {
        const s=2*j-1;
        arm.position.set(.55*s,.88,0);
        arm.rotation.z=-s*(.72+force*.52*sin(a*1.5+j)); arm.updateMatrix();
        arms.setMatrixAt(i*2+j,matrix.multiplyMatrices(node.matrix,arm.matrix));
      }
    }
    body.instanceMatrix.needsUpdate=hats.instanceMatrix.needsUpdate=arms.instanceMatrix.needsUpdate=true;
  };
}

// 나팔을 좌우 한 쌍씩 울리며 발사한다. 카메라 가까이 오는 조각은 먼저 줄인다.
function shower(parent,rnd) {
  const n=420, bits=moving(parent,new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),n);
  const node=new THREE.Object3D(), c=new THREE.Color(), seeds=[];
  for (let i=0; i<n; i++) {
    const z=6+10*((i>>1)%5);
    seeds.push({s:i%2 ? 1 : -1,z,start:.29+z/78+rnd()*.063,speed:8+rnd()*11,
      height:3+rnd()*6, spin:15+rnd()*18, drift:rnd()*12-6});
    bits.setColorAt(i,c.set(PALETTE[i%6]));
  }
  const budget=[420,370,310,235,154,108];
  return (u,travel,level,reduced,eye) => {
    bits.count=0;
    const limit=reduced ? 72 : budget[level];
    for (let i=0; i<limit; i++) {
      const p=seeds[i], t=reduced ? .45+.16*u+.14*sin(i) : (u-p.start)*2.7;
      if (t<=0 || t>=1) continue;
      const a=p.spin*t, x=p.s*(9-p.speed*t)+.52*sin(a), y=2.86+4*p.height*t*(1-t)-2.5*t*t;
      const z=travel+p.z+p.drift*t;
      const d=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2;
      if (d<4 || d>1450) continue;
      const size=.13*min(1,t*28,(1-t)*6,smoothstep(4,16,d));
      node.position.set(x,y,z); node.rotation.set(a,a*.48,a*.74); node.scale.set(size,size*2.4,1);
      node.updateMatrix(); bits.setMatrixAt(bits.count++,node.matrix);
    }
    bits.visible=bits.count>0;
    if (bits.visible) bits.instanceMatrix.needsUpdate=true;
  };
}

export function createScene({scene}) {
  const root=new THREE.Group(), city=new THREE.Group();
  root.name='kingdom'; root.visible=false;
  root.add(city); scene.add(root);
  const w=workshop(), rnd=mulberry32(241225), material=new THREE.MeshBasicMaterial({vertexColors:true});
  const gate=palace(city,w,material,rnd), cheer=fans(city,w,material,rnd), toss=shower(root,rnd);
  function update(u,x,level,reduced,eye,look) {
    const travel=reduced ? -30-2*u : 34-73*u;
    city.position.z=travel;
    gate(u,reduced);
    cheer(u*(reduced ? 5 : 62),travel,level,reduced);
    // 성문을 빠져나간 뒤에만 회전한다. 바깥 차선에서는 관람석 안쪽으로 반경을 줄인다.
    const orbit=reduced ? 1 : smoothstep(.54,.87,u), angle=Math.PI*orbit;
    const close=reduced ? 0 : smoothstep(.855,1,u), side=sin(angle);
    const chase=reduced ? 0 : smoothstep(.06,.43,u)*(1-orbit);
    const distance=8.4-2.4*chase-4.25*close;
    const aim=2.98+.98*(1-orbit)-1.24*chase-.82*side-1.37*close;
    eye.set(x+side*min(5.9,9.15-x),3.18+.72*side-.1*close,-cos(angle)*distance);
    look.set(x*(1-.092*(1-side)*(1-close)),aim,0);
    toss(u,travel,level,reduced,eye);
    return 66+3*chase-17*close;
  }
  return {root,update};
}

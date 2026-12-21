import * as THREE from 'three';
import { clamp, lerp, mulberry32, smoothstep as ease } from '../noise.js';
import { MAX_PLAYERS } from '../net/proto.js';

const TAU = Math.PI * 2, { sin, cos } = Math;
const gold = new THREE.Color(3.9, 1.55, .12), pearl = new THREE.Color(5, 3.7, 1.6);
const jewels = [0xff2551, 0x36e4ff, 0xffb516, 0x42ff99, 0xb06bff, 0xff56ce].map(c => new THREE.Color(c).multiplyScalar(2.2));
const budget = [1, .9, .76, .6, .43, .3];

// 색을 꼭짓점에 구워 넣어 빛의 방향이 바뀌어도 금박의 접힌 면이 드러난다.
function enamel() {
  const xyz = [], rgb = [], indices = [];
  return {
    point(x,y,z,r,g,b) {
      xyz.push(x,y,z); rgb.push(r,g,b);
      return xyz.length/3-1;
    },
    quad(a,b,c,d) { indices.push(a,b,c); if (d!==undefined) indices.push(a,c,d); },
    mesh() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz,3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3));
      g.setIndex(indices);
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide, fog:false}));
    },
  };
}

// 긴 날개깃과 짧은 덮깃. 가운데 솟은 깃대 양편의 폭과 뒤로 휘는 정도가 다르다.
function wing() {
  const { point, quad, mesh } = enamel();
  const folds = [-1,-.82,-.04,.05,.72,1], glints = [.48,1.25,3.4,3.9,1.95,.68];
  for (let layer=0; layer<3; layer++) {
    const n = 11-layer*2, scale = 1-layer*.3;
    for (let j=0; j<n; j++) {
      const f = j/(n-1), base = (1-f)*scale;
      const x0 = base*.94, y0 = base*.72, x1 = (2.73-.53*f-1.39*f*f)*scale;
      const y1 = (1.74-2.83*f+.45*f*f)*scale;
      const a = Math.atan2(y1-y0,x1-x0), bend = scale*(.24*f-.18);
      for (let k=0; k<=9; k++) {
        const t = k/9, arc = 4*t*(1-t), lift = sin(t*Math.PI);
        const x = lerp(x0,x1,t)-sin(a)*arc*bend, y = lerp(y0,y1,t)+cos(a)*arc*bend;
        const z = layer*.096-.23*x+.082*lift-f*.09;
        const w = (.22-.035*layer)*(.2*(1-t)+lift**.7);
        const sun = .8+.2*cos(j*2.3)+.4*t;
        for (let col=0; col<6; col++) {
          const v = folds[col], d = w*v;
          const light = glints[col]*sun;
          const i = point(x-sin(a)*d, y+cos(a)*d, z+w*.47*(1-Math.abs(v)),
            light*1.36, light*(.31+.28*t+.12*v), light*(.012+.17*t*t));
          if (k && col) quad(i-7,i-6,i,i-1);
        }
      }
    }
  }
  return mesh();
}

// 일곱 겹의 주름진 전나무, 처마를 따라 늘어진 진주와 보석, 입체 오각별.
function fir() {
  const { point, quad, mesh } = enamel(), lights = [];
  for (let j=0; j<7; j++) {
    const y = 2.45+j*1.72, radius = 5.95-.73*j, lobes = 14-j;
    const count = lobes*8, base = point(0,y+.6,0,.31,.064,.007);
    const widths = [.96,1,.92,.54,0], glints = [1.35,3.55,1.17,.56,.18];
    for (let i=0; i<=count; i++) {
      const a = TAU*i/count+j*.34, fold = .5+.5*cos(a*lobes-j*.34*lobes);
      const scallop = Math.abs(sin((a-j*.34)*lobes*.25));
      const r = radius*(.92+.08*fold), tip = y+.46*scallop+.22*(1-fold);
      const shine = .66+.35*fold+.18*cos(3*a+j)+.16*cos(a*7);
      for (let k=0; k<5; k++) {
        const h = [tip,tip+.105,tip+.4,y+1.22,y+3.35-j*.1][k];
        const d = r*widths[k];
        const s = glints[k]*shine;
        const b = point(sin(a)*d,h,cos(a)*d,s*1.4,s*(k===1?.66:.34),s*(k===1?.18:.014));
        if (i && k) quad(b-6,b-5,b,b-1);
        if (i && !k) quad(base,b-5,b);
      }
      if (i<count) {
        const gem = i%8===0, d = radius*1.012;
        lights.push({x:sin(a)*d,y:y+.54*scallop-.07,z:cos(a)*d,
          r:gem ? .195-.012*j : .061, color:gem ? jewels[(j+i/8)%6] : pearl});
      }
    }
  }
  for (let i=0; i<16; i++) {
    const a = i*TAU/16, b = (i+1)*TAU/16, s = i%2 ? .5 : 1.5;
    quad(point(.59*sin(a),-.85,.59*cos(a),s,.29*s,.02), point(.59*sin(b),-.85,.59*cos(b),s,.29*s,.02),
      point(.36*sin(b),3.8,.36*cos(b),1,.52,.035),point(.36*sin(a),3.8,.36*cos(a),1,.52,.035));
  }
  const front = point(0,15.95,.61,5,3.8,1.3), back = point(0,15.95,-.61,2,.84,.07);
  for (let j=0; j<=10; j++) {
    const a = TAU*j/10, r = j%2 ? .68 : 1.61;
    const i = point(sin(a)*r,15.95+cos(a)*r,0, j%2 ? .9 : 4, j%2 ? .26 : 2.2, .085);
    if (j) quad(i-1,front,i,back);
  }
  const tree = mesh(), baubles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({fog:false}),lights.length);
  const m = new THREE.Matrix4();
  lights.forEach(({x,y,z,r,color},i) => {
    baubles.setMatrixAt(i,m.makeScale(r,r,r).setPosition(x,y,z));
    baubles.setColorAt(i,color);
  });
  tree.add(baubles);
  return tree;
}

// 작은 별빛은 블룸을 끄는 저사양 모드에서도 보이도록 부드러운 광륜을 직접 그린다.
function haloMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 q; varying vec3 tint;
      void main(){
        q=position.xy; tint=instanceColor;
        vec4 p=modelViewMatrix*instanceMatrix[3];
        p.xy+=q*instanceMatrix[0].x;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 q; varying vec3 tint;
      void main(){
        float r=dot(q,q), fade=max(0.,1.-r);
        float star=max(0.,1.-min(abs(q.x),abs(q.y))*28.);
        gl_FragColor=vec4(tint,fade*fade*(.086+star*star*.31+.6/(1.+95.*r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createCelebration({scene,camera,track,sim}) {
  const root = new THREE.Group();
  root.name = 'celebration'; root.visible = false; scene.add(root);
  const right = wing(), left = right.clone(), tree = fir();
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1,2),new THREE.MeshBasicMaterial({color:pearl,fog:false}));
  root.add(left,right,tree,orb);
  const batches = [], node = new THREE.Object3D(), color = new THREE.Color();
  const basic = new THREE.MeshBasicMaterial({fog:false});
  function batch(geometry,capacity,material=basic) {
    const b = new THREE.InstancedMesh(geometry,material,capacity);
    b.frustumCulled = false;
    b.setColorAt(0,gold);
    b.instanceColor.setUsage(THREE.DynamicDrawUsage);
    b.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batches.push(b); root.add(b); return b;
  }
  const sparks = batch(new THREE.OctahedronGeometry(1),1024);
  const halos = batch(new THREE.PlaneGeometry(2,2),192,haloMaterial());
  const rings = batch(new THREE.TorusGeometry(1,.009,5,80),10);
  const beams = batch(new THREE.CylinderGeometry(1,1,1,5,1,true),MAX_PLAYERS*12);
  const up = new THREE.Vector3(0,1,0), dir = up.clone(), prev = up.clone(), next = up.clone();
  const locals = Array.from({length:MAX_PLAYERS},()=>new THREE.Vector3());
  const rng = mulberry32(1427);
  const seeds = Array.from({length:192},()=>({a:rng()*TAU,b:rng(),c:rng(),d:rng()}));
  function stamp(b,c) {
    node.updateMatrix(); b.setMatrixAt(b.count,node.matrix); b.setColorAt(b.count++,c);
  }
  function glow(x,y,z,r,c,power) {
    node.position.set(x,y,z); node.rotation.set(0,0,0); node.scale.setScalar(r);
    stamp(halos,color.copy(c).multiplyScalar(power));
  }
  function ring(x,y,z,r,tilt,yaw,c) {
    node.position.set(x,y,z); node.rotation.set(tilt,yaw,0,'YXZ'); node.scale.setScalar(r);
    stamp(rings,c);
  }
  function waves(u,x,y,z,size,reduced) {
    for (let j=0; j<3; j++) {
      const t = reduced ? .22+.16*j : (u*1.65+j/3)%1;
      const r = size*(.085+.915*t*(2-t));
      if (t<0 || t>.96) continue;
      ring(x,y+.095+.16*t,z,r,Math.PI/2,0,color.copy(gold).multiplyScalar(1-.8*t));
      if (j===0) ring(x,y+.14+.16*t,z,r*.93,Math.PI/2,0,pearl);
    }
  }
  function hero(u,x,count,reduced,eye,look) {
    const open = reduced ? 1 : ease(.015,.28,u), beat = reduced ? 0 : sin(13*u-2.1);
    const size = .27+.73*open;
    for (let side=-1; side<=1; side+=2) {
      const w = side<0 ? left : right;
      w.position.set(x+side*.085,1.46,-.115);
      w.scale.set(side*size,size,size);
      w.rotation.set(0,side*(1.08-.99*open+.105*beat),side*(.34*(1-open)+.069*beat),'YXZ');
      glow(x+side*.82*size,1.76,-.49,1.42*size,gold,.66);
    }
    waves(u,x,0,0,3.16,reduced);
    const time = reduced ? .3 : u;
    for (let j=0; j<count*168; j++) {
      const {a,b,c,d} = seeds[j], t = (b+time*(1.24+d))%1;
      const radius = (.42+t*(1.6+1.13*c))*size, theta = a+time*3.8;
      const dx = cos(theta)*radius, z = sin(theta)*radius*.52-.45;
      const h = .12+t*(1.4+d*2.15);
      if (z>-.17 && Math.abs(dx)<.62 && h>1.04) continue;
      const r = (.014+.034*c)*sin(Math.PI*t), hue = j%5 ? jewels[j%6] : pearl;
      node.position.set(x+dx,h,z); node.rotation.set(.28*cos(a),theta,-.7*cos(theta));
      node.scale.set(r,r*(1.5+3*d),r); stamp(sparks,hue);
      if (j%5===0) glow(x+dx,h,z,r*7,hue,1);
    }
    const pan = reduced ? 0 : (1-ease(0,.86,u)*1.45)*clamp(-x*.57,-1,1);
    // 1.4보다 좁은 화면은 상위 연출기가 이미 화각을 넓혀 준다. 남은 가로 여백만 보정.
    const aspect = Math.max(.3,camera.aspect);
    const distance = 3.21+1.49*open+Math.max(0,1.58-aspect)*2.45+Math.max(0,1/aspect-1.25)*2.9;
    eye.set(x+1.08*pan,2.94+.21*pan,distance);
    look.set(x,1.45+.14*open,0);
    return 43+open*3;
  }

  // 위로 솟았다 한 점으로 모인다. 선두의 빛이 도착하면 꼬리도 같은 궤도를 따라 회수한다.
  function gather(u,n,x,y,z,s,detail,reduced) {
    const steps = detail>.6 ? 12 : 7;
    for (let i=0; i<n; i++) {
      const p = locals[i], seed = seeds[i], team = sim.players[i].color ?? gold;
      const head = reduced ? 1 : ease(-.046,.21,u-seed.b*.04);
      const tail = ease(.26,.395,u-seed.b*.035);
      if (tail>=head) continue;
      const dx = (p.x-x)*.68+s*cos(seed.a)*3.7, dz = (p.z-z)*.64+s*sin(seed.a)*2.3;
      const r = (.042+.025*seed.d)*s*(1-tail);
      for (let j=0; j<=steps; j++) {
        const t = lerp(tail,head,j/steps), arc = t*(1-t);
        next.set(lerp(p.x,x,t)+arc*dx,lerp(p.y+2.12,y,t)+arc*6*s,lerp(p.z,z,t)+arc*dz);
        if (j) {
          dir.subVectors(next,prev);
          node.scale.set(r,dir.length()+r*.44,r);
          node.quaternion.setFromUnitVectors(up,dir.normalize());
          node.position.lerpVectors(prev,next,.5);
          stamp(beams,color.copy(team).multiplyScalar(1.8));
        }
        prev.copy(next);
      }
      glow(next.x,next.y,next.z,.76*s,team,1.6);
      if (tail===0) glow(p.x,p.y+2.12,p.z,.52*s,team,1.2);
    }
  }

  // 솟구치는 꽃불과 중력에 휘는 잔광. 일정한 구면 분포라 예산을 줄여도 꽃이 반쪽이 되지 않는다.
  function firework(t,x,y,z,r,hue,detail,reduced) {
    if (t<=0 || t>=1) return;
    const n = Math.ceil(58*detail), travel = 1-(1-t)**3, fade = 1-ease(.45,1,t);
    glow(x,y,z,r*1.16,hue,reduced ? .12 : .82*(1-t)**3);
    for (let i=0; i<n; i++) {
      const seed = seeds[i], a = i*2.39996, h = 2*(i+.5)/n-1;
      const d = r*(.71+.32*seed.b), span = d*Math.sqrt(1-h*h);
      const dx = cos(a)*span, dy = h*d, dz = sin(a)*span;
      const count = detail>.5 ? 4 : 2;
      for (let k=0; k<count; k++) {
        const q = travel*(1-k*.064), size = r*(.009+seed.c*.013)*fade*(1-k*.21);
        node.position.set(x+dx*q,y+dy*q-r*.45*t*t*(1-.22*k),z+dz*q);
        node.rotation.set(0,-a,Math.atan2(dy-r*.64*t*t,span));
        node.scale.set(size*(k ? 1.52 : 2.25),size,size);
        stamp(sparks,i%5===0 ? pearl : hue);
        if (!k && i%4===0) glow(node.position.x,node.position.y,node.position.z,size*9,hue,1.1);
      }
    }
  }

  function miracle(u,x,detail,reduced,eye,look) {
    // 1등이나 선택 선수 한 명을 기준으로 줌을 잡지 않는다. 실제 대열의 중심과 평균 폭을 따라간다.
    const n = Math.min(MAX_PLAYERS,sim.players.length);
    let cx=0, cy=0, cz=0, spread=0;
    for (let i=0; i<n; i++) {
      const p = root.worldToLocal(locals[i].copy(sim.players[i]));
      cx+=p.x; cy+=p.y; cz+=p.z;
    }
    if (n) { cx/=n; cy/=n; cz/=n; } else cx=x;
    for (let i=0; i<n; i++) spread+=Math.abs(locals[i].z-cz);
    const s = clamp(.86+spread/Math.max(1,n)*.057,1,2.6), z = cz-8.7*s;
    const rise = ease(.29,.59,u), bloom = ease(.29,.55,u), charge = ease(.03,.29,u);
    const time = reduced ? 0 : u, y = cy+(9.6+6.35*rise)*s;
    const radius = (.43+1.13*charge)*(1-ease(.31,.5,u))*s;
    if (radius>.005) {
      orb.visible=true; orb.position.set(cx,y,z); orb.scale.setScalar(radius);
      glow(cx,y,z+radius,3.7*radius,gold,reduced ? .5 : .89);
      for (let j=0; j<3; j++) ring(cx,y,z,radius*(1.25+.25*j),.46+j*1.02,time*6+j*2,gold);
    }
    if (u<.43) gather(u,n,cx,y,z,s,detail,reduced);
    if (bloom>0) {
      tree.visible=true;
      tree.position.set(cx,y-15.95*s*rise,z);
      tree.scale.set(s*bloom,s*rise,s*bloom);
      tree.rotation.y = reduced ? 0 : -.31+.54*u;
      glow(cx,y,z+s,4*s,gold,reduced ? .54 : .8+.26*sin(time*26));
      waves(u-.29,cx,cy,cz-3*s,s*13,reduced);
      // 구체가 갈라지는 순간의 하늘 파문과 트리를 감싸는 두 줄의 나선 별가루.
      if (!reduced && u<.56) {
        const pulse = ease(.29,.56,u);
        ring(cx,cy+9.6*s,z,(.1+11*pulse)*s,.41,.15,color.copy(gold).multiplyScalar(1-pulse*.87));
      }
      for (let i=0; i<144*detail; i++) {
        const f = (seeds[i].b+time*.48)%1, a = 16*f+time*4+(i%2)*Math.PI;
        const d = (7.8-6.52*f+seeds[i].c)*s*bloom;
        const r = (.036+.065*seeds[i].d)*s*bloom*sin(f*Math.PI);
        node.position.set(cx+sin(a)*d,tree.position.y+(1.2+14.7*f)*s*rise,z+cos(a)*d);
        node.rotation.set(0,a,.5); node.scale.set(r,r*1.84,r); stamp(sparks,i%3 ? gold : pearl);
        if (i%6===0) glow(node.position.x,node.position.y,node.position.z,r*8,gold,1);
      }
    }
    if (!reduced) firework((u-.285)/.31,cx,cy+9.6*s,z,8.3*s,gold,detail,false);
    for (let j=0; j<4; j++) {
      const start = .43+j*.126, side = j%2 ? 1 : -1;
      const t = reduced ? .42*ease(.41,.68,u) : (u-start)/.34;
      const width = Math.min(1, camera.aspect*.8)*(j<2 ? 10.2 : 15.6);
      firework(t,cx+side*width*s,cy+(j<2 ? 12.1 : 8.3)*s,z-1.3*s,(j<2 ? 4.7 : 3.9)*s,jewels[(j+1)%6],detail,reduced);
    }
    const dolly = reduced ? 1 : ease(.16,.64,u);
    eye.set(cx+(reduced ? 0 : 2.8*cos(u*3.4))*s,cy+(8.4-.9*dolly)*s,cz+(19.4+3.6*dolly)*s);
    look.set(cx,cy+(4.1+.95*dolly)*s,cz-3*s);
    return 54;
  }

  function update(kind,u,x,level,reduced,eye,look) {
    const solo = kind==='hero', detail = budget[level] * (reduced ? .48 : 1);
    left.visible=right.visible=solo; tree.visible=orb.visible=false;
    for (let i=0; i<batches.length; i++) batches[i].count=0;
    const fov = solo ? hero(u,x,detail,reduced,eye,look) : miracle(u,x,detail,reduced,eye,look);
    for (let i=0; i<batches.length; i++) {
      const b=batches[i]; b.visible=b.count>0;
      if (b.visible) b.instanceMatrix.needsUpdate=b.instanceColor.needsUpdate=true;
    }
    return fov;
  }
  return {root,update};
}

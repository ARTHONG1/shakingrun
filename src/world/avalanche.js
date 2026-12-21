import * as THREE from 'three';
import { mulberry32, noise2, fbm, smoothstep, lerp } from '../noise.js';

const { sin, cos, PI, abs, max } = Math;
const cyan = new THREE.Color(.32, 2.4, 4), gold = new THREE.Color(4, 1.8, .35);
const frost = new THREE.Color(1.45, 1.95, 2.3);

// 명암과 발광을 정점에 구워 빙벽, 등, 고드름까지 한 번에 그린다.
function facets() {
  const xyz = [], rgb = [];
  function tri(a,b,c,ca,cb=ca,cc=ca) {
    xyz.push(...a,...b,...c);
    rgb.push(ca.r,ca.g,ca.b, cb.r,cb.g,cb.b, cc.r,cc.g,cc.b);
  }
  function quad(a,b,c,d,tint,other=tint) {
    tri(a,b,d,tint); tri(b,c,d,other);
  }
  function mesh(parent) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    const m = new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
    parent.add(m);
    return m;
  }
  return {tri,quad,mesh};
}

// 능선 양쪽이 같은 단층선을 공유한다. 갈라지면서 안쪽의 푸른 얼음 단면이 드러난다.
function range(parent,rand) {
  const rock = new THREE.Color('#29407d'), snow = new THREE.Color('#e5f8ff');
  const halves = [], seam = [0,-1.6,.3,-2.2,-.8,1.5,-.5,1.8,-.2,.9,-.7,0];
  for (const side of [-1,1]) {
    const f = facets();
    let row;
    for (let j=0; j<seam.length; j++) {
      const t = j/(seam.length-1), next = [];
      for (let k=0; k<=42; k++) {
        const r = k/42, x = seam[j]+side*r*(108-106*t);
        const y = 40*t-4 + (k ? rand()*3-1.5 : 0);
        const z = -47-32*t-(k ? rand()*6 : 0)-r*12;
        const p = [x,y,z];
        next.push(p);
        if (!j) continue;
        if (!k) {
          const a = row[0], b = [x-side*.55,y,z+.1], c = [a[0]-side*.55,a[1],a[2]+.1];
          f.quad(a,p,b,c,cyan);
          f.quad(c,b,[b[0],y,z-12],[c[0],a[1],a[2]-12],rock,cyan);
        } else {
          const shade = () => rock.clone().lerp(snow,smoothstep(.32,.88,t+rand()*.34-.17))
            .multiplyScalar((.42+rand()*.82)*(side<0 ? 1.22 : .87));
          f.quad(row[k-1],row[k],p,next[k-1],shade(),shade());
        }
      }
      row = next;
    }
    // 2열 봉우리의 들쑥날쑥한 설선
    for (let n=0; n<6; n++) {
      const peak = [side*(14+n*20+rand()*8),26+rand()*23,-99-rand()*26];
      let base = [peak[0]-48,-6,-66];
      for (let i=0; i<16; i++) {
        const foot = [base[0]+6,-6,-67+rand()*7];
        const mid = (p,h) => p.map((v,k)=>lerp(v,peak[k],h));
        const a = mid(base,.34+rand()*.25), b = mid(foot,.54+rand()*.2);
        f.tri(a,b,peak,snow.clone().multiplyScalar(.25+rand()*.8),snow,frost);
        f.quad(base,foot,b,a,rock,rock.clone().lerp(snow,rand()*.32));
        base = foot;
      }
    }
    halves.push(f.mesh(parent));
  }
  return (u,reduced) => {
    const split = smoothstep(.025,.19,u)*(reduced ? .85 : 2.7);
    halves[0].position.set(-split,-split*.4,0);
    halves[1].position.set(split,-split*1.7,split);
  };
}

// 동그란 입자 대신, 포말이 겹친 가장자리와 역광을 가진 눈구름 단면을 한 번만 생성한다.
function powderMap() {
  const n = 128, data = new Uint8Array(n*n*4);
  for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
    const x = 2*i/n-1, y = 2*j/n-1;
    const w = fbm(4*x+11,4*y+7,4), r = Math.hypot(x,y)+.29*w+.05*noise2(x*17,y*17);
    const light = smoothstep(-.68,.69,y-.42*x+.75*w+.17*r);
    const rim = smoothstep(.45,.82,r)*max(0,y-x*.35);
    const k = 4*(j*n+i);
    data[k] = Math.min(255,34+182*light+48*rim);
    data[k+1] = Math.min(255,83+147*light+45*rim);
    data[k+2] = Math.min(255,155+99*light+35*rim);
    data[k+3] = 255*(1-smoothstep(.5,.89,r))*(1-smoothstep(.85,1,Math.hypot(x,y)));
  }
  const map = new THREE.DataTexture(data,n,n);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function batch(parent,geo,material,count) {
  const mesh = new THREE.InstancedMesh(geo,material,count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(mesh);
  return mesh;
}

function avalanche(parent,rand) {
  const node = new THREE.Object3D();
  const cloud = batch(parent,new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({
    map:powderMap(),transparent:true,depthWrite:false
  }),112);
  const ice = batch(parent,new THREE.IcosahedronGeometry(1),new THREE.MeshPhongMaterial({
    flatShading:true,shininess:40,specular:0xffffff,emissive:0x153263
  }),92);
  const seeds = Array.from({length:112},(_,i)=>{
    cloud.setColorAt(i,new THREE.Color(1.22,1.37,1.55).multiplyScalar(.72+rand()*.48));
    if (i<92) ice.setColorAt(i,new THREE.Color('#49bdff').lerp(frost,rand()));
    return {a:rand()*PI*2,b:rand(),c:rand(),d:rand()};
  });
  return (u,level,reduced) => {
    const surge = smoothstep(.09,.445,u), escape = smoothstep(.79,1,u);
    const z = reduced ? -54+32*smoothstep(.08,.92,u) : -60+51*surge-13*escape;
    const power = smoothstep(.04,.23,u), time = u*(reduced ? 4 : 19);
    const fall = 16*(1-smoothstep(.06,.28,u));
    const width = 6+25*power;
    cloud.count = reduced || level>=4 ? 56 : level>=2 ? 84 : 112;
    // 솟구치는 뒷벽부터 선두의 작은 소용돌이까지 먼 층부터 합성한다.
    for (let i=0; i<cloud.count; i++) {
      const {a,b,c,d} = seeds[i], layer = (i/14)|0;
      const t = (i%14-6.5+b-.5)/7, phase = a+time*(.7+c*.6);
      const h = layer===0 ? 1 : layer===1 ? .54 : layer===2 ? .24 : .11+d*.34;
      const roll = sin(phase), rise = cos(phase);
      const size = (.05+.95*power)*(layer<3 ? 13+13*h : 3+8*b)*(.85+.38*d+.12*roll);
      node.position.set(t*width+rise*1.6,fall+power*(h*(10+6*c-4*t*t)+roll*(1+2*h)),
        z-12*h+rise*2+c*1.3);
      node.rotation.set(0,0,.48*roll+.25*t);
      node.scale.set(size*1.18,size,1);
      node.updateMatrix(); cloud.setMatrixAt(i,node.matrix);
    }
    cloud.instanceMatrix.needsUpdate = true;
    ice.count = reduced ? 22 : 92-12*level;
    for (let i=0; i<ice.count; i++) {
      const {a,b,c,d} = seeds[i], t = (b+time*.095*(1+d))%1;
      const size = smoothstep(.06,.16,u)*sin(PI*t)*(.09+1.15*c*c);
      node.position.set((d-.5)*width*1.58+2*sin(a+t*4),fall+.15+4*t*(1-t)*(2+15*b),z-5+9*t);
      node.rotation.set(a+t*8,t*10,a+t*5);
      node.scale.set(size,size*(1.25+d),size*.78);
      node.updateMatrix(); ice.setMatrixAt(i,node.matrix);
    }
    ice.instanceMatrix.needsUpdate = true;
  };
}

// 빙하를 깎은 타원형 회랑. 외피와 안벽 사이를 쐐기 모양의 빙정으로 막는다.
const length = 22;
function tunnel(parent,rand) {
  const f = facets(), n = 28;
  const deep = new THREE.Color('#122254'), blue = new THREE.Color('#2975bc');
  const teal = new THREE.Color('#5fdbeb'), lilac = new THREE.Color('#8e94f7');
  function arch(i,z,r=0) {
    const a = PI*Math.min(1,max(0,i/n));
    return [(10.9+r)*cos(a),i<0 || i>n ? -3 : 1.35+(7.3+r)*sin(a),z];
  }
  function band(i,z,r,dz,dr,color) {
    f.quad(arch(i,z,r),arch(i+1,z,r),arch(i+1,z+dz,r+dr),arch(i,z+dz,r+dr),color);
  }
  let row, roof;
  for (let j=0; j<=12; j++) {
    const z = j*length/12, end = j===0 || j===12;
    const inner = [], outer = [];
    for (let i=-1; i<=n+1; i++) {
      const p = arch(i,end ? z : z+.9*rand(),rand()*.8);
      const q = arch(i,z,3.1+rand()*2.1);
      inner.push(p); outer.push(q);
      if (i===-1) continue;
      if (end) {
        f.quad(inner[i],p,q,outer[i],rand()<.5 ? teal : blue,rand()<.7 ? frost : lilac);
        band(i,z+(j ? .1 : -.1),-.14,0,.44,frost);
      }
      if (!j) continue;
      const tint = deep.clone().lerp(blue,rand()*.94);
      f.quad(row[i],row[i+1],p,inner[i],tint,tint.clone().lerp(j%2 ? lilac : teal,rand()*.6));
      f.quad(roof[i],roof[i+1],q,outer[i],frost,teal);
    }
    row = inner; roof = outer;
  }
  for (let j=0; j<=6; j++) {
    const z = j*length/6, lamp = j%3 ? cyan : gold;
    for (let i=-1; i<=n; i++) {
      band(i,z-.27,.86,.12,-.96,teal);
      band(i,z-.15,-.1,.08,-.26,lamp);
      band(i,z-.07,-.36,.14,0,frost);
      band(i,z+.07,-.36,.08,.26,lamp);
      band(i,z+.15,-.1,.12,.96,blue);
      if (i<0 || i>=n) continue;
      // 빛나는 아치에서 내려오는 고드름. 입구와 출구에서 더 길게 자란다.
      const a = arch(i+.1,z,-.35), b = arch(i+.89,z,-.35);
      const c = arch(i+.5,z+.34,-.16);
      const p = arch(i+.5,z,-.5-rand()*(j%3 ? .85 : 1.48)*sin((i+.5)*PI/n));
      f.tri(a,b,p,blue,teal,frost); f.tri(b,c,p,deep,blue,cyan); f.tri(c,a,p,teal,frost,cyan);
    }
  }
  // 양쪽 입구에 여섯 갈래 눈결정 문장과 비스듬히 솟은 빙주를 새긴다.
  for (const face of [-1,1]) {
    const z = face<0 ? -.4 : length+.4;
    for (let k=0; k<6; k++) {
      const a = k*PI/3;
      const ray = (r,w) => [r*sin(a)+w*cos(a),10.1+r*cos(a)-w*sin(a),z];
      f.quad(ray(0,0),ray(.62,.21),ray(1.42,0),ray(.62,-.21),gold,frost);
      for (const s of [-1,1]) f.tri(ray(.56,0),ray(.85,0),ray(1,s*.47),gold);
    }
    for (const s of [-1,1]) for (let k=0; k<17; k++) {
      const x = s*(12+rand()*10), d = z+face*(rand()*3-1.8);
      const h = (22-abs(x))*(.37+rand()*.69)+1;
      const p = [x+s*h*.3,h,d], b = [x,-3,d+face*1.6];
      f.tri([x-1.95,-3,d],b,p,deep,blue,teal);
      f.tri(b,[x+1.95,-3,d],p,blue,lilac,frost);
    }
  }
  // 벽 하단에 길게 이어지는 빛의 띠와 쌍방향으로 보이는 마름모 등불
  for (const s of [-1,1]) {
    for (const y of [.48,.7,2.4]) {
      const x = s*10.42;
      f.quad([x,y,0],[x,y+.08,0],[x,y+.08,length],[x,y,length],y<.6 ? gold : cyan);
    }
    for (let j=0; j<12; j++) {
      const z = (j+.5)*length/12;
      for (const dir of [-1,1]) {
        const a = [s*10.24,2.72,z], b = [s*10.24,.35,z], p = [s*9.79,1.56,z];
        const q = [s*10.24,1.56,z+.41*dir];
        f.tri(a,q,p,cyan,gold,frost); f.tri(b,q,p,blue,gold,gold);
      }
    }
  }
  return f.mesh(parent);
}

function spray(parent,rand) {
  const snow = batch(parent,new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial(),420);
  const seeds = Array.from({length:420},(_,i)=>{
    snow.setColorAt(i,i%11 ? frost : cyan);
    return {x:rand()*32-16,y:rand()*11,z:rand(),r:rand(),a:rand()*PI*2};
  });
  const matrix = new THREE.Matrix4();
  return (u,level,reduced,chase) => {
    snow.count = reduced ? 60 : 420-68*level;
    const time = reduced ? u*.4 : u*3.8, force = reduced ? .16 : smoothstep(.16,.4,u)*(1-.72*smoothstep(.8,1,u));
    for (let i=0; i<snow.count; i++) {
      const p = seeds[i], t = (p.z+time*(.8+p.r*.5))%1;
      const x = p.x+sin(t*5+p.a), y = p.y+cos(t*7+p.a)*.8;
      const z = chase ? 31-36*t : 34*t-30;
      const size = (.018+p.r*.062)*sin(t*PI)*(.33+force)*smoothstep(.8,4,abs(z));
      matrix.makeScale(size,size,size*(1+force*3)).setPosition(x,y,z);
      snow.setMatrixAt(i,matrix);
    }
    snow.instanceMatrix.needsUpdate = true;
  };
}

export function createScene({scene,track,camera,sim}) {
  const root = new THREE.Group();
  root.name = 'avalanche'; root.visible = false;
  scene.add(root);
  const rand = mulberry32(31725), back = new THREE.Group();
  root.add(back);
  const split = range(back,rand), roll = avalanche(back,rand);
  const cave = tunnel(root,rand), flurry = spray(root,rand);
  const pos = new THREE.Vector3(), dir = pos.clone(), near = {};

  // 굽은 구간에서도 터널 중점의 실제 접선에 맞춰 양쪽 차선을 비운다.
  function place(z,c,s) {
    cave.position.set(0,0,z); cave.rotation.y = 0;
    if (!track?.nearest || !track.sample) return;
    track.nearest(root.position.x,root.position.z,near);
    const arc = near.i*track.ds;
    track.sample(arc,pos,dir);
    const offset = pos.sub(root.position).dot(dir);
    track.sample(arc-offset+z+length*.5,pos,dir);
    pos.sub(root.position);
    const yaw = Math.atan2(c*dir.x-s*dir.z,s*dir.x+c*dir.z);
    cave.rotation.y = yaw;
    cave.position.set(c*pos.x-s*pos.z-sin(yaw)*length*.5,pos.y,s*pos.x+c*pos.z-cos(yaw)*length*.5);
  }

  // 가까운 선수나 짐을 실은 썰매가 렌즈 앞으로 오면 부드럽게 들어 올린다.
  function clearance(list,eye,x,c,s,w) {
    let lift = 0;
    for (let i=0; i<list.length; i++) {
      const p = list[i], dx = p.x-root.position.x, dz = p.z-root.position.z;
      const z = s*dx+c*dz, t = z/eye.z;
      const gap = abs(c*dx-s*dz-lerp(x,eye.x,Math.min(1,t)));
      const cover = smoothstep(.04,.42,t)*(1-smoothstep(w,w+1.2,gap))*(1-smoothstep(w,w+1.5,abs(z)-abs(eye.z)));
      lift = max(lift,(3.18+p.y-root.position.y-eye.y)*cover);
    }
    return lift;
  }
  function update(u,x,level,reduced,eye,look) {
    const chase = !reduced && u>=.43 && u<.835;
    const c = cos(root.rotation.y), s = sin(root.rotation.y);
    back.visible = !chase;
    if (back.visible) { split(u,reduced); roll(u,level,reduced); }
    cave.visible = reduced || u>=.43;
    if (cave.visible) place(reduced ? -34-4*u : (.6-u)*106,c,s);
    flurry(u,level,reduced,chase);
    let fov;
    if (reduced) {
      eye.set(x*.96,3.18,5.35); look.set(x,2.32,0); fov = 67;
    } else if (chase) {
      const t = smoothstep(.43,.835,u);
      eye.set(.87*x-.68+1.32*t,1.52-.57*t,-5.55+t*1.8);
      look.set(.94*x,1.6,.4); fov = 68+5*sin(PI*t);
    } else {
      const push = smoothstep(.08,.43,u), out = smoothstep(.835,1,u);
      eye.set(x*.98+.38*sin(u*9),2.56-.96*push+.42*out,5.8-2.37*push+1.37*out);
      look.set(x,2.12-.57*push+.44*out,0); fov = 68-14*push+10*out;
    }
    if (!reduced && sim?.players) {
      const lift = max(clearance(sim.players,eye,x,c,s,.65),
        sim.teamMode && sim.squads ? clearance(sim.squads,eye,x,c,s,1.8) : 0);
      eye.y += lift; look.y += lift*.21; fov += lift*2;
    }
    return fov;
  }
  return {root,update};
}

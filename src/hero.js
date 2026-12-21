import { poseHeroes } from './victoryPose.js';
import * as THREE from 'three';
import { mulberry32, fbm, lerp, smoothstep as ease } from './noise.js';
import { newPose, animate, regalia } from './regalia.js';

const colors = [0x9deaff, 0xffb42d, 0xb3ddff, 0xff864b];
const v3 = () => new THREE.Vector3();

function mesh(parent, geometry, material) {
  const object = new THREE.Mesh(geometry, material);
  parent.add(object);
  return object;
}

// A distant cyclorama. The camera looks through its own frustum (including the
// title-safe lens shift); the mountain layers slide by at different depths.
function valley(scene, uniforms) {
  const sky = mesh(scene, new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 screen;
      void main(){screen=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: /* glsl */ `
      varying vec2 screen;
      uniform float clock, angle, aspect, center, flash;
      uniform vec3 alloy;
      float hash(vec2 p){
        vec3 t=fract(p.xyx*vec3(.1031,.103,.0973));
        t+=dot(t,t.yzx+33.33); return fract((t.x+t.y)*t.z);
      }
      void main(){
        vec2 q=vec2((screen.x-center)*aspect,screen.y);
        float x=q.x-angle*.63;
        float y=q.y;
        vec3 col=mix(vec3(.046,.144,.41),vec3(.004,.009,.061),smoothstep(.48,1.,y));
        col+=vec3(.44,.20,.27)*exp(-abs(y-.46)*8.);
        float curtain=.811+.094*sin(x*4.2+clock*.33)+.044*sin(x*7.4+2.);
        float h=y-curtain;
        float folds=.65+.18*sin(47.*x+11.*h)+.12*sin(119.*x+clock)+.05*sin(288.*x);
        col+=mix(vec3(.083,.18,.54),vec3(.012,.62,.46),.5+.5*sin(5.*x))*folds*
          exp(-abs(h)*mix(56.,10.,smoothstep(-.05,.05,h)));
        col+=vec3(.17,.068,.33)*exp(-26.*abs(h+.082+.052*sin(5.*x)));
        vec2 grid=vec2(x,y)*39.;
        float seed=hash(floor(grid));
        vec2 st=abs(fract(grid)-.18-.64*vec2(hash(floor(grid)+1.),hash(floor(grid)+9.)));
        float spark=1.-smoothstep(.008,.053,length(st));
        spark+=step(.958,seed)*max(0.,1.-min(st.x,st.y)*59.-max(st.x,st.y)*5.);
        col+=step(.77,seed)*spark*(.61+.31*sin(clock*2.+seed*90.));
        col+=alloy*(.26+flash*.54)*exp(-length((q-vec2(0.,.57))*vec2(4.,5.)));
        col*=mix(.38,1.,smoothstep(-.63,-.16,q.x));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = -100;
  const world = new THREE.Group(); scene.add(world);
  const random = mulberry32(2733);
  const ridges = [];
  for (let layer = 0; layer < 3; layer++) {
    const xyz = [], rgb = [];
    const shadow = new THREE.Color([0x697cbb,0x38508b,0x183463][layer]);
    const snow = new THREE.Color([0xffe2d8,0xbce2ff,0x6687bb][layer]);
    const mist = new THREE.Color([0xa6a2d7,0x748dca,0x47649a][layer]);
    function triangle(a,b,c,shade) {
      for (const p of [a,b,c]) {
        xyz.push(...p);
        const tint = shadow.clone().lerp(snow,shade).lerp(mist,1-ease(-.166,.104,p[1]));
        rgb.push(tint.r,tint.g,tint.b);
      }
    }
    let prev;
    for (let i = 0; i <= 540; i++) {
      const x = i / 100 - 2.7, t = x + layer * 13.36;
      const y = .059 - layer*.078 + .107*Math.abs(Math.sin(t*7.9)) + .22*fbm(6*t,13.2) + .018*random();
      const drift = .033*Math.sin(14*t) + .019*random();
      const line = [[x,y,0],[x+drift,y-.042-.08*random(),.01],[x+drift*2,-.24,.03],[x,-1.7,.031]];
      if (prev) for (let j=0;j<3;j++) {
        const sun = line[0][1] > prev[0][1] ? .76 : .21;
        const shade = j === 0 ? sun + random()*.2 : j === 1 ? sun*.31 : 0;
        triangle(prev[j],line[j],prev[j+1],shade);
        triangle(prev[j+1],line[j],line[j+1],shade*.77);
      }
      prev = line;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    const m = mesh(world,g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}));
    m.position.z = -1 + layer*.11;
    m.scale.setScalar(-m.position.z);
    ridges.push(m);
  }
  // Layered, snow-laden firs, warm strings of lights along the treeline.
  const wood = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,8),
    new THREE.MeshBasicMaterial({toneMapped:false}), 240*8);
  const bulbs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(),
    new THREE.MeshBasicMaterial({toneMapped:false}), 240*6);
  const temp = new THREE.Object3D(), tint = new THREE.Color();
  wood.count = bulbs.count = 0;
  function place(batch,x,y,z,w,h,color) {
    temp.position.set(x,y,z); temp.scale.set(w,h,w); temp.updateMatrix();
    batch.setMatrixAt(batch.count,temp.matrix); batch.setColorAt(batch.count++,tint.set(color));
  }
  for (let i=0; i<240; i++) {
    const x=(random()-.5)*2.8, z=-.47-random()*.23, y=-.27+.027*Math.cos(x*18);
    const h=.108+random()**2*.202, near=z>-.54;
    for(let k=0;k<4;k++) {
      const w=h*(.208-.033*k), cy=y+h*(.21+.185*k);
      place(wood,x,cy,z,w,h*.46,near?0x0b2045:0x18365b);
      place(wood,x,cy+h*.055,z,w*.88,h*.4,near?0x5279a2:0x7d9ec5);
    }
    for(let k=0;k<6;k++) {
      const a=k*2.42, radius=h*(.18-.018*k), size=.0008+.0013*random();
      place(bulbs,x+Math.cos(a)*radius,y+h*(.093+.114*k),z+Math.abs(Math.sin(a))*radius+.003,
        size,size*1.3,k%3?0xffdf90:0x96fcff);
    }
  }
  world.add(wood,bulbs);
  // Screen-relative far field, kept behind even the last row of a large tie.
  return (camera, angle, level) => {
    world.quaternion.copy(camera.quaternion);
    world.position.copy(camera.position);
    const span=2*Math.tan(camera.fov*Math.PI/360);
    const far = Math.max(120, camera.position.length()*3);
    world.scale.set(far*span,far*span,far);
    ridges.forEach((m,i)=>{m.position.x=angle*(.21+.055*i);});
    wood.position.x=bulbs.position.x=angle*.24;
    bulbs.visible=level<4;
  };
}

function plinth(scene, uniforms, capacity) {
  const base = new THREE.Group(); scene.add(base);
  const ice = new THREE.ShaderMaterial({uniforms, vertexShader:`
    varying vec3 p;
    void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `
      varying vec3 p;
      uniform vec3 alloy;
      uniform float flash,angle;
      void main(){
        float r=length(p.xz), a=atan(p.x,p.z);
        float facet=abs(fract(a*7.6394)-.5);
        vec3 c=mix(vec3(.028,.105,.28),vec3(.32,.71,1.),smoothstep(-.49,.0,p.y));
        c*=.63+.21*cos(a*9.)+.17*sin(46.*a+p.y*6.);
        if(p.y>-.001){
          c=mix(vec3(.17,.46,.78),vec3(.022,.097,.24),smoothstep(.05,.95,r));
          c+=vec3(.34,.55,.66)*pow(max(0.,cos(6.*a)),32.)*smoothstep(.28,.98,r);
          c+=alloy*(.3+flash)*exp(-abs(r-.86)*73.);
          c+=vec3(.3,.7,1.)*smoothstep(.89,.995,r);
          c+=vec3(.81,.94,1.)*(1.-smoothstep(.002,.009,abs(r-.77)))*step(.19,facet);
          c+=.037*sin(47.*p.z+1.5*sin(p.x*11.)+angle)*cos(p.x*27.);
        }else{
          c+=vec3(.34,.67,1.)*pow(2.*facet,6.);
          c+=alloy*(1.3+flash)*exp(-abs(p.y+.124)*60.);
          c+=vec3(.54,.95,1.5)*exp(p.y*41.);
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  mesh(base,new THREE.CylinderGeometry(1,.93,.64,48).translate(0,-.32,0),ice);
  const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;void main(){gl_FragColor=vec4(.016,.062,.16,.79*exp(-3.*dot(v,v)));}`}),capacity*3);
  contacts.frustumCulled=false; scene.add(contacts);
  const obj=new THREE.Object3D(), point=v3(), up=v3().set(0,1,0);
  function shadow(p,x,z,w,h) {
    obj.position.set(x,.004,z).applyAxisAngle(up,p.yaw).add(point);
    obj.rotation.y=p.yaw; obj.scale.set(w,1,h); obj.updateMatrix();
    contacts.setMatrixAt(contacts.count++,obj.matrix);
  }
  return (actors,w,d) => {
    base.scale.set(w,1,d);
    contacts.count=0;
    for (const p of actors) {
      point.set(p.x,0,p.z);
      shadow(p,0,-.09,1.31,.89);
      for (const foot of p.feet) if(foot.y<.15) shadow(p,foot.x,foot.z+.057,.36,.58);
    }
    contacts.instanceMatrix.needsUpdate=true;
  };
}

// Snow at several depths, a spray at first contact and a fan of rank-colored
// ice crystals behind the lift. All three are one point draw, no accumulation.
function flurries(scene, uniforms) {
  const random = mulberry32(655), buffer = new THREE.BufferGeometry();
  const n=1400, data=new Float32Array(n*3);
  for(let i=0;i<data.length;i++) data[i]=random();
  buffer.setAttribute('position',new THREE.BufferAttribute(data,3));
  const flakes = new THREE.Points(buffer,new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float clock,progress,pixels,angle,center,aspect,depth;
      varying vec3 tint;
      uniform vec3 alloy;
      varying float kind;
      void main(){
        vec3 s=position;
        kind=mod(float(gl_VertexID),10.);
        float a=s.x*6.28318;
        float size=.004+.013*s.z*s.z;
        float shine=.55+.42*sin(clock*3.7+91.*s.y);
        if(kind<2.){
          float t=(progress-.065)*5.;
          float d=max(0.,t)*(.56+s.y*.54);
          vec3 p=vec3(-.18+cos(a)*d,.018+t*(1.7*s.z-1.8*t),.074+sin(a)*d);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
          shine*=step(0.,t)*(1.-smoothstep(.21,.86,t));
          size*=2.;
        }else{
          vec2 q=vec2(fract(s.x+.035*clock+.056*sin(a+clock)+angle*.18)-.5,
                      fract(s.y-clock*(.052+.052*s.z))-.5);
          if(kind<5.){
            float t=clamp((progress-.428)*2.08,0.,1.);
            float d=.08+(.23+.48*s.y)*(1.-pow(1.-t,3.));
            q=vec2(d*cos(a)/aspect,.16+d*sin(a)-t*t*.45);
            shine*=smoothstep(.0,.19,t)*(1.-smoothstep(.62,1.,t)); size*=1.68;
          }else if(kind==9.){ size*=4.3;shine*=.25; }
          float x=q.x+(kind<5.?center:.5);
          shine*=smoothstep(.075,.21,length(vec2((x-center)*aspect,q.y-.07)));
          shine*=mix(.22,1.,smoothstep(center-.31,center-.15,x));
          gl_Position=vec4(x*2.-1.,q.y*2.,depth,1.);
        }
        gl_PointSize=clamp(size*pixels,1.,94.);
        tint=mix(vec3(.7,.88,1.),alloy,step(2.,kind)*step(kind,5.))*shine;
      }`,
    fragmentShader:`varying vec3 tint;varying float kind;
      void main(){
        vec2 q=abs(gl_PointCoord*2.-1.); float r=length(q);
        float b=exp(-7.*r*r);
        if(kind>=2. && kind<6.) b+=max(0.,1.-(q.x*q.y*21.+r));
        gl_FragColor=vec4(tint,b);
        #include <colorspace_fragment>
      }` }));
  flakes.frustumCulled=false; scene.add(flakes);
  return level=>buffer.setDrawRange(0,[1400,1100,820,580,330,180][level]);
}

export function createHero({runners,renderer}) {
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(33,1,.04,200);
  const uniforms={alloy:{value:new THREE.Color()}};
  for(const key of ['clock','progress','angle','aspect','center','flash','pixels','depth']) uniforms[key]={value:0};
  const backdrop=valley(scene,uniforms), snow=flurries(scene,uniforms);
  const stage=plinth(scene,uniforms,runners.count), present=regalia(scene,runners.count,uniforms);
  const key=new THREE.DirectionalLight(0xffe0c0,2.4), rim=new THREE.DirectionalLight(0x8edaff,3.85);
  const back=new THREE.DirectionalLight(0xffb931,3);
  scene.add(key,rim,back,new THREE.HemisphereLight(0xd8ebff,0xa5bced,1.66));
  const pool=Array.from({length:runners.count},newPose), poses=new Array(runners.count);
  const actors=[], axis=v3().set(0,1,0), target=v3();
  const badges=[runners.tags,runners.ring,runners.bib,runners.bibBack];
  function render(group,sim,u,level=0) {
    if (runners.group.parent!==scene) scene.add(runners.group);
    for(const part of badges) part.visible=false;
    poses.fill(null); actors.length=0;
    const {rank,entries}=group, first=rank===1;
    for(const entry of entries) for(const person of sim.teamMode ? entry.members : [entry]) {
      const index=sim.players.indexOf(person);
      if(index<0 || !pool[index] || poses[index]) continue;
      poses[index]=pool[index]; actors.push(pool[index]);
    }
    const n=actors.length, solo=n===1;
    const {width,height}=renderer.domElement, aspect=width/height, portrait=aspect<=1;
    const center=portrait ? .5 : .62, time=u*(first?3.5:2.25);
    const reveal=ease(.054,.226,u), lift=ease(.31,.56,u), settle=ease(.59,1,u);
    const flash=ease(.175,.24,u)*(1-ease(.24,.38,u))+.77*ease(.43,.52,u)*(1-ease(.52,.69,u));
    const orbit=first ? -1.42+1.04*reveal+1.02*ease(.26,.86,u) :
      (rank===2?1:-1)*(1.11-.84*reveal-.45*ease(.24,.9,u));
    const angle=solo?orbit:0;
    const cols=Math.max(1,Math.min(n,Math.ceil(Math.sqrt(n*aspect*(portrait?1.75:1.15)))));
    const rows=Math.ceil(n/cols), dx=1.31, dz=3.27;
    const rowSpan=(rows-1)*dz, bank=rows>1 ? .72 : .083;
    const totalH=first ? 2.63 : 2.22;
    const full=solo?(first ? 3.48 : 3.28)*(portrait ? 1.135 : 1):Math.max((cols*dx+.19)/(aspect*(portrait ? .87 : .47)),
      (totalH+rowSpan*Math.sin(bank)+.4)/(portrait ? .625 : .74));
    const span=solo?lerp(Math.max(.74,.7/aspect),full+.11*lift-.16*settle,reveal):full;
    const focus=solo?lerp(.201,first?1.09+.19*lift:1.066,reveal):totalH*.5;
    const pitch=solo?lerp(.155,.078+.055*settle,reveal):bank;
    camera.fov=solo?34-5*reveal:rows>1?13:22;
    camera.aspect=aspect;
    const dist=span/(2*Math.tan(camera.fov*Math.PI/360));
    target.set(0,focus,0);
    camera.position.set(0,Math.sin(pitch)*dist,Math.cos(pitch)*dist).applyAxisAngle(axis,angle).add(target);
    camera.near=Math.min(.9,dist*.035);
    camera.far=Math.max(200,dist*4);
    camera.lookAt(target); camera.updateProjectionMatrix();
    const projection=camera.projectionMatrix.elements;
    uniforms.depth.value=-projection[10]+projection[14]/(dist+rowSpan*.5+3);
    camera.projectionMatrix.elements[8]=1-2*center;
    camera.projectionMatrix.elements[9]=portrait?-.195:0;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    key.position.set(-3,4,5).applyAxisAngle(axis,angle);
    rim.position.set(4,3,-3).applyAxisAngle(axis,angle);
    back.position.set(-2,1,-4).applyAxisAngle(axis,angle);
    back.color.setHex(colors[rank]); back.intensity=2.2+flash*4.2;
    key.intensity=1.35+reveal*.95;
    uniforms.alloy.value.copy(back.color);
    uniforms.clock.value=time; uniforms.progress.value=u; uniforms.pixels.value=height;
    uniforms.angle.value=angle; uniforms.aspect.value=aspect; uniforms.center.value=center; uniforms.flash.value=flash;
    for(let i=0;i<n;i++) {
      const p=actors[i], row=Math.floor(i/cols), length=Math.min(cols,n-row*cols);
      p.x=(i%cols-(length-1)*.5)*dx; p.z=(.5*(rows-1)-row)*dz;
      const yaw=solo?angle*.59:-p.x*.025;
      animate(p,rank,u,time,i*2.17,yaw,solo?(angle-yaw)*.8:-yaw);
      if(rows>1) p.nod-=.44;
    }
    poseHeroes(runners,poses);
    present(actors,first);
    const pad=rows>1?1.43:1;
    stage(actors,(1.24+(cols-1)*dx/2)*pad,(1.14+rowSpan/2)*pad);
    backdrop(camera,angle,level); snow(level);
    renderer.render(scene,camera);
  }
  function dispose() {
    scene.remove(runners.group);
    const resources=new Set();
    scene.traverse(o=>{
      if(o.geometry) resources.add(o.geometry);
      if(o.material) resources.add(o.material);
      if(o.isInstancedMesh) resources.add(o);
    });
    for(const r of resources) r.dispose();
    scene.clear();
  }
  return {render,dispose};
}

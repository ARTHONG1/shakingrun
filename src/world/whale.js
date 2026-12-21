import * as THREE from 'three';
import { mulberry32, smoothstep } from '../noise.js';

const TAU = 2 * Math.PI;
const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// +X가 주둥이. 몸통, 굽은 가슴지느러미, 등지느러미와 두 갈래 꼬리를 한 메시로 엮는다.
function humpback() {
  const pos = [], skin = [], indices = [];
  function loft(rows, n, sample, reverse = false) {
    const start = pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < n; i++) {
        const a = TAU*i/n, k = start + j*n + i, l = i+1 === n ? k+1-n : k+1;
        sample(j/rows, Math.cos(a), Math.sin(a));
        if (j === rows) continue;
        if (reverse) indices.push(k,k+n,l, l,k+n,l+n);
        else indices.push(k,l,k+n, l,l+n,k+n);
      }
    }
  }
  // 단면: 길이 위치, 반높이, 반폭, 중심 높이
  const profile = [
    [-9.8,.025,.04,.18],[-9.2,.31,.55,.23],[-8,.52,.39,.34],[-6,.93,.69,.4],
    [-4,1.57,1.23,.42],[-2,2.28,2.05,.38],[.5,2.96,2.82,.14],[3,3.16,3.08,-.08],
    [5.2,2.96,2.9,-.26],[7.1,2.36,2.44,-.36],[8.4,1.46,1.69,-.25],
    [9.05,.69,.94,-.09],[9.25,.01,.01,.04],
  ];
  const section = profile.map(p => new THREE.Vector4(...p));
  const p = new THREE.Vector4(), tangent = p.clone();
  loft((section.length-1)*4, 40, (t,c,s) => {
    const v = t*(section.length-1), i = Math.min(section.length-2, Math.floor(v)), f = v-i;
    const a = section[i], b = section[i+1];
    p.lerpVectors(a,b,f*f*(3-2*f));
    p.addScaledVector(tangent.subVectors(b,section[Math.max(0,i-1)]),.5*f*(1-f)*(1-f));
    p.addScaledVector(tangent.subVectors(section[Math.min(section.length-1,i+2)],a),-.5*f*f*(1-f));
    pos.push(p.x, p.w+c*p.y, s*p.z);
    skin.push(c,s,0);
  });
  for (const side of [-1,1]) {
    loft(26, 12, (t,c,s) => {
      const w = Math.sqrt(1-t+.0001)*(.63+2.1*t);
      pos.push(2.2-4.3*t*t+w*c+.11*Math.sin(37*t)*t*(1-t)*4,
        -.56-3.3*t+.78*t**5+.46*w*s, side*(2.18+5.5*t-1.6*t*t));
      skin.push(c,s,1+t);
    }, side < 0);
    loft(24, 12, (t,c,s) => {
      const w = Math.sqrt(1-t+.0001)*(.83+3.3*t);
      pos.push(-9.32-2.96*t*t+w*c, .25-.66*t+1.45*t**4+.26*w*s, side*5.25*t);
      skin.push(c,s,3+t);
    }, side < 0);
  }
  loft(12, 12, (t,c,s) => {
    pos.push(-3.3-1.9*t+1.75*c*(1-t), 1.84+1.5*t, s*.46*(1-t));
    skin.push(c,s,5+t);
  }, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('skin',new THREE.Float32BufferAttribute(skin,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function guardian(uniforms) {
  return new THREE.Mesh(humpback(),new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 skin;
      uniform float beat;
      varying vec3 vP, vSkin, vN, vEye;
      void main(){
        vP = position;
        vSkin = skin;
        vec3 p = position, n = normal;
        // 파동이 허리에서 꼬리로 이동할 때 법선도 함께 기울인다.
        float d = max(0.,-p.x+1.);
        float a = beat-.32*d;
        p.y += d*d*.015*sin(a);
        n.x += n.y*d*.015*(2.*sin(a)-.32*d*cos(a));
        if(skin.z>=1. && skin.z<=2.){
          float t = skin.z-1.;
          float lift = sin(beat*.62+.4*sign(p.z));
          p.y += 1.76*t*t*lift;
          n.z -= sign(p.z)*n.y*t*lift*.83;
        }
        if(skin.z>=3. && skin.z<=4.){
          float bank = .31*sin(beat*.47);
          p.y += bank*p.z;
          n.z -= bank*n.y;
        }
        vec4 mv = modelViewMatrix*vec4(p,1.);
        vEye = -mv.xyz;
        vN = normalMatrix*n;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vSkin, vN, vEye;
      uniform float beat, submerged;
      float spot(float r,float d,float w){return 1.-smoothstep(r-w,r+w,d);}
      void main(){
        vec3 N = normalize(vN), V = normalize(vEye);
        float x = vP.x, h = vSkin.x, fin = vSkin.z;
        float edge = 1.-max(0.,dot(N,V));
        float lit = .5+.5*dot(N,vec3(-.38,.86,.34));
        float phase = 1.9*x + 6.*h + beat*.51;
        float wave = sin(phase + sin(h*8.-beat*.31)) + sin(phase*.65-10.*h);
        vec3 mint = vec3(.06,1.86,2.65), gold = vec3(3.4,1.68,.38);
        vec3 col = mix(vec3(.012,.028,.135),vec3(.025,.37,.62),lit*lit);
        col += vec3(.085,.014,.21)*(.5+.5*sin(x*.55+4.*h+beat*.23));
        col += vec3(.018,.17,.21)*smoothstep(.87,1.84,wave)*(.4+submerged);
        if(fin<.5){
          // 상아빛 턱 주름과 입꼬리, 유영하는 별빛 띠
          float lip = -.29+.35*smoothstep(5.6,9.3,x)+.09*smoothstep(7.6,9.2,x);
          float jaw = h-lip + .22*(1.-smoothstep(-5.,5.,x));
          float grooves = sin(vSkin.y*41.+sin(x*.8)*.43);
          float rib = smoothstep(.44,.98,grooves)*smoothstep(-1.,4.,x);
          vec3 pearl = mix(vec3(.18,.53,.74),vec3(1.08,1.38,1.45),.2+.72*lit);
          col = mix(col,pearl*(1.-.26*rib),1.-smoothstep(-.032,.012,jaw));
          col = mix(col,vec3(.01,.016,.067),spot(.019,abs(jaw),.011)*smoothstep(4.8,5.8,x));
          float arc = h-.12-.16*sin(.74*x)-.022*x;
          float line = abs(arc+.058*sin(1.32*x+beat*.26));
          float lights = smoothstep(-9.4,-7.,x)*(1.-smoothstep(3.8,7.,x));
          col += lights*mint*(.22*exp(-7.*line)+.72*spot(.012,line,.01));
          col += lights*gold*.66*spot(.007,abs(arc-.095),.008);
          vec2 q = vec2(x*1.74,h*5.8+.2*sin(x));
          vec2 id = floor(q);
          float seed = fract(sin(dot(id,vec2(34.5,75.2)))*4317.23);
          float star = length(fract(q)-.35-.29*vec2(seed,fract(seed*17.)));
          float flicker = .65+.35*sin(beat+seed*63.);
          col += mix(mint,gold,step(.75,seed))*smoothstep(-.28,.21,h)*
                 (spot(.035+.112*seed,star,.045)+.2*exp(-6.*star))*flicker;
          // 눈동자와 금빛 테두리, 반사광 두 점
          vec2 e = vP.xy-vec2(5.22,-.44);
          float r = length(e);
          float aa = clamp(fwidth(r)*.58,.008,.098);
          col += gold*.36*exp(-5.*r);
          col = mix(col,vec3(.006,.01,.042),spot(.36,r,aa));
          col = mix(col,gold,spot(.278,r,aa));
          col = mix(col,vec3(.004,.009,.035),spot(.21,length(e-vec2(.034,.03)),aa));
          col += vec3(3.)*(spot(.08,length(e-vec2(.1,.11)),aa)+spot(.04,length(e+vec2(.083,.07)),aa));
        }else{
          float t = fin>=5. ? fin-5. : (fin>=3. ? fin-3. : fin-1.);
          float trim = abs(h)-.16*sin(t*14.);
          col += mint*(.22*t+.68*smoothstep(.72,1.,trim));
          col += vec3(.76,1.04,1.25)*smoothstep(.63,1.,t);
          col += gold*.9*spot(.04,abs(h-.62+.14*sin(t*10.)),.03);
        }
        col += mint*(.065*edge+.65*pow(edge,3.));
        col += vec3(1.,.78,.68)*pow(max(0.,dot(N,normalize(V+vec3(-.38,.86,.34)))),52.);
        gl_FragColor = vec4(col,1.);
        ${output}`,
  }));
}

// 얼음 결정의 경계와 두께를 한 번만 계산. 가장자리에서도 이음매 없이 반복한다.
function frostMap() {
  const size = 256, count = 8, rand = mulberry32(811);
  const cells = Array.from({length:count*count}, () => [rand(),rand(),rand()]);
  const data = new Uint8Array(size*size*4);
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const x = i*count/size, y = j*count/size, ix = Math.floor(x), iy = Math.floor(y);
    let a = 10, b = 10, shade = 0;
    for (let v=iy-1; v<=iy+1; v++) for (let u=ix-1; u<=ix+1; u++) {
      const cell = cells[(v+count)%count*count+(u+count)%count];
      const d = (x-u-.1-.8*cell[0])**2 + (y-v-.1-.8*cell[1])**2;
      if (d<a) { b=a; a=d; shade=cell[2]; }
      else if (d<b) b=d;
    }
    const k = (j*size+i)*4, edge = Math.sqrt(b)-Math.sqrt(a);
    data[k] = 255*Math.exp(-edge*34);
    data[k+1] = 255*Math.exp(-edge*6);
    data[k+2] = 255*shade;
    data[k+3] = 255*rand();
  }
  const map = new THREE.DataTexture(data,size,size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function lake(uniforms) {
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(2400,2400).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    vertexShader: /* glsl */ `
      varying vec2 lakeXZ;
      void main(){
        lakeXZ = position.xz;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 lakeXZ;
      uniform sampler2D frost;
      uniform float submerged, travel, beat, lane, burst;
      uniform vec2 breach, center;
      uniform vec3 viewer;
      void main(){
        vec2 p = lakeXZ;
        float dist = length(p-viewer.xz);
        float farIce = smoothstep(9.,64.,dist);
        vec2 q = p+vec2(0.,travel);
        q += .105*sin(q.yx*2.8)+.028*sin(q.yx*11.3);
        vec4 f = texture2D(frost,q/32.);
        vec4 g = texture2D(frost,(q.yx+.63*q)/11.);
        float cracks = 1.6*f.r+.29*f.g+g.r*(.07+.57*f.g);
        float sheen = .5+.5*sin(beat*.44+q.y*.7+f.b*2.+sin(q.x*.43));
        float pool = exp(-.019*dot(p-center,p-center));
        vec3 color = mix(vec3(.012,.067,.19),vec3(.055,.41,.54),.12+.42*f.b+.29*sheen);
        color += vec3(.095,.09,.19)*g.b + pool*vec3(0.,.24,.39);
        float opacity = .77+.15*f.b;
        if(submerged>.5){
          // 주인공 바로 위는 맑게, 시선이 비스듬해질수록 짙은 물빛으로
          float window = smoothstep(1.4,7.,length(p-vec2(lane,0.)));
          color = mix(vec3(.24,1.15,1.38),color,window*.8);
          opacity = .14+window*(.38+.32*f.b);
          cracks *= .19+.81*window;
        }else{
          float shadow = length((p-vec2(lane,0.))*vec2(.84,1.3));
          color *= 1.-.68*exp(-shadow*shadow*2.4);
          float r = length(p-breach)+.33*(g.b-.5);
          float foam = 1.-smoothstep(.03,.21,abs(sin(2.8*r-beat*2.)));
          color += vec3(.26,1.6,2.35)*burst*(foam+.33)*exp(-.034*r*r);
          color += vec3(.18,.1,.18)*smoothstep(8.,46.,dist);
        }
        color += vec3(.36,1.35,1.86)*cracks*(.63+sheen*.62)+.05*g.a;
        vec3 haze = mix(vec3(.084,.114,.27),vec3(.006,.092,.18),submerged);
        gl_FragColor = vec4(mix(color,haze,farIce),mix(min(1.,opacity+.29*cracks),1.,farIce));
        ${output}`,
  }));
  ice.name = 'starIce';
  ice.position.y = -.036;
  ice.renderOrder = -3;
  return ice;
}

function depths(uniforms) {
  return new THREE.Mesh(new THREE.SphereGeometry(320,32,12,0,TAU,Math.PI/2,Math.PI/2),new THREE.ShaderMaterial({
    uniforms, side:THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 dir;
      void main(){
        dir = position;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 dir;
      uniform float beat;
      void main(){
        vec3 d = normalize(dir);
        float x = d.x-.34*d.y+.014*sin(beat*.38);
        float rays = pow(.5+.5*sin(x*23.+sin(53.*x)),3.)*(.5+.5*sin(117.*x+beat*.3));
        vec3 deep = vec3(.003,.009,.062);
        vec3 blue = vec3(.006,.092,.18)+vec3(.005,.29,.39)*rays*smoothstep(.0,.17,-d.y);
        gl_FragColor = vec4(mix(deep,blue,exp(4.*d.y)),1.);
        ${output}`,
  }));
}

// 물속 기포, 수면을 뚫을 때의 물보라, 공중에 남는 별가루. 같은 시드로 컷을 되감아도 동일하다.
const budget = [960,800,620,440,300,170];
function spray(uniforms) {
  const rng = mulberry32(337), seed = new Float32Array(budget[0]*4);
  for (let i=0; i<seed.length; i++) seed[i] = rng();
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2,2);
  g.setIndex(quad.index);
  g.setAttribute('position',quad.attributes.position);
  g.setAttribute('seed',new THREE.InstancedBufferAttribute(seed,4));
  const mesh = new THREE.Mesh(g,new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms, blending:THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform vec2 breach, center;
      uniform float beat, burst, submerged, motion, lane;
      varying vec2 q;
      varying vec4 tint;
      void main(){
        q = position.xy;
        float a = seed.x*6.283185;
        float t = fract(beat*.16+seed.y);
        vec3 p;
        float size, stretch = 1.;
        vec3 aqua = vec3(.32,1.74,2.66);
        tint = vec4(aqua,1.);
        if(submerged>.5){
          p = vec3(lane+seed.x*25.-1.,-12.+11.78*t,1.-seed.z*25.);
          p.x += .25*sin(a+beat+3.*t);
          size = .026+.105*pow(seed.w,5.);
          tint.a = .45*sin(t*3.14159);
        }else if(seed.w<.19){
          // 부서지는 파도의 흰 볏을 여러 갈래로 펼친다.
          vec2 path = vec2(cos(a),sin(a));
          float height = (.32+seed.z*seed.z)*burst;
          p.xz = breach+path*(2.+t*2.6);
          p.y = .05+height*t*(4.8-2.4*t);
          size = .24+.46*(1.-t);
          stretch = 1.+height*2.4;
          q.x -= q.y*path.y*.77;
          tint = vec4(.51,1.18,1.42,burst*(1.-t)*.95);
        }else if(seed.w<.77){
          // 달라지는 포물선의 접선으로 물방울을 길게 늘인다.
          vec2 path = vec2(cos(a),sin(a));
          p.xz = breach+path*(1.35+t*(1.4+5.8*seed.z));
          p.y = .08+4.*t*(1.-t)*(.37+6.6*seed.z*seed.z)*(.45+.55*burst);
          size = (.052+.24*seed.w)*(1.-.45*t);
          stretch += 2.7*abs(1.-2.*t)*seed.z;
          tint.a = burst*(1.-t*t)*(.72+.51*seed.w);
          q.x += q.y*path.y*(1.-2.*t)*.56;
        }else{
          p.xz = center+vec2(cos(a)*7.,sin(a)*13.);
          p.y = .2+14.*t;
          size = .085+.31*seed.z;
          tint.rgb = mix(aqua,vec3(3.1,1.6,.34),step(.855,seed.w));
          tint.a = sin(3.14159*t)*(.65+.34*sin(beat*2.+a*16.))*(.63+.37*motion);
        }
        vec4 mv = modelViewMatrix*vec4(p,1.);
        mv.xy += size*position.xy*vec2(1.,stretch);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q;
      varying vec4 tint;
      uniform float submerged;
      void main(){
        float r = dot(q,q), glow = max(0.,1.-r);
        float ray = max(0.,1.-11.*min(abs(q.x),abs(q.y)));
        float alpha = glow*(.18*glow+ray)+1.-smoothstep(.024,.108,r);
        if(submerged>.5) alpha = .22*glow+smoothstep(.27,.58,r)*(1.-smoothstep(.62,.94,r));
        gl_FragColor = vec4(tint.rgb,tint.a*alpha);
        ${output}`,
  }));
  mesh.frustumCulled = false;
  mesh.name = 'stardust';
  return mesh;
}

export function createScene({scene,track,camera,sim}) {
  const root = new THREE.Group();
  root.name = 'whaleLake';
  root.visible = false;
  scene.add(root);
  const uniforms = {
    frost:{value:frostMap()}, viewer:{value:new THREE.Vector3()}, center:{value:new THREE.Vector2()},
    breach:{value:new THREE.Vector2()}, lane:{value:0}, submerged:{value:0}, burst:{value:0},
    beat:{value:0}, motion:{value:1}, travel:{value:0},
  };
  const whale = guardian(uniforms), stars = spray(uniforms);
  whale.name = 'starWhale';
  root.add(depths(uniforms),lake(uniforms),whale,stars);

  function update(u,x,level,reduced,eye,look) {
    const under = !reduced && u<.32;
    const rise = smoothstep(.17,.61,u), dive = smoothstep(.67,1.05,u);
    const arc = rise-dive, turn = smoothstep(.31,1,u);
    const beat = reduced ? 1.8+2.4*u : 18*u;
    const pitch = reduced ? .105 : .04+.55*smoothstep(.11,.34,u)-.58*smoothstep(.36,.66,u)-.54*dive;
    const t = reduced ? 1 : smoothstep(0,.32,u);
    const y = reduced ? 7.5+.27*Math.sin(beat) : -4.7-2*t+15.6*arc+4.3*dive;
    // 세로 화면에서는 머리와 양쪽 꼬리 끝도 들어오도록 호수 안쪽으로 보낸다.
    const portrait = 1-smoothstep(.5,1.15,camera?.aspect ?? 1.78);
    const z = (reduced ? -8 : -11+1.3*t+4*u)-7*portrait;
    const bank = reduced ? -.25 : .32*Math.cos(beat*.54)-.28;
    whale.position.set(x+12+11.6*t,y,z);
    whale.rotation.set(bank,-1.78+.32*t,pitch,'YZX');
    stars.geometry.instanceCount = budget[level] ?? budget[5];
    uniforms.center.value.set(whale.position.x,z);
    uniforms.breach.value.set(whale.position.x,z+6.2-11*smoothstep(.28,.6,u)+10*smoothstep(.74,1,u));
    uniforms.lane.value = x;
    uniforms.submerged.value = under ? 1 : 0;
    uniforms.motion.value = reduced ? 0 : 1;
    uniforms.beat.value = beat;
    uniforms.burst.value = reduced ? 0 : smoothstep(.22,.33,u)-smoothstep(.47,.69,u)+smoothstep(.8,.98,u);
    uniforms.travel.value = u*(reduced ? 2 : 34);

    // 수면은 컷으로 건넌다. 선수 머리보다 높은 위치로 올라와 도약과 착수를 따라간다.
    let fov;
    if (under) {
      eye.set(x-5+.4*t,-4.4+.6*t,5.7);
      look.set(x+4.6,-.75,-3.7);
      fov = 69-3*t;
    } else {
      const pan = reduced ? .53 : turn;
      eye.set(x-5.1+1.52*pan,3.6,5.7-.65*pan);
      look.set(x+4,reduced ? 2.52 : 1+1.67*arc+.36*dive,-2.2+2.26*pan);
      fov = reduced ? 55 : 53+5*arc;
    }
    uniforms.viewer.value.copy(eye);
    return fov;
  }
  return {root,update};
}

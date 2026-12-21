import * as THREE from 'three';
import { mulberry32 } from './noise.js';

const TILE = 32, COUNT = 4;
const MIST = 0xc1d4f1;
const TAU = 2 * Math.PI;

// 정점에 색과 명암을 구워 두어 전구·나무·길까지 한 구간에 한 번만 그린다.
function batch() {
  const positions = [], colors = [];
  const tint = new THREE.Color();
  function vertex(p, color) {
    positions.push(...p);
    tint.setHex(color);
    colors.push(tint.r, tint.g, tint.b);
  }
  function tri(a, b, c, ca, cb = ca, cc = ca) {
    vertex(a, ca); vertex(b, cb); vertex(c, cc);
  }
  function quad(a, b, c, d, bottom, top = bottom) {
    tri(a, b, c, bottom, bottom, top);
    tri(a, c, d, bottom, top, top);
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }
  return { tri, quad, geometry, get count() { return positions.length / 3; } };
}

// 하늘과 산은 카메라 회전만 따라간다. 짧은 far에서도 잘리지 않는 두 겹의 원경.
function panorama(scene, clock, random) {
  const vertexShader = `
    varying vec3 vDir, vColor;
    void main() {
      vDir = position;
      vColor = color;
      vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      gl_Position = p.xyww;
    }`;
  function layer(geometry, order, fragmentShader) {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { uTime: clock }, vertexColors: true, side: THREE.DoubleSide,
      toneMapped: false, depthWrite: false, vertexShader, fragmentShader,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
  }
  layer(new THREE.BoxGeometry(2, 2, 2), -3, `
    uniform float uTime;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 sky = mix(vec3(1.,.54,.43),vec3(.15,.15,.45),smoothstep(.025,.17,h));
      sky = mix(sky,vec3(.013,.024,.12),smoothstep(.13,.37,h));
      if (h > .045) {
        float wave = h - .19 - .043*sin(11.*d.x + .15*uTime) - .016*sin(28.*d.x);
        float veil = smoothstep(-.034,.0,wave) * (1.-smoothstep(.0,.122,wave));
        sky += mix(vec3(.025,.38,.32),vec3(.19,.07,.31),smoothstep(.0,.08,wave))
             * veil * (.75 + .17*sin(126.*d.x + 9.*h + .3*uTime));
        // 각 칸에 위치와 반짝임 주기가 다른 작은 별 하나.
        vec2 uv = d.xy * 23.;
        vec3 q = fract(floor(uv).xyx * vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx + 33.33);
        vec3 seed = fract((q.xxy + q.yzz)*q.zyx);
        vec2 s = abs(fract(uv) - .2 - .6*seed.xy);
        float star = 1.-smoothstep(.0,.025+.05*seed.z,length(s));
        if (seed.z > .9) star += 1.-smoothstep(.0,.16,max(s.x,s.y)+5.*min(s.x,s.y));
        sky += star * (.62+.38*sin(48.*seed.z+uTime*(1.2+seed.x))) * smoothstep(.06,.16,h);
        float r = length(d-normalize(vec3(.125,.143,-1.)));
        sky += vec3(.56,.32,.15) / (1.+620.*r*r);
        sky = mix(vec3(1.,.965,.79),sky,smoothstep(.026,.028,r));
      }
      gl_FragColor = vec4(sky,1.);
      #include <colorspace_fragment>
    }`);

  const ridge = batch();
  for (let row = 0; row < 2; row++) {
    const step = row ? 0.115 : 0.19;
    for (let i = -15; i <= 15; i++) {
      const x = (i + (row ? 0.35 : -0.25)) * step;
      const h = (row ? 0.05 : 0.085) + random() * (row ? 0.05 : 0.085);
      const peak = [x, Math.abs(x - 0.125) < 0.08 ? h * 0.58 : h, -1];
      const foot = [x + step * (random() - 0.35), -0.085, -1];
      for (const side of [-1, 1]) {
        const base = [x + side * step * 1.28, -0.085, -1];
        const edge = (p, f) => [x + f * (p[0] - x), peak[1] * (1 - f) - 0.085 * f, -1];
        const a = edge(base, 0.27), b = edge(foot, 0.36);
        const notch = [(a[0]+b[0])/2, (a[1]+b[1])/2 + random() * 0.038, -1];
        const cap = side > 0 ? 0xffe8dc : 0xb6caef;
        const rock = side > 0 ? (row ? 0x8fa1cb : 0xc09fc0) : (row ? 0x576ea1 : 0x867eb1);
        ridge.tri(peak, a, notch, cap); ridge.tri(peak, notch, b, cap);
        ridge.tri(a, base, notch, rock, MIST, rock);
        ridge.tri(b, foot, notch, rock, MIST, rock);
        ridge.tri(base, foot, notch, MIST, MIST, rock);
      }
    }
  }
  layer(ridge.geometry(), -2, `
    varying vec3 vColor;
    void main() {
      gl_FragColor = vec4(vColor,1.);
      #include <colorspace_fragment>
    }`);
}

function section(random, material) {
  const g = batch();
  function band(x1, x2, y, z, length, color, end = color) {
    g.quad([x1,y,z], [x1,y,z-length], [x2,y,z-length], [x2,y,z], color, end);
  }
  // 절두체 띠. 한쪽에서 들어오는 노을과 반대쪽의 푸른 음영.
  function ring(x, z, y, radius, height, top, light, shade, n = 7) {
    function point(i, r, dy) {
      const a = TAU * i / n;
      return [x + r * Math.cos(a), y + dy, z + r * Math.sin(a)];
    }
    for (let i = 0; i < n; i++) {
      const a = point(i, radius, 0), b = point(i+1, radius, 0);
      const c = point(i+1, top, height), d = point(i, top, height);
      const color = Math.cos(TAU * (i + 0.5) / n) > 0 ? light : shade;
      if (top) g.quad(a,b,c,d,color,light);
      else g.tri(a,b,d,color,color,light);
    }
  }
  function fir(x, z, h, tiers) {
    ring(x,z,0,h*.042,h*.36,h*.033,0x714352,0x423250,5);
    for (let i = 0; i < tiers; i++) {
      const y = h * (.14 + .48*i/(tiers-1));
      const r = h * (.253 - .056*i);
      const rise = h * .38;
      ring(x,z,y,r,rise,0,0x197477,0x0d3d55);
      ring(x,z,y+rise*.22,r*.89,rise*.81,0,0xfff5f1,0xa1c6e6);
    }
  }
  // 노면과 갓길은 겹치지 않게 연결하고, 달리는 방향으로 눈결과 점선을 반복한다.
  for (const side of [-1,1]) {
    band(0, side*9, 0, 0, TILE, 0xe0eeff, 0xafcfed);
    band(side*9, side*64, 0, 0, TILE, 0xeef7ff, 0xbccfe9);
    band(side*8.52,side*8.94,.012,0,TILE,0xffffff);
    for (let i = 0; i < TILE; i += 4) {
      band(side*8.52,side*8.94,.025,-i,2,0xf34b60);
      band(side*2.93,side*3.07,.012,-i,2.25,0xfaffff);
      const x = side * (10.25 + random()*.55);
      const height = .47 + random()*.48;
      ring(x,-i-2,0,1.24,height,.49,0xf8fbff,0xbcd4f0);
      ring(x,-i-2,height,.49,.08,0,0xf8fbff,0xcddbfa);
    }
    for (let j = 0; j < 36; j++) {
      const x = side * random()*8.4, z = -random()*(TILE-1.2);
      g.tri([x,.007,z],[x+.045,.007,z-.32],[x,.007,z-1.2],0xd4e6f9,0xf6fcff,0xc4ddf7);
    }
    for (let i = 0; i < 4; i++) {
      fir(side*(12.2+random()*2.2),-i*8-3-random()*2,4.8+random()*4.3,3);
    }
    for (let i = 0; i < 2; i++) {
      const x = side*9.55, z = -i*16-7;
      for (let k = 0; k < 7; k++) {
        const red = k % 2 === 0;
        ring(x,z,k*.34,.117,.34,.117,red ? 0xff4656 : 0xfff7ed,red ? 0xb92149 : 0x99b8d8,6);
      }
      ring(x,z,2.38,.32,.17,.22,0xffbd4a,0xab5428,6);
      ring(x,z,2.55,.22,.52,.29,0xfffee1,0xffbd46,6);
      ring(x,z,3.07,.4,.34,0,0xf73e56,0x962647,6);
      ring(x,z,3.18,.34,.28,0,0xfff8ed,0xbcd5ef,6);
    }
  }
  const simple = g.count;
  for (const side of [-1,1]) {
    for (let i = 0; i < 9; i++) {
      fir(side*(17+random()*13),-random()*TILE,5+random()*9,2);
    }
    // 한 구간마다 양쪽에 금별과 색색의 전구를 단 트리.
    const x = side*11.2, z = -16, h = 6.4;
    fir(x,z,h,3);
    for (let i = 0; i < 10; i++) {
      const tip = j => {
        const r = j%2 ? .23 : .52;
        return [x+r*Math.sin(j*Math.PI/5), h+.34+r*Math.cos(j*Math.PI/5),z];
      };
      g.tri([x,h+.34,z+.15],tip(i),tip(i+1),i%2 ? 0xffb023 : 0xffec73);
    }
    const bulbs = [0xff4158, 0xffda42, 0x37fff1, 0xff85cb];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 7; j++) {
        const a = j * Math.PI/6, r = h*(.24-.056*i);
        const bx = x+r*Math.cos(a), bz = z+r*Math.sin(a), by = h*(.16+.24*i);
        const color = bulbs[(i+j)%bulbs.length];
        ring(bx,bz,by,.135,.16,0,0xfffbd4,color,4);
        ring(bx,bz,by,.135,-.16,0,color,color,4);
      }
    }
  }
  const mesh = new THREE.Mesh(g.geometry(), material);
  mesh.userData.simple = simple;
  return mesh;
}

function snowfall(random, clock, travel) {
  const points = new Float32Array(380*3);
  for (let i = 0; i < points.length; i++) points[i] = random();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const flakes = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: clock, uTravel: travel },
    vertexShader: `
      uniform float uTime, uTravel;
      varying float vAlpha;
      void main() {
        vec3 p = vec3(34.*(position.x-.5) + .6*sin(uTime+38.*position.z),
          mod(14.*position.y-uTime*(.55+position.x),14.),
          mod(position.z*44.+uTravel,44.)-35.);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        float depth = -mv.z;
        vAlpha = smoothstep(3.,9.,depth)*(1.-smoothstep(29.,40.,depth))*smoothstep(.0,1.,p.y);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((28.+28.*position.y)/max(depth,1.),1.4,6.);
      }`,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(1.,1.,1.,vAlpha*(1.-smoothstep(.21,.5,length(gl_PointCoord-.5))));
      }`,
  }));
  flakes.frustumCulled = false;
  return flakes;
}

/** 원점에 고정된 선수용 설원. distance(m), time(s)는 누적값이다. */
export function buildSnow(scene) {
  const random = mulberry32(1225);
  const clock = { value: 0 }, travel = { value: 0 };
  scene.background = new THREE.Color(MIST);
  scene.fog = new THREE.Fog(MIST, 14, 69);
  panorama(scene, clock, random);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const tiles = Array.from({ length: COUNT }, () => section(random, material));
  const flakes = snowfall(random, clock, travel);
  scene.add(...tiles, flakes);

  function update(distance, time, low) {
    clock.value = time;
    travel.value = distance % 44;
    flakes.visible = !low;
    // 각 타일의 앞끝이 카메라를 완전히 지난 뒤 안개 너머로 돌린다.
    for (let i = 0; i < COUNT; i++) {
      const tile = tiles[i];
      tile.position.z = THREE.MathUtils.euclideanModulo(distance - i*TILE + 80, COUNT*TILE) - 80;
      tile.geometry.setDrawRange(0, low ? tile.userData.simple : Infinity);
    }
  }
  update(0, 0, false);
  return update;
}

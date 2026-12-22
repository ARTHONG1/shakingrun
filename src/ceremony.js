import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { awardLayout } from './awards.js';
import './ceremony.css';
import { createHero } from './hero.js';
import { ceremonyCue } from './audio.js';
import { SETTLE, compose } from './sequence.js';
import { makeTitles } from './movie.js';
import { aerial, follow } from './replayCamera.js';
import { createPhotoFinish, SHUTTER } from './photoFinish.js';

const smooth = THREE.MathUtils.smoothstep;
const metals = ['#8ff6ff', '#ffd04e', '#e2eeff', '#ffa16c'];
const gold = 0xffbd26, snow = 0xeffaff;
const halfPi = Math.PI * .5;

// 한 번 그려 두는 극야의 설원. 전체 화면 후처리나 추가 렌더 패스 없이 배경으로 쓴다.
function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), mulberry32(1215));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function northernLights(c, rand) {
  const sky = c.createLinearGradient(0, 0, 0, 640);
  ['#0c1649', '#254283', '#437bc0', '#9bdbee', '#5682bf'].forEach((s, i) => sky.addColorStop(i / 4, s));
  c.fillStyle = sky; c.fillRect(0, 0, 1024, 640);
  for (let x = 0; x < 1024; x += 2) {
    const y = 130 + 60 * Math.sin(.008 * x) + 30 * Math.sin(.015 * x + 1);
    const shine = c.createLinearGradient(0, y - 150, 0, y + 40);
    shine.addColorStop(0, '#47f9ca00'); shine.addColorStop(.7, '#67ffdf5a'); shine.addColorStop(1, '#c2b3ff00');
    c.globalAlpha = .65 + .35 * rand(); c.fillStyle = shine; c.fillRect(x, 0, 2, 310);
  }
  c.globalAlpha = 1;
  for (let layer = 0; layer < 3; layer++) {
    c.fillStyle = ['#7294cb', '#556faa', '#253f7b'][layer];
    c.beginPath(); c.moveTo(0, 640);
    for (let x = 0; x <= 1100; x += 64) c.lineTo(x, 226 + layer * 79 + rand() * 94);
    c.lineTo(1100, 640); c.fill();
  }
  for (let i = 0; i < 620; i++) {
    const x = rand() * 1024, y = rand() * 580, s = .4 + rand() ** 5 * 1.7;
    c.fillStyle = i % 5 ? '#efffffbe' : '#ffdc86';
    c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill();
    if (i % 21 === 0) { c.fillRect(x - 4, y, 8, 1); c.fillRect(x, y - 5, 1, 10); }
  }
}

function coin(c, rank) {
  const gleam = c.createLinearGradient(36, 4, 180, 256);
  ['white', metals[rank], 'white', metals[rank], metals[rank]].forEach((v, i) => gleam.addColorStop(i / 4, v));
  c.fillStyle = gleam; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = ['#306289', '#bf6811', '#778ca9', '#b45018'][rank]; c.lineWidth = 7;
  c.beginPath(); c.arc(128, 128, 112, 0, Math.PI * 2); c.stroke();
  c.fillStyle = ['#115990', '#703409', '#23365f', '#632613'][rank];
  c.textAlign = 'center'; c.font = '900 162px system-ui, sans-serif'; c.fillText(rank || '❄', 128, 185);
}

function star() {
  const path = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = i % 2 ? .46 : 1;
    path[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), r * Math.cos(a));
  }
  path.closePath();
  return new THREE.ExtrudeGeometry(path, { depth: .16, bevelSize: .045, bevelThickness: .06, bevelSegments: 1 });
}

// 같은 부품은 모두 인스턴싱. 40명 공동 우승도 메달과 트로피를 하나씩 받는다.
function makeStage() {
  const stage = new THREE.Scene();
  stage.background = paint(1024, 640, northernLights);
  const key = new THREE.DirectionalLight(0xffead0, 2.25), rim = new THREE.DirectionalLight(0x90eaff, 2.2);
  key.position.set(-4, 7, 4); rim.position.set(3, 3, -5);
  stage.add(key, rim, new THREE.HemisphereLight(0xe1f5ff, 0xbbd8ff, 1.85));
  const lit = new THREE.MeshStandardMaterial({ roughness: .58, flatShading: true });
  const bright = new THREE.MeshBasicMaterial({ toneMapped: false });
  const brass = new THREE.MeshStandardMaterial({ metalness: .35, roughness: .24, flatShading: true });
  const temp = new THREE.Object3D(), tint = new THREE.Color(), batches = [];
  function part(geometry, size, material = lit) {
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.frustumCulled = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    stage.add(mesh); batches.push(mesh);
    return (color, x, y, z, w, h = w, d = w, twist = 0, pitch = 0) => {
      temp.position.set(x, y, z); temp.scale.set(w, h, d); temp.rotation.set(pitch, 0, twist);
      temp.updateMatrix(); mesh.setMatrixAt(mesh.count, temp.matrix); mesh.setColorAt(mesh.count++, tint.set(color));
    };
  }
  const block = part(new THREE.BoxGeometry(), 190);
  const stripe = part(new THREE.BoxGeometry(), 110, bright);
  const cone = part(new THREE.ConeGeometry(1, 1, 9), 96);
  const light = part(new THREE.OctahedronGeometry(), 165, bright);
  const cylinder = part(new THREE.CylinderGeometry(1, 1, 1, 44), 8);
  const shade = part(new THREE.CircleGeometry(1, 14), 40, new THREE.MeshBasicMaterial({ transparent: true, opacity: .36, depthWrite: false }));
  const flake = part(star(), 80, bright);
  const coinFace = metals.map((_, i) => part(new THREE.CircleGeometry(1, 28), 41,
    new THREE.MeshBasicMaterial({ map: paint(256, 256, c => coin(c, i)), toneMapped: false })));
  const profile = [[0,0],[.21,0],[.21,.07],[.08,.12],[.06,.24],[.2,.32],[.31,.51],[.33,.65],[.37,.68],[.36,.73],[.29,.73],[.26,.54],[0,.48]];
  const cup = part(new THREE.LatheGeometry(profile.map(([x,y]) => new THREE.Vector2(x,y)), 16), 40, brass);
  const handle = part(new THREE.TorusGeometry(.15, .035, 5, 12), 80, brass);
  const paper = part(new THREE.PlaneGeometry(), 190, new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }));
  const rand = mulberry32(2026);
  const pieces = Array.from({ length: 190 }, () => ({ x: rand() - .5, z: rand(), a: rand() * 6.28, delay: rand(),
    color: [0xffc432,0xffffff,0xff6587,0x76ffe0,0xffea93][Math.floor(rand() * 5)] }));

  function fir(x, z, h, detail) {
    for (let j = 0; j < 3; j++) {
      const w = h * (.25 - .045 * j), y = h * (.3 + j * .235);
      cone(0x106079, x, y, z, w, h * .48);
      cone(snow, x, y + h * .063, z, w * .88, h * .42);
      if (detail) for (let i = -2; i <= 2; i++) {
        light(i % 2 ? 0xffdd6e : 0xff7989, x + i * w * .3, y - .13 * h + .035 * h * Math.abs(i), z + w * (.85 - .12 * Math.abs(i)), h * .023);
      }
    }
    flake(0xffdb57, x, h * 1.04, z, h * .082);
  }

  function populate(plan, t, motion, level, team) {
    for (const m of batches) m.count = 0;
    const { width, depth, groups, terraces, cast } = plan;
    const wide = Math.max(width, terraces[0]?.w || 0, 7);
    const lift = smooth(t, 2.42, 3.28), bob = .12 * Math.abs(Math.sin(motion * 5));
    const back = (terraces.at(-1)?.z || -depth) - 1.85;
    // 3단 얼음 호수와 눈 덮인 전나무, 뒤쪽은 전원 기념사진용 계단식 관중석.
    cylinder(0x287ab4, 0, -.48, back / 2, wide * .75, .65, 3.7 - back / 2);
    cylinder(0x62dcff, 0, -.17, back / 2, wide * .75, .09, 3.7 - back / 2);
    cylinder(snow, 0, -.07, back / 2, wide * .76, .14, 3.8 - back / 2);
    for (const s of [-1, 1]) {
      fir(s * (wide / 2 + .84), -depth - 1.35, 4.3, level < 5);
      // 별 트로피가 올라올 때 양쪽 트리에서 금빛 눈꽃이 퍼진다.
      const burst = (t - 3.06) / 1.45;
      if (burst > 0 && burst < 1 && !plan.photo) for (let i = 0; i < 9; i++) {
        const a = i * Math.PI * 2 / 9, r = .32 + 1.32 * burst;
        flake(0xffea91, s * (wide / 2 + .84) + Math.cos(a) * r,
          4.48 + Math.sin(a) * r - burst ** 2, -depth - 1.25, .115 * Math.sin(burst * Math.PI));
      }
      if (level < 4) fir(s * (wide / 2 + 2.3), -depth - 3, 3, false);
      if (level < 2) fir(s * (wide / 2 + 1.65), -.1, 2.55, false);
    }
    for (const row of terraces) {
      block(0x4484cc, 0, row.h / 2, row.z, row.w, row.h, 1.44);
      block(snow, 0, row.h - .055, row.z, row.w + .1, .11, 1.48);
    }
    for (const g of groups) {
      const { rank, x, w, d, members } = g;
      const reveal = smooth(t, g.start, g.start + .84);
      const h = .26 + (g.h - .26) * reveal, z = 1 - d / 2;
      const accent = metals[rank];
      block(0x307eca, x, h * .5, z, w, h, d);
      block(0x61c9ee, x, h * .68, z, w + .014, h * .58, d + .018);
      stripe(accent, x, .13, z, w + .03, .068, d + .038);
      block(snow, x, h - .07, z, w + .08, .14, d + .09);
      const radius = Math.min(.53, h * .35);
      coinFace[rank](0xffffff, x, h * .51, 1.075, radius);
      for (const side of [-1,1]) {
        const dx = x + side * (w / 2 - .25);
        stripe(0xa0f2ff, dx, h / 2, 1.024, .048, h * .57, .028, side * .16);
        light(0xeaffff, dx - side * .16, h * .64, 1.055, .072, .15);
        if (team) {
          const color = members[side < 0 ? 0 : members.length - 1].color;
          const gx = x + side * (w / 2 - .35);
          block(0xf09c1d, gx, h + .04, .6, .59, .08, .46);
          block(color, gx, h + .28, .6, .4, .4, .38);
          stripe(0xffdf6d, gx, h + .28, .6, .075, .42, .4);
          stripe(0xffdf6d, gx, h + .39, .6, .42, .07, .4);
        }
      }
      for (const p of members) {
        p.y = h;
        p.pose = reveal > .55 ? 'win' : 'idle';
        if (!rank || reveal < .55) continue;
        const y = h + bob;
        for (const s of [-1,1]) block(0xde2647, p.x + s * .075, y + 1.45, p.z + .185, .058, .32, .03, -s * .47);
        coinFace[rank](0xffffff, p.x, y + 1.27, p.z + .218, .158, .158, .158, -.05, -.2);
        if (rank !== 1 || t < 2.25) continue;
        const size = .83 * smooth(t, 2.25, 2.75), cx = p.x + .43, cy = y + 1.18 + lift * .81;
        cup(gold, cx, cy, p.z + .24, size);
        for (const s of [-1,1]) handle(0xffcf3d, cx + s * .348 * size, cy + .54 * size, p.z + .24, size);
        flake(0xffe766, cx, cy + size * (.99 + .038 * Math.sin(motion * 4)), p.z + .24, size * .21);
      }
    }
    for (const p of cast) shade(0x254e89, p.x, p.y + .015, p.z, .48, .29, 1, 0, -halfPi);
    // 꽃가루는 얼굴 앞을 가리지 않도록 선수들 뒤에만 배치한다.
    const count = [190,155,120,88,58,32][level] ?? 88;
    for (let i = 0; i < count; i++) {
      const { x, z, a, delay, color } = pieces[i];
      const age = t - (plan.photo ? .35 : 2.8) - delay * 1.15;
      if (age < 0 || age > 4.4) continue;
      const y = 1 + (6.5 + z * 2.2) * (1 - Math.exp(-age * 4)) - age * age * .64;
      paper(color, x * (wide + 3) + Math.sin(age * 3 + a) * .55, y, -depth - z * 3, .083, .165, 1, a + age * 4, age * 6 + a);
    }
    for (const m of batches) if (m.count) {
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  }
  function dispose() {
    stage.background.dispose();
    for (const m of batches) { m.geometry.dispose(); m.dispose(); }
    for (const m of new Set(batches.map(mesh => mesh.material))) { m.map?.dispose(); m.dispose(); }
  }
  return { stage, populate, dispose };
}

/** 메인 렌더러의 캔버스는 그대로 사용한다. 경기 카메라와 실제 선수 좌표는 바꾸지 않는다. */
export function createCeremony({ sim, renderer, runners, scene, camera, highlights, renderRace }) {
  const { stage, populate, dispose: release } = makeStage();
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 130);
  const hud = document.getElementById('hud'), results = document.getElementById('podium');
  const frame = document.createElement('section');
  frame.id = 'iceStage'; frame.hidden = true;
  frame.innerHTML = `<header><small>✦ 설원 그랑프리 ✦</small><strong></strong></header>
    <div class="ice-names"></div>`;
  hud.append(frame);
  const names = frame.querySelector('.ice-names');
  const titles = makeTitles(hud,skip), hero = createHero({runners, renderer});
  const photo = createPhotoFinish({scene,camera,renderer,sim,highlights,renderRace});
  // 기존 암전막 아래, 건너뛰기 버튼과 같은 영화 화면 안에 둔다.
  hud.querySelector('#movie').insertAdjacentHTML('afterbegin', `<div class="finish-print">
    <span>설원 그랑프리</span><div><span>포토 피니시</span><b>오늘의 베스트컷</b></div>
  </div>`);
  // 교사 화면의 3D 장면 한 장만 다음 경기 전까지 보관한다. 학생 화면·명단은 담지 않는다.
  const viewer = document.createElement('dialog');
  viewer.id = 'bestCut';
  viewer.setAttribute('aria-label','오늘의 베스트컷');
  viewer.innerHTML = `<canvas></canvas><strong>오늘의 베스트컷</strong>
    <form method="dialog"><button autofocus>닫기 ×</button></form>`;
  document.body.append(viewer);
  const still = viewer.querySelector('canvas');
  still.width = still.height = 0;
  const review = document.createElement('button');
  review.type = 'button'; review.id = 'reviewCut'; review.textContent = '📷 베스트컷 다시 보기';
  review.onclick = () => viewer.showModal();
  function capture() {
    const canvas = renderer.domElement, scale = Math.min(1,1920 / Math.max(canvas.width,canvas.height));
    still.width = Math.round(canvas.width * scale); still.height = Math.round(canvas.height * scale);
    still.getContext('2d').drawImage(canvas,0,0,still.width,still.height);
  }
  const badges = [runners.tags,runners.ring,runners.bib,runners.bibBack];
  let plan, visibility, version, lastPage, skipped = false, settledLevel = -1;
  let lastTime = -1, phase = '', cuts = [], current, revealed, calm, raced = false;

  function skip() {
    if (sim.state === 'finish' && phase !== 'results') {
      skipped = true;
      ceremonyCue('stop');
    }
  }
  function prepare() {
    settledLevel = -1;
    version = sim.rosterVersion;
    plan = awardLayout(sim);
    cuts = skipped ? [] : compose(plan, highlights, sim, calm);
    frame.querySelector('strong').textContent = plan.photo ? '우리 반 모두 완주!' : '우리 반 시상식';
    names.replaceChildren(); lastPage = -1;
    for (const g of plan.groups) {
      g.start = plan.groups.filter(o => o.rank > g.rank).length * .66;
      const tag = document.createElement('div');
      tag.style.setProperty('--medal', metals[g.rank]);
      tag.innerHTML = '<b></b><span></span>';
      tag.firstChild.textContent = g.rank ? `${g.entries.length > 1 ? '공동 ' : ''}${g.rank}위` : '완주 기념';
      names.append(tag); g.tag = tag;
      g.labels = g.members.map(p => {
        const team = sim.teamMode && sim.squads.find(q => q.team === p.team);
        return { name: team ? `${team.name} · ${p.name}` : p.name, color: p.color.getStyle() };
      });
    }
  }

  // 단상별로 이름을 순환한다. 렌더 해상도와 무관한 DOM 글자라 저화질에서도 읽힌다.
  function showNames(t) {
    const page = Math.floor(t / 2.35);
    if (lastPage === page) return;
    lastPage = page;
    const perTag = Math.max(1, Math.min(5, Math.floor(frame.clientWidth / plan.groups.length / (sim.teamMode ? 205 : 145))));
    for (const g of plan.groups) {
      const total = Math.ceil(g.labels.length / perTag), current = page % total;
      const box = g.tag.lastChild;
      box.replaceChildren();
      for (const label of g.labels.slice(current * perTag, (current + 1) * perTag)) {
        const name = document.createElement('span');
        name.textContent = label.name; name.style.setProperty('--team', label.color); box.append(name);
      }
      g.tag.dataset.page = total > 1 ? `${current + 1}/${total}` : '';
    }
  }

  function frameShot(t) {
    // 직교 크레인: 공동 수상자는 앞·뒷줄 모두 같은 크기. 오른쪽 결과표와 아래 조작부를 제외한다.
    const finale = smooth(t, 3.55, 5.95);
    const angle = .16 + finale * (plan.depth > 3 ? .43 : .31);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const last = plan.terraces.at(-1);
    const top = Math.max(...plan.groups.map(g => (g.h + (g.rank === 1 ? 3.25 : 2.58)) * cos + (g.d - 2) * sin));
    const end = last ? Math.max(top, (last.h + 2.55) * cos - last.z * sin) : top;
    const maxY = top + (end - top) * finale + .3, minY = -sin - .24;
    const width = Math.max(5.3, plan.width + .75, ((plan.terraces[0]?.w || 0) + 1) * finale);
    const w = frame.clientWidth, h = frame.clientHeight;
    const unit = Math.max(width / Math.max(1,w), (maxY - minY) / Math.max(1,h));
    const left = -unit * (frame.offsetLeft + w / 2);
    const high = (minY + maxY) / 2 + unit * (frame.offsetTop + h / 2);
    lens.left = left; lens.right = left + unit * innerWidth;
    lens.top = high; lens.bottom = high - unit * innerHeight;
    lens.position.set(0, sin * 50, cos * 50); lens.lookAt(0,0,0); lens.updateProjectionMatrix();
  }

  function reset() {
    if (visibility) {
      scene.add(runners.group);
      badges.forEach((m,i)=>m.visible = visibility[i]);
      runners.tags.visible = !sim.teamMode;
      visibility = null;
      frame.hidden = true; names.replaceChildren(); hud.classList.remove('ice-show');
      results.classList.remove('show'); titles.hide(); ceremonyCue('stop');
    }
    if (sim.typing) results.replaceChildren();
    if (viewer.open) viewer.close();
    review.remove(); still.width = still.height = 0;
    photo.stop(); highlights.reset(); cuts = []; plan = current = null; phase = '';
    skipped = raced = false; lastTime = -1;
  }

  function update(dt, time, level = 2, reduced = false) {
    if (sim.state !== 'finish' || !sim.players.length) {
      if (visibility || skipped || (raced && sim.state !== 'race')) reset();
      if (sim.state === 'race') { raced = true; highlights.capture(sim); }
      return false;
    }
    const age = sim.stateTime;
    if (lastTime > age) reset();
    lastTime = age;
    if (!visibility) {
      visibility = badges.map(m=>m.visible);
      calm = reduced;
      if (!raced || age >= SETTLE) skipped = true;
      version = sim.rosterVersion;
      phase = !skipped && photo.start(calm) ? 'photo' : 'intro';
      hud.querySelector('#movie').classList.toggle('calm',calm);
      titles.enter(phase);
      if (!skipped) ceremonyCue('intro');
    }
    for (const mesh of badges) mesh.visible = false;
    if (phase === 'photo' || phase === 'freeze') {
      if (age >= SETTLE || skipped || version !== sim.rosterVersion) {
        photo.stop();
        if (age < SETTLE) { phase = 'intro'; titles.enter(phase); }
      } else {
        if (reduced) calm = true;
        const shutter = phase === 'photo' && (calm || age >= SHUTTER);
        if (shutter) { phase = 'freeze'; titles.enter(phase); }
        titles.animate('intro',age / SETTLE,calm);
        photo.render(dt,calm ? SHUTTER : age);
        if (shutter) capture();
        return true;
      }
    }
    // 건너뛰기를 눌러도 마지막 패킷까지 점수를 확정한 뒤 결과를 그린다.
    if (age < SETTLE) {
      titles.animate(phase,age / SETTLE,calm);
      renderRace(dt,aerial(camera, sim, calm ? .5 : age / SETTLE, time));
      return true;
    }
    if (plan && sim.rosterVersion !== version) { skip(); plan = null; }
    if (!plan) prepare();
    const cut = skipped ? null : cuts.find(c=>age < c.end);
    const u = cut ? Math.max(0,(age-cut.start)/(cut.end-cut.start)) : 1;
    if (current !== cut || !cut && phase !== 'results') {
      current = cut; revealed = false;
      phase = cut?.phase ?? 'results';
      if (cut) titles.enter(phase,cut.clip);
      else titles.hide();
      if (phase === 'replay') scene.add(runners.group);
      if (phase === 'results' || phase === 'finale') {
        stage.add(runners.group);
        hud.classList.add('ice-show'); frame.hidden = false;
        highlights.reset(); cuts = cut ? [cut] : [];
      }
      if (cut && !calm) ceremonyCue(phase === 'hero' ? 'land' : phase,cut.group?.rank);
    }
    if (cut) titles.animate(phase,u,calm);
    if (phase === 'replay') {
      renderRace(dt,follow(camera,sim,cut,u));
      return true;
    }
    if (phase === 'hero') {
      if (!revealed && (calm || u >= .24)) {
        revealed = true; titles.reveal(cut.group,sim,calm);
        ceremonyCue('reveal',cut.group.rank);
      }
      hero.render(cut.group,sim,calm ? .87 : u,level);
      return true;
    }
    const t = phase === 'results' ? 7.5 : 3.55 + u * 2.4;
    const motion = Math.min(t, 6.1);
    frameShot(t); showNames(age);
    if (t < 7.5 || settledLevel !== level) {
      populate(plan, t, motion, level, sim.teamMode);
      if (t >= 7.5) settledLevel = level;
    }
    runners.update(plan.cast, motion);
    renderer.render(stage, lens);
    return true;
  }

  function dispose() {
    reset(); release(); photo.dispose(); viewer.remove(); hero.dispose(); titles.dispose(); frame.remove();
  }
  return { update, skip, reset, dispose, addReview() { if (still.width) results.prepend(review); }, get active() { return !!visibility; },
    get skipped() { return skipped; }, get phase() { return phase; },
    get rank() { return current?.group?.rank; }, get done() { return phase === 'results'; } };
}

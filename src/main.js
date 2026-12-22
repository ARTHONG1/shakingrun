import * as THREE from 'three';
import { installAtmosphereFog, MOON_DIR, PALETTE } from './world/atmosphere.js';
import { Track, makeHeightFn, buildTerrain, buildTrackMesh } from './world/terrain.js';
import { buildSky } from './world/sky.js';
import { buildProps } from './world/props.js';
import { Runners } from './runners.js';
import { TeamSleds } from './sleds.js';
import { RaceSim, TEAMS, demoRoster } from './sim.js';
import { CameraDirector, SHOTS, SHOT_KEYS } from './director.js';
import { Dust, buildSnowfall } from './particles.js';
import { Highlights } from './highlights.js';
import { createCeremony } from './ceremony.js';
import { createAdventure } from './adventure.js';
import { createDaylight } from './world/daylight.js';
import { createSkyLight } from './world/skyLight.js';
import { createPrints } from './world/prints.js';
import { SHAKE_TIMES } from './timing.js';
import { createRush } from './world/rush.js';
import { createFestival } from './world/festival.js';
import { honors } from './honors.js';
import { Quality } from './quality.js';
import { broadcast } from './broadcast.js';
import { Post } from './post.js';
import { HUD } from './hud.js';
import * as audio from './audio.js';
import { home } from './home.js';
import { Room } from './net/room.js';
import { Lobby } from './lobby.js';
import { MAX_PLAYERS, EV } from './net/proto.js';
import { Items, RES } from './items.js';
import { ItemFX } from './santa.js';
import { ItemHUD } from './itemhud.js';

// 반드시 재질이 컴파일되기 전에 안개 셰이더를 교체한다.
installAtmosphereFog();

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo'); // ?demo → 가짜 선수로 시연
const PLAYER_COUNT = Math.min(MAX_PLAYERS, +(params.get('n') || 24));
const TEAM_COUNT = DEMO && params.get('mode') === 'team' ? (/^[2-8]$/.test(params.get('teams')) ? +params.get('teams') : 4) : 1;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(PALETTE.fogFar.clone(), 0.0016);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 6000);

// --- 빛: 지평선의 분홍빛 저녁 해 + 푸른 설원 반구광 + 달빛
const sun = new THREE.DirectionalLight(new THREE.Color('#ffd0b0'), 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 600 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(new THREE.Color('#6a8ee6'), new THREE.Color('#a9bde8'), 0.75));
// 해 반대편의 푸른 달빛: 역광 속 선수의 그림자 면을 살린다
const fill = new THREE.DirectionalLight(new THREE.Color('#9fb6ff'), 0.6);
fill.position.copy(MOON_DIR).multiplyScalar(100);
scene.add(fill);

// --- 세계
const t0 = performance.now();
const track = new Track();
const heightFn = makeHeightFn(track);
const ground = [buildTerrain(track,heightFn),buildTrackMesh(track)];
scene.add(...ground);
const sky = buildSky();
scene.add(sky.mesh);
const props = buildProps(track, heightFn);
scene.add(props.group);
const fires = [], spins = [];
props.group.traverse((o) => { if (o.userData.flicker) fires.push(o); if (o.userData.spin) spins.push(o); });
console.log(`[world] built in ${(performance.now() - t0).toFixed(0)}ms, track ${track.length.toFixed(0)}m`);

// --- 선수: 최대 인원만큼 미리 잡아 두고 들어온 만큼만 그린다
const sim = new RaceSim(track, heightFn, [], TEAM_COUNT);
if (DEMO) {
  sim.teamMode = TEAM_COUNT > 1;
  sim.setRoster(demoRoster(PLAYER_COUNT, TEAM_COUNT));
}
// 썰매 렌더러에는 읽기 전용 경기 뷰만 제공한다. 원본 점수·순위 배열을 덮어쓰지 않는다.
let sleds, replaySquads;
const sledView = {
  get teamMode() { return sim.teamMode; },
  get teamCount() { return sim.teamCount; },
  get squads() { return replaySquads ?? sim.squads; },
};
function syncMode() {
  if (sim.teamMode) sleds ??= new TeamSleds(scene, sledView);
  runners.tags.visible = !sim.teamMode;
  itemHud.render();
}
const runners = new Runners(MAX_PLAYERS);
runners.setColors(sim.players);
scene.add(runners.group);

const director = new CameraDirector(camera, sim, heightFn);
const dust = new Dust(4000);
scene.add(dust.points);
const wind = buildSnowfall(3500);
scene.add(wind.points);

const post = new Post(renderer, scene, camera);
const hud = new HUD(sim, TEAMS);

// --- 아이템전: 산타가 정해진 시간마다 선물을 떨어뜨린다(?items=0 끔, ?items=1 켬; 없으면 저장된 방 설정)
const highlights = new Highlights();
const items = new Items(sim, { on: params.get('items') !== '0', auto: DEMO });
const fx = new ItemFX(scene, sim, items, director);
const itemHud = new ItemHUD(sim, items, hud);
items.listen((ev) => { fx.on(ev); itemHud.on(ev); highlights.event(ev); });
fx.onSanta = () => audio.sleighBells();
fx.onLand = () => audio.giftPop();
fx.onUse = (it) => audio.itemUse(it);
fx.onImpact = (res) => audio.hitSfx(res);

// --- 교사 방(온라인): 학생이 들어오면 선수가 된다
let room = null, lobby = null;
function openRoom(session) {
  director.resetCoverage();
  panel.open = false;
  document.getElementById('mixSlot').append(panel);
  if (DEMO) {
    syncMode(); hud.enter(); refreshMix();
    if (params.has('highlights')) {
      const seconds = Number(params.get('duration'));
      sim.timeLeft = sim.duration = SHAKE_TIMES.includes(seconds) ? seconds : 36;
      startRace();
    }
    return;
  }
  sim.online = true;
  lobby = new Lobby(sim, TEAMS);
  room = new Room(sim, {
    session: { ...session, chooseMode: !session.resume },
    onCollision: () => { document.getElementById('collision').hidden = false; },
    onRoster: () => { syncMode(); runners.setColors(sim.players); hud.rebuild(); lobby.render(); },
    onNet: (on) => lobby.net(on),
    items,
  });
  // 주소에 ?items=0/1 을 직접 쓰면 저장된 방 설정보다 우선한다
  if (params.has('items')) room.setItems(params.get('items') !== '0');
  lobby.attach(room);
  lobby.net(room.link.online);
  document.getElementById('changeCode').onclick = () => {
    if (confirm('새 번호로 방을 다시 열까요? 점수가 초기화되고 학생들이 다시 입장해야 해요.')) room.newRoom(true);
  };
  // 폰에 순간 소식 전하기: 산타 등장, 맞음/막음/튕김
  items.listen((ev) => {
    if (ev.type === 'santa') room.sendEvent(EV.santa, 0, []);
    else if (ev.type === 'use') {
      for (const k of [RES.hit, RES.shield, RES.star]) {
        const ids = ev.hits.filter((h) => h.res === k).map((h) => h.id);
        if (ids.length) room.sendEvent(k === RES.hit ? EV.hit : k === RES.shield ? EV.shield : EV.star, ev.item, ids);
      }
    }
  });
  itemHud.render();
  // 경기 중 새로고침: 시작 화면을 건너뛰고, 첫 클릭·키 입력 때 소리를 켠다
  lastState = sim.state;
  if (session.silent) {
    hud.onEnter = null;
    const wake = () => { audio.startAudio(); audio.setMusicState(lastState); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); };
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
  }
  hud.enter(); refreshMix();
}

// --- 화면 크기와 품질
const quality = new Quality();
const refreshBroadcast = broadcast(sim, director, hud, quality, resize);
const ceremony = createCeremony({sim,renderer,runners,scene,camera,highlights,renderRace});
hud.resultsReady = () => ceremony.done;
hud.onPodium = ceremony.addReview;
const rush = createRush(scene,track,camera);
const festival = createFestival({scene,track,sim,props,sky,camera});
const daylight = createDaylight({scene,sky,sun,fill,props,track,camera});
const prints = createPrints(scene,camera);
daylight.update(0,0);
const skyLight = createSkyLight({renderer,scene,sky,sun,hemi:scene.children.find(o => o.isHemisphereLight)});
const adventure = director.adventure = createAdventure({scene,track,camera,sim,quality,items,director,props,ground,
  override:DEMO && params.get('adventure'),round:() => room?.round});
hud.honors = () => honors(sim, room);
let displayRatio;
function resize() {
  const w = Math.max(1,innerWidth), h = Math.max(1,innerHeight), {level} = quality;
  displayRatio = devicePixelRatio;
  // 4K에서도 3D 버퍼만 제한하고 DOM 순위표와 QR은 원본 해상도로 유지한다.
  const pr = Math.min(displayRatio, 1.5, Math.sqrt(2800000/(w*h))) * quality.ratio;
  renderer.setDrawingBufferSize(w, h, pr);
  post.setSize(w, h, pr, level);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  wind.points.geometry.setDrawRange(0, [3500,2800,1900,1200,800,450][level]);
  sun.castShadow = level < 3;
  const size = [4096,2048][level] ?? 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size,size); sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
}
function measureDisplay() { quality.reset(); resize(); }
addEventListener('resize', measureDisplay);
document.addEventListener('visibilitychange', () => quality.reset());
resize();

// 캔버스가 아니라 문서 전체를 전환한다. Esc 복귀도 같은 표시·해상도 경로를 쓴다.
const fullscreen = document.getElementById('btnFullscreen');
const fullscreenHint = document.getElementById('fullscreenHint');
const inFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
let hintExpiry;
function fullscreenChanged() {
  const active = inFullscreen();
  fullscreen.textContent = active ? '⛶ 창으로 돌아가기' : '⛶ 전체화면';
  fullscreen.setAttribute('aria-pressed', String(active));
  fullscreenHint.hidden = true;
  measureDisplay();
}
function fullscreenFailed() {
  fullscreenHint.textContent = '브라우저 메뉴에서 전체화면을 선택해 주세요. (Windows: F11 · Mac: ⌃⌘F)';
  fullscreenHint.hidden = false;
  clearTimeout(hintExpiry);
  hintExpiry = setTimeout(() => { fullscreenHint.hidden = true; }, 6500);
}
for (const prefix of ['', 'webkit']) {
  document.addEventListener(prefix + 'fullscreenchange', fullscreenChanged);
  document.addEventListener(prefix + 'fullscreenerror', fullscreenFailed);
}
fullscreen.onclick = async () => {
  const root = document.documentElement;
  try {
    if (inFullscreen()) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root);
  } catch { fullscreenFailed(); }
};

// --- 이벤트 연결
let lastState = sim.state, lastCount = -1, introTimer = 0, autoStart = true;
director.onCut = () => audio.whoosh();
hud.onShot = (k) => (k === 'auto' ? (director.auto = true) : director.manual(k));

function startRace() {
  audio.startAudio();
  if (sim.state === 'intro' && sim.players.length) sim.startCountdown();
}
let resultExpiry;
function resetRace() {
  clearTimeout(resultExpiry); resultExpiry = null;
  // 다음 렌더를 기다리지 않고 점수와 함께 지난 판의 사진도 지운다.
  ceremony.reset();
  sim.reset();
  // 한 프레임 안에 재출발하더라도 지난 판을 먼저 닫는다.
  if (sim.typing) room.update();
  director.auto = true;
  introTimer = 0;
  autoStart = false;
}
hud.onStart = startRace;
hud.onReset = () => {
  const rematch = sim.typing && sim.state === 'finish';
  resetRace();
  if (rematch && !document.getElementById('btnStart').disabled) startRace();
};
document.getElementById('btnGrade').onclick = () => {
  if (!sim.typing) return;
  resetRace(); lobby.editTyping();
};
const panel = document.getElementById('mixPanel');
function refreshMix() {
  const {song, muted} = audio.mix();
  panel.querySelector('summary').textContent = muted ? '🔇 음소거' : hud.entered ? '♫ 음량' : '♫ 캐럴 듣기';
  document.getElementById('playing').textContent = song;
  hud.setMuted(muted);
}
for (const slider of panel.querySelectorAll('input')) {
  slider.value = audio.mix()[slider.id];
  const show = () => { slider.nextElementSibling.value = slider.value + '%'; };
  show();
  slider.oninput = () => { audio.setVolume(slider.id, slider.valueAsNumber); show(); };
}
panel.querySelector('summary').addEventListener('click', () => {
  audio.startAudio(); refreshMix();
});
document.addEventListener('pointerdown', e => { if (!panel.contains(e.target)) panel.open = false; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && panel.open) { panel.open = false; panel.querySelector('summary').focus(); }
});
hud.onMute = () => { const muted = audio.toggleMute(); refreshMix(); return muted; };
hud.onEnter = () => { audio.startAudio(); audio.setMusicState(lastState); };
home({ demo: DEMO, params, open: openRoom, audio: () => audio.startAudio(), pause: audio.pause });

function toggleItems() {
  if (room?.choosing || sim.state !== 'intro') return;
  if (room) room.setItems(!items.on); else items.setOn(!items.on);
  itemHud.render();
}
itemHud.onToggle = toggleItems;

addEventListener('keydown', (e) => {
  if (room?.choosing || document.getElementById('bestCut').open || document.getElementById('resources').open || (e.key === ' ' && e.target.matches('button,summary'))) return;
  if (e.repeat || !hud.entered || e.target.matches('input,select,textarea') || (e.key === 'Enter' && e.target.matches('button,summary')) || (e.key === ' ' && panel.contains(e.target))) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'enter') { e.preventDefault(); hud.enter(); startRace(); }
  else if (k === 'r') hud.onReset();
  else if (k === 'a') { director.auto = true; }
  else if (k === 'm') hud.onMute();
  else if (k === 'i') toggleItems();
  else if (k === 'h') hud.toggle();
  else if (/^[1-9]$/.test(k) && SHOT_KEYS[+k - 1]) director.manual(SHOT_KEYS[+k - 1]);
});

// --- 메인 루프
const tmp = new THREE.Vector3();
const shadowX = new THREE.Vector3(), shadowY = new THREE.Vector3(), sunward = new THREE.Vector3();
let time = 0, last = performance.now();
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, now-last)/1000;
  const dt = Math.min(elapsed, 1 / 20);
  last = now;
  time += dt;

  if (DEMO && sim.state === 'intro' && autoStart && hud.entered) {
    introTimer += dt;
    if (introTimer > 8) startRace();
  }

  sim.update(dt, elapsed);
  items.update();
  room?.update();
  lobby?.update(dt);
  itemHud.update(dt);
  adventure.update();
  // 최저 화질에서도 초당 20장 미만이면 시상식 시작 시 정지 구도로 전환한다.
  const calmAwards = director.reduced || (quality.level === 5 && quality.fps < 20);
  const before = ceremony.phase;
  const onStage = ceremony.update(dt, time, quality.level, calmAwards);
  if (ceremony.phase === 'freeze' && before !== 'freeze') audio.adventureCue('shutter');
  if (sim.typing && sim.state === 'finish' && ceremony.done && !resultExpiry) {
    resultExpiry = setTimeout(resetRace, 30000);
  }
  if (!onStage) renderRace(dt);

  // 상태 전환 효과음과 음악
  if (sim.state === 'countdown' && sim.countdown !== lastCount) {
    lastCount = sim.countdown;
    if (lastCount >= 1) audio.beep(false);
    else audio.beep(true);
  }
  const musicState = sim.state === 'race' ? (sim.fever ? 'fever' : 'race') : sim.state;
  if (musicState !== lastState) {
    if (musicState === 'intro') lastCount = -1;
    audio.setMusicState(musicState); refreshMix();
    lastState = musicState;
  }

  hud.update(dt, director, SHOTS, quality.fps, quality.ratio);
  refreshBroadcast();
  if (devicePixelRatio !== displayRatio) measureDisplay();
  else if (quality.sample(elapsed, document.hidden)) resize();
}

let previousShot;
function renderRace(dt, playback) {
  if (previousShot !== ceremony.rank) dust.count = 0;
  previousShot = ceremony.rank;
  const players = playback?.players ?? sim.players;
  fx.group.visible = !playback;
  if (!playback) {
    fx.update(dt, time);
    director.update(dt, time);
  }
  replaySquads = playback?.squads;
  sleds?.update(dt, time);
  replaySquads = undefined;
  runners.update(players, playback?.time ?? time, camera.position);
  // 줌과 해상도가 바뀌어도 파티클이 같은 월드 크기를 유지한다.
  const scale = renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  wind.uniforms.uScale.value = dust.mat.uniforms.uScale.value = scale;
  fx.setScale(scale);
  // 발밑에서 튀는 눈가루
  for (const p of players) {
    if (p.speed > 1.5 && Math.random() < dt * p.speed * 1.4 * quality.ratio ** 2) {
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      dust.emit(p.x - sy * 0.3, p.y + 0.08, p.z - cy * 0.3, -sy * Math.min(p.speed,22) * 0.15, -cy * Math.min(p.speed,22) * 0.15, 1, 0.35 + Math.min(p.speed,22) * 0.03);
    }
  }
  dust.update(dt);

  // 뒤쪽 선수를 비출 때도 그림자 영역은 실제 화면 중심을 따라간다.
  tmp.copy(playback?.look ?? director.look);
  sun.target.position.copy(tmp);

  props.time.value = time;
  sky.uniforms.uTime.value = time;
  wind.uniforms.uTime.value = time;
  wind.uniforms.uCam.value.copy(camera.position);
  // 별 장식: 반짝이며 천천히 돈다
  for (let i = 0; i < fires.length; i++) {
    const f = 1 + Math.sin(time * 5 + i * 3) * 0.07 + Math.sin(time * 11 + i) * 0.04;
    fires[i].scale.setScalar(f * (fires[i].userData.base ?? 1));
  }
  for (let i = 0; i < spins.length; i++) spins[i].rotation.y = time * 0.6;
  sky.mesh.position.copy(camera.position);

  festival.update(dt, time, quality.level, director.reduced, playback);
  const progress = sim.state === 'finish' ? 1 : sim.state === 'race' ? 1-sim.timeLeft/sim.duration : 0;
  daylight.update(progress,time,quality.level,director.reduced,adventure.glow);
  // 시간대마다 바뀌는 실제 해 방향으로 격자를 맞춰야 그림자 가장자리가 떨리지 않는다.
  sunward.subVectors(sun.position,sun.target.position);
  shadowX.crossVectors(sun.up,sunward).normalize();
  shadowY.crossVectors(sunward,shadowX).normalize();
  const texel = 120 / sun.shadow.mapSize.x;
  const sx = tmp.dot(shadowX), sy = tmp.dot(shadowY);
  tmp.addScaledVector(shadowX, Math.round(sx/texel)*texel-sx)
     .addScaledVector(shadowY, Math.round(sy/texel)*texel-sy);
  sun.target.position.copy(tmp);
  sun.position.copy(tmp).add(sunward);
  sun.target.updateMatrixWorld();
  skyLight.update(progress,quality.level,adventure.glow);
  prints.update(sim,time,quality.level,playback);
  const flow = playback ? null : director.flow;
  rush.update(players,quality.level,flow && flow.lengthSq() > 0, !!sim.typing);
  // 깃털과 얼음이 프레임 대부분을 채우면 블룸이 선수 얼굴까지 번진다.
  const special = adventure.active?.kind;
  post.bloom.strength = special === 'hero' ? .042 : special === 'miracle' ? .13 :
    special && special !== 'sprint' ? .18 : .5;
  post.render(time, sim.fever && sim.state === 'race' ? 1 : 0, playback ? 0 : director.rush, dt, flow,
    sky.uniforms.uSun.value, special === 'hero' ? 0 : sky.uniforms.uSunVis.value, 1-sky.uniforms.uSunVis.value);
}
frame();

window.__game = { prints, skyLight, adventure, daylight, THREE, scene, camera, renderer, sim, director, track, heightFn, post, runners, audio, get sleds() { return sleds; }, get room() { return room; }, get lobby() { return lobby; }, items, fx, ceremony, highlights, graphics:quality, get fps() { return quality.fps; }, get quality() { return quality.ratio; } };

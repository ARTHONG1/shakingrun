import * as THREE from 'three';
import { Runners } from './runners.js';
import { TeamSleds } from './sleds.js';
import { buildSnow } from './chaseSnow.js';
import { advance, contribution, jersey, nearby, newRace } from './chaseState.js';
import { playerMarker } from './miniRace.js';

// 점수 기준 거리는 그대로 두고, 카메라에 잡히는 상대 위치만 원근 압축한다.
function offset(delta) {
  return delta > 0 ? Math.min(22, 5 * Math.log1p(delta / 5)) : -2.2 * Math.tanh(-delta / 9);
}

export function createRace(container, fallback) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!context) throw Error('WebGL2 unavailable');
  canvas.dataset.renderer = '3d';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = new THREE.WebGLRenderer({ canvas, context });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48, 1, .1, 110);
  const sun = new THREE.DirectionalLight(0xffedd4, 2.1);
  sun.position.set(5, 9, 4);
  scene.add(sun, new THREE.HemisphereLight(0xfff8ff, 0xc7dfff, 1.95));
  const snow = buildSnow(scene);
  const runners = new Runners(9);
  runners.tags.visible = false;
  scene.add(runners.group);
  const markerMap = new THREE.CanvasTexture(playerMarker());
  markerMap.colorSpace = THREE.SRGBColorSpace;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerMap, depthTest: false, depthWrite: false, fog: false }));
  marker.center.set(.5, 0); marker.renderOrder = 100;
  scene.add(marker);
  const sim = {}, sleds = new TeamSleds(scene, sim);
  let frame, stopped = false, low = false, last = 0, time = 0;
  let view, roster, active = new Map(), athletes = [], sampleStart = 0, samples = 0;
  const lost = e => { e.preventDefault(); fallback(); };
  canvas.addEventListener('webglcontextlost', lost);
  container.append(canvas);

  function receive(next) {
    const { m, table, mine, name } = next;
    const reset = newRace(view, next);
    if (reset) { active.clear(); sampleStart = 0; }
    view = next;
    const old = new Map(athletes.map(p => [p.id, p]));
    const visible = nearby(table, active, low);
    const team = table.team;
    // 내 선수를 우선 선발하고, 팀원 수와 관계없이 최대 4 + 2 + 2명만 표현한다.
    const squads = visible.map(({ key, points, members, lane }) => {
      const row = active.get(key) ?? { key, y: 0, yaw: Math.PI };
      const own = lane === 0;
      const color = new THREE.Color(jersey(team, key, own));
      Object.assign(row, { teamIdx: key, points, color, lane, x: lane * (team ? 3.65 : 1.55) });
      const pullers = [...members].sort((a,b) => Number(b.id === mine.id) - Number(a.id === mine.id) || a.id - b.id);
      row.members = pullers.slice(0, own && !low ? 4 : 2).map(p => {
        const prev = !reset && old.get(p.id);
        const me = p.id === mine.id;
        const runner = prev || { phase: p.id % 6, y: 0, yaw: Math.PI, boost: 0, starTime: 0 };
        if (prev && m.st === 2 && (m.math || m.typing) && contribution(p) > prev.score) runner.boost = 1;
        if (prev && m.st === 2 && p.stars > prev.stars) runner.starTime = 1.8;
        return Object.assign(runner, { id: p.id, score: contribution(p), stars: p.stars, streak: p.streak,
          name: me ? name : team ? `${key+1}팀` : '★', color, skin: p.id % 6, pulling: team });
      });
      return row;
    });
    active = new Map(squads.map(s => [s.key, s]));
    Object.assign(sim, { teamMode: team, teamCount: m.teams, squads });
    athletes = squads.flatMap(s => s.members);
    const signature = athletes.map(p => `${p.id}:${p.color.getHex()}:${p.name}`).join('|');
    if (signature !== roster) { runners.setColors(athletes); roster = signature; }
    camera.position.set(0, team ? 5.6 : 3.3, team ? 9.7 : 6.4);
    camera.lookAt(0, team ? .1 : .25, team ? -5.8 : -4.8);
  }

  function draw(now, dt) {
    const { m } = view, { teamMode: team, squads } = sim;
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1, Math.sqrt((low ? 190000 : 450000) / (w*h)));
    const width = Math.floor(w * scale), height = Math.floor(h * scale);
    const zoom = THREE.MathUtils.clamp(width / height / (team ? .94 : .7), .62, 1);
    if (canvas.width !== width || canvas.height !== height || camera.zoom !== zoom) {
      gl.setSize(width, height, false);
      camera.zoom = zoom; camera.aspect = width / height; camera.updateProjectionMatrix();
    }
    time += dt;
    const racing = advance(view, squads, now, dt);
    const own = squads[0];
    for (const row of squads) {
      row.z = -offset(row.dist - own.dist);
      row.members.forEach((p,i) => {
        const pair = team && (i % 2 || i+1 < row.members.length);
        p.x = row.x + (pair ? (i % 2 ? .65 : -.65) : 0);
        p.z = row.z - (team ? 3.6 + Math.floor(i/2)*1.85 : 0);
        p.speed = row.speed;
        p.pose = racing ? 'run' : m.st === 1 ? 'ready' : m.st === 3 && row.points === view.table.rows[0].points ? 'win' : 'idle';
        if (racing) p.phase += (1.4 + Math.min(p.speed, 15)*.17) * Math.PI * dt;
        p.glow = p.boost = Math.max(0, p.boost - dt*.85);
        p.starTime = Math.max(0, p.starTime - dt);
      });
    }
    const me = own.members[0];
    marker.position.set(me.x, 2.4, me.z);
    const size = (team ? 1.05 : .57) / zoom;
    marker.scale.set(size, size*.875, 1);
    snow(own.dist, time, low);
    runners.update(athletes, time);
    sleds.update(dt, time);
    gl.render(scene, camera);
    if (!canvas.dataset.quality) canvas.dataset.quality = low ? 'low' : 'normal';
  }

  function loop(now) {
    if (stopped) return;
    frame = requestAnimationFrame(loop);
    if (!view || document.hidden || now - last > 1000) sampleStart = 0;
    if (!view || document.hidden) return;
    const race = view.m.st === 2 && now - view.at < 4000;
    const fps = race ? (low ? 18 : 30) : 10;
    if (now - last < 1000/fps - .5) return;
    const dt = Math.min(.1, (now-last)/1000);
    last = now;
    try {
      draw(now, dt);
      if (!race || !sampleStart) { sampleStart = race ? now : 0; samples = 0; return; }
      samples++;
      if (now - sampleStart >= 3000) {
        const rate = 1000 * samples / (now - sampleStart);
        sampleStart = 0;
        if (low && rate < 9) fallback();
        else if (!low && rate < 19) {
          low = true; canvas.dataset.quality = 'low'; receive(view);
        }
      }
    } catch { fallback(); }
  }
  frame = requestAnimationFrame(loop);
  function dispose() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    canvas.removeEventListener('webglcontextlost', lost);
    scene.traverse(mesh => {
      if (mesh.isInstancedMesh) mesh.dispose();
      mesh.geometry?.dispose();
      mesh.material?.dispose();
    });
    markerMap.dispose(); runners.atlas.tex.dispose();
    gl.dispose(); gl.forceContextLoss(); canvas.remove();
  }
  return { receive, dispose };
}

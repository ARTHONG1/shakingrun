import * as THREE from 'three';
import { createScene as avalanche } from './world/avalanche.js';
import { createScene as express } from './world/express.js';
import { createScene as whale } from './world/whale.js';
import { createScene as kingdom } from './world/kingdom.js';
import { createCelebration } from './world/celebration.js';
import { Achievements, showPlan, destination } from './showPlan.js';
import { adventureCue } from './audio.js';
import './adventure.css';

const makers = { avalanche, express, whale, kingdom, celebration:createCelebration };
const titles = {
  avalanche:['눈사태 대탈출','얼음 터널로!'], express:['크리스마스 특급','설원 위의 레이스'],
  whale:['별빛 고래','얼음 호수의 비밀'], kingdom:['얼음 왕국','눈사람들의 환영식'],
  miracle:['우리 반의 기적','함께 밝힌 황금 트리'], hero:['각성'],
};
const $ = id => document.getElementById(id);

export function createAdventure(ctx) {
  const {sim,scene,camera,quality,items,director:d,props,ground,override,round} = ctx;
  const menu = $('adventure'), goal = $('classGoal'), card = $('specialCaption');
  const options = Array.from(menu.options,o => o.value);
  let pref = override;
  try { pref ||= localStorage.getItem('sr_adventure'); } catch {}
  if (options.includes(pref)) menu.value = pref;
  menu.onchange = () => {
    try { localStorage.setItem('sr_adventure',menu.value); } catch {}
    if (!plan) return;
    if (active && makers[active.kind]) leave();
    schedule();
  };
  const cache = new Map(), hidden = new Map();
  const scenery = [props.group,...['festival','iceStandards','guideLights'].map(n => scene.getObjectByName(n))];
  const eye = new THREE.Vector3(), look = eye.clone(), frame = new THREE.Object3D();
  let active, plan, stats, played, nextHero, previous, tick, hush, miracle, localRound = 0;
  function schedule() {
    const kind = destination(menu.value,round() ?? localRound);
    plan = showPlan(sim.duration,items.on,kind);
  }
  function leave() {
    if (!active) return;
    if (active.world) active.world.root.visible = false;
    for (const [o,visible] of hidden) o.visible = visible;
    hidden.clear();
    if (d.shot === active.kind) {
      d.snap = true;
      d.shotTime = 99;
      d.finale = false;
    }
    active = null;
    card.hidden = true;
  }
  function begin(kind,p,start,end,reason) {
    const key = kind === 'hero' || kind === 'miracle' ? 'celebration' : kind;
    if (makers[key] && !cache.has(key)) cache.set(key,makers[key](ctx));
    const world = cache.get(key);
    active = {kind,p,start,end,world,u:0};
    d.cutTo(kind,true);
    d.coverage.cut([p],sim.teamMode);
    if (!world) return;
    world.root.visible = true;
    function hide(objects) {
      for (const o of objects) if (o) { hidden.set(o,o.visible); o.visible = false; }
    }
    if (kind !== 'hero') hide(scenery);
    if (kind === 'whale') hide(ground);
    const [name,tag] = titles[kind];
    card.dataset.kind = kind;
    card.firstElementChild.textContent = reason || tag;
    card.lastElementChild.textContent = reason ? `${p.name} · ${name}` : name;
    card.hidden = false;
    adventureCue(kind);
  }
  function update() {
    if (sim.state !== 'race') {
      leave();
      plan = null;
      if (sim.typing) stats = null;
      goal.hidden = true;
      if (sim.typing && card.lastElementChild.textContent) {
        card.firstElementChild.textContent = card.lastElementChild.textContent = '';
      }
      return;
    }
    const t = sim.stateTime;
    if (!plan || t < previous-.5) {
      leave();
      localRound++;
      schedule();
      stats = new Achievements(sim);
      tick = 0;
      played = hush = miracle = false;
      nextHero = 4.5;
    }
    previous = t;
    stats.update(sim);
    goal.hidden = !!sim.typing;
    if (!sim.typing) updateGoal();
    const count = Math.ceil(sim.timeLeft);
    if (count <= 5 && count > 0 && tick !== count) {
      tick = count;
      adventureCue('pulse');
    }
    if (!hush && sim.timeLeft <= .9) { hush = true; adventureCue('hush'); }
  }
  function updateGoal() {
    const unit = sim.math ? '문제' : '걸음';
    const text = `${stats.achieved ? '★ 목표 달성' : '우리 반'}  ${stats.total} / ${stats.goal}${unit}`;
    if (goal.textContent !== text) {
      goal.textContent = text;
      goal.style.setProperty('--progress',`${Math.min(100,100*stats.total/stats.goal)}%`);
      goal.classList.toggle('lit',!!stats.achieved);
    }
  }
  function choose(t) {
    const f = plan.feature, pick = () => d.coverage.select(sim)[0];
    if (sim.timeLeft <= 5) {
      if (sim.timeLeft > 3.6 && !d.reduced) {
        const lead = sim.teamMode ? sim.squads[0]?.members[0] : sim.sorted[0];
        if (lead) begin('sprint',lead,sim.duration-5,sim.duration-3.6);
      }
      return;
    }
    if (!played && f && t >= f.start && t < f.end && t-f.start < 1) {
      played = true;
      return begin(f.kind,pick(),f.start,f.end);
    }
    const free = plan.available(t);
    // 방금 바뀐 화면은 끊지 않는다.
    if (d.group.length && d.shotTime < 2.4) return;
    if (stats.achieved && !miracle && free >= 3 && t >= 4.5) {
      miracle = true;
      return begin('miracle',pick(),t,t+Math.min(4.5,free));
    }
    if (t < nextHero || free < 3.1) return;
    nextHero = t+.5;
    const candidates = sim.players.filter(p => stats.reason(sim,p));
    if (!candidates.length) return;
    const others = candidates.filter(p => p.rank > 1);
    const pool = others.length ? others : candidates;
    const [p] = d.coverage.select(sim,q => pool.includes(q));
    begin('hero',p,t,t+3,stats.reason(sim,p));
    stats.shown.add(p.id);
    nextHero = t+24;
  }
  function direct(dt) {
    if (!plan || !d.auto || d.hold || !sim.players.length) { leave(); return false; }
    const t = sim.stateTime;
    if (active && ((t >= active.end && plan.next(t) > .4) || t >= active.end+.6 || !sim.players.includes(active.p) || d.shot !== active.kind ||
        (sim.typing && active.kind === 'hero' && active.p.streak < 5) ||
        (active.kind === 'sprint' && d.reduced))) leave();
    if (!active) choose(t);
    if (!active) return false;
    const {kind,p,start,end,world} = active;
    const u = active.u = THREE.MathUtils.clamp((t-start)/(end-start),0,1);
    // 카메라와 세트를 같은 트랙 접평면에 두되, 실제 선수·썰매는 옮기지 않는다.
    const x = -p.lat, root = world?.root ?? frame;
    root.rotation.y = p.yaw;
    root.position.set(p.x-Math.cos(p.yaw)*x,p.y,p.z+Math.sin(p.yaw)*x);
    root.updateMatrixWorld(true);
    let fov;
    if (kind === 'sprint') {
      eye.set(x+(x < 0 ? 1 : -1)*6,1.45-.55*u,2.4-4.8*u);
      look.set(x,1.1,.55);
      fov = 40;
    } else {
      const args = [u,x,quality.level,d.reduced,eye,look];
      fov = kind === 'hero' || kind === 'miracle' ? world.update(kind,...args) : world.update(...args);
    }
    d.pos.copy(eye).applyMatrix4(root.matrixWorld);
    d.look.copy(look).applyMatrix4(root.matrixWorld);
    d.rush = d.roll = 0;
    d.flow.set(0,0);
    camera.position.copy(d.pos);
    camera.up.set(0,1,0);
    camera.lookAt(d.look);
    camera.fov = d.fov = Math.min(92,fov+Math.max(0,1.4-camera.aspect)*32);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    d.coverage.measure(sim,camera,sim.players,dt,d.featured);
    if (d.featured.length > 4) d.featured.length = 4;
    return true;
  }
  return {update,direct,get active(){return active;},get plan(){return plan;},get stats(){return stats;},
    get glow(){return active?.kind === 'miracle' ? Math.sin(active.u*Math.PI) : 0;}};
}

import './broadcast.css';
const $ = id => document.getElementById(id);
const saved = key => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

export function broadcast(sim, director, hud, quality, resize) {
  const panel = $('broadcast'), graphics = $('graphics'), calm = $('calm'), watch = $('watch');
  const names = $('focusNames'), info = $('graphicsInfo');
  const preference = saved('sr_calm');
  calm.checked = preference === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : preference === 'true';
  director.reduced = calm.checked;
  calm.onchange = () => {
    director.reduced = calm.checked;
    save('sr_calm', calm.checked);
  };
  if (saved('sr_graphics') === 'stable') graphics.value = 'stable';
  quality.setStable(graphics.value === 'stable');
  graphics.onchange = () => {
    quality.setStable(graphics.value === 'stable');
    save('sr_graphics', graphics.value);
    resize();
  };
  document.addEventListener('pointerdown', e => { if (!panel.contains(e.target)) panel.open = false; });
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { panel.open = false; panel.querySelector('summary').focus(); }
  });
  hud.onWatch = target => {
    if (sim.state !== 'race' || !target) return;
    director.watch(target);
    panel.open = false;
  };
  watch.onchange = () => {
    hud.onWatch(sim.players.find(p => String(p.id) === watch.value));
    watch.value = '';
  };
  let version, previous, lastLevel, lastFps;
  return () => {
    if (version !== sim.rosterVersion) {
      version = sim.rosterVersion;
      watch.length = 1;
      for (const p of sim.players) {
        const prefix = sim.teamMode ? sim.squads.find(t => t.teamIdx === p.teamIdx).name + ' · ' : '';
        watch.add(new Option(prefix + p.name, p.id));
      }
      previous = null;
    }
    if (watch.disabled !== (sim.state !== 'race')) watch.disabled = sim.state !== 'race';
    if (lastLevel !== quality.level || lastFps !== quality.fps) {
      lastLevel = quality.level; lastFps = quality.fps;
      info.textContent = `현재 ${quality.label} · ${Math.round(quality.fps)} fps`;
    }
    const group = sim.state === 'race' ? director.featured : null;
    // 감독은 같은 배열을 매 프레임 다시 채운다. 구성이 달라질 때만 자막을 갱신한다.
    if (!group && previous === null && names.hidden) return;
    if (group && previous?.length === group.length && group.every((p,i) => p === previous[i])) return;
    previous = group ? group.slice() : null;
    names.hidden = !group?.length;
    if (names.hidden) return;
    const team = sim.teamMode && group.every(p => p.teamIdx === group[0].teamIdx)
      ? sim.squads.find(t => t.teamIdx === group[0].teamIdx)?.name : '';
    names.dataset.team = team || '지금 화면';
    names.textContent = group.map(p => p.name).join('  ·  ');
  };
}

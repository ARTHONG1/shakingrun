import { MathUtils } from 'three';
import { typingScore } from './awards.js';
import './movie.css';

export function makeTitles(hud, skip) {
  const view = document.createElement('section');
  view.id = 'movie'; view.hidden = true;
  view.innerHTML = `
    <div class="prologue"><span>설원 그랑프리</span><b>오늘의 명장면</b></div>
    <div class="reprise"><i>◀◀</i> 다시보기 <span></span><div></div></div>
    <div class="title" role="status">
      <div class="laurel"><svg viewBox="0 0 300 140" fill="currentColor" aria-hidden="true">
        <path id="wing" d="M0 50L93 76L105 91L40 73ZM35 80L102 97L115 109L62 97ZM68 104L112 115L129 126L90 118Z"/>
        <use href="#wing" transform="translate(300) scale(-1 1)"/>
        <path d="M150 0L154 10L165 14L154 17L150 28L146 17L135 14L146 10Z"/>
        <path d="M118 14H22L115 16L135 36ZM182 14H278L185 16L165 36Z" opacity=".6"/>
      </svg><b></b><small>위</small></div>
      <span class="tie"></span><strong></strong><em></em>
    </div>
    <div class="veil"></div><button type="button" id="skipCeremony">결과 바로 보기 »</button>`;
  const find = sel => view.querySelector(sel);
  const veil = find('.veil'), title = find('.title'), name = find('strong'), progress = find('.reprise div');
  const key = e => { if (!view.hidden && e.key === 'Escape' && !document.fullscreenElement && !document.webkitFullscreenElement) skip(); };
  find('button').onclick = skip;
  addEventListener('keydown',key);
  hud.append(view);
  function enter(phase, clip) {
    hud.classList.toggle('cinema',phase !== 'finale');
    view.hidden = false; title.hidden = true;
    view.dataset.phase = phase;
    find('.reprise span').textContent = clip?.kind || '';
    name.textContent = find('.tie').textContent = find('.laurel b').textContent = find('em').textContent = '';
  }
  function reveal(group, sim, calm) {
    const {entries,rank} = group;
    const tied = entries.length > 1, team = sim.teamMode;
    const pts = Math.floor(entries[0].localSteps) + (!team && sim.math ? entries[0].stars || 0 : 0);
    view.dataset.rank = rank;
    find('.laurel b').textContent = rank;
    find('.tie').textContent = tied ? `공동 ${rank}위` : '';
    name.textContent = entries.length <= 3 ? entries.map(e=>e.name).join(' · ') : `${entries.length}${team ? '팀' : '명'} 공동 수상`;
    name.style.fontSize = `calc(${Math.min(1,5/Array.from(name.textContent).length)} * var(--name))`;
    find('em').textContent = sim.typing ? `${team ? '팀 합계  ' : ''}${typingScore(entries[0].localSteps)}` :
      `${team ? '팀 합계  ' : ''}${pts.toLocaleString('ko-KR')}${sim.math ? '점' : '회'}`;
    view.classList.toggle('calm',calm);
    title.hidden = false;
  }
  function animate(phase,u,calm) {
    if (phase === 'replay') progress.style.transform = `scaleX(${u})`;
    const out = MathUtils.smoothstep(u,.92,1), fade = 1-MathUtils.smoothstep(u,0,.14);
    veil.style.opacity = calm || phase === 'finale' ? 0 : Math.max(out, phase === 'intro' ? 0 : fade) * .77;
  }
  function hide() {
    view.hidden = true; hud.classList.remove('cinema');
    name.textContent = find('.tie').textContent = find('.laurel b').textContent = find('em').textContent = find('.reprise span').textContent = '';
    delete view.dataset.rank;
  }
  function dispose() { removeEventListener('keydown',key); view.remove(); }
  return { enter, reveal, animate, hide, dispose };
}

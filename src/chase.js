import { standings } from './chaseState.js';
import { METERS_PER_ANSWER } from './mathMove.js';
import { TEAM_COLORS } from './net/proto.js';

const $ = id => document.getElementById(id);
function text(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}

// 영상 전송이나 별도 게임 연결 없이, 이미 채점에 쓰는 방송을 받아 그린다.
export function chaseView(read, store) {
  const wide = matchMedia('(min-width: 960px) and (min-height: 560px) and (orientation: landscape)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const panel = $('chase'), toggle = $('bChase'), scene = $('chaseScene');
  let hidden = read('sr_chase') === 'off', failed = false, request = 0, loading = false;
  let latest, renderer;

  function close() {
    request++; loading = false;
    renderer?.dispose(); renderer = null;
    scene.replaceChildren();
  }
  function fallback() {
    failed = true;
    close(); refresh();
  }
  async function open() {
    const token = ++request;
    loading = true;
    try {
      const { createRace } = await import('./chase3d.js');
      if (token !== request) return;
      renderer = createRace(scene, fallback);
      renderer.receive(latest);
      loading = false;
    } catch {
      if (token === request) fallback();
    }
  }
  function refresh() {
    toggle.hidden = !latest || !wide.matches;
    panel.hidden = toggle.hidden || hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    text('bChase', panel.hidden ? '경주 보기' : '경주 숨기기');
    if (panel.hidden) { close(); return; }

    const { m, mine, name } = latest;
    const { team, own, rows, rank, tied, gap } = latest.table = standings(m, mine);
    panel.style.setProperty('--jersey', team ? TEAM_COLORS[own.key] : '#ff4b5c');
    text('chaseName', team ? `${own.key+1}팀 · ${name}` : name);
    text('chaseRank', m.st < 2 ? '출발 준비' : `${tied ? '공동 ' : ''}${rank}등`);
    text('chaseScore', `${team ? '팀 ' : ''}${own.points}점`);
    text('chaseGap', m.st < 2 ? `${rows.length}${team ? '팀' : '명'} 참가` :
      gap ? `선두까지 ${gap * METERS_PER_ANSWER}m` : tied ? '공동 선두' : '선두');
    const simple = reduced.matches || failed;
    $('chaseSimple').hidden = !simple;
    text('chaseMode', simple ? '간단 보기' : team ? '우리 팀 썰매' : '내 선수');
    if (simple) {
      if (renderer || loading) close();
      const leaders = rows.slice(0, 3);
      if (!leaders.includes(own)) leaders.push(own);
      text('chaseSimple', leaders.map(r => {
        const label = team ? `${r.key+1}팀` : r === own ? '나' : '선수';
        const place = 1 + rows.filter(other => other.points > r.points).length;
        return `${r === own ? '▶ ' : ''}${place}등   ${label}   ${r.points}점`;
      }).join('\n'));
    } else if (renderer) {
      try { renderer.receive(latest); } catch { fallback(); }
    } else if (!loading) open();
  }
  toggle.onclick = () => { hidden = !hidden; store('sr_chase', hidden ? 'off' : null); refresh(); };
  wide.addEventListener('change', refresh);
  reduced.addEventListener('change', refresh);
  return {
    receive(m, mine, name) {
      latest = mine ? { m, mine, name, at: performance.now() } : null;
      if (wide.matches || !toggle.hidden) refresh();
    },
    reset() { latest = null; refresh(); },
  };
}

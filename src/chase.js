import { jersey, standings } from './chaseState.js';
import { createMiniRace } from './miniRace.js';

const $ = id => document.getElementById(id);
function text(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}

// 학생은 이미 채점에 쓰는 방송으로 달린다. 이전 '경주 숨기기' 설정은 읽지 않는다.
export function chaseView() {
  const wide = matchMedia('(min-width: 960px) and (min-height: 560px) and (orientation: landscape)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const panel = $('chase'), toggle = $('bChase'), scene = $('chaseScene'), simple = $('chaseSimple');
  let compact = false, request = 0, loading = false;
  let latest, renderer, mini;

  function close() {
    request++; loading = false;
    renderer?.dispose(); renderer = null;
    scene.replaceChildren();
  }
  function fallback() {
    compact = true;
    close(); refresh();
  }
  async function open() {
    const token = ++request;
    loading = true;
    try {
      const { createRace } = await import('./chase3d.js');
      if (token !== request) return;
      renderer = createRace(scene, fallback);
      loading = false;
      refresh();
    } catch {
      if (token === request) fallback();
    }
  }
  function refresh() {
    const large = !!latest && wide.matches;
    panel.hidden = !latest;
    document.body.classList.toggle('racingView', !!latest);
    document.body.classList.toggle('wideRace', large);
    const wants3D = large && !reduced.matches && !compact;
    toggle.hidden = !large || reduced.matches;
    toggle.setAttribute('aria-expanded', String(wants3D));
    text('bChase', wants3D ? '간단 보기' : '3D 보기');
    if (!wants3D && (renderer || loading)) close();
    if (!latest || renderer) {
      mini?.dispose(); mini = null;
    }
    scene.hidden = !renderer;
    simple.hidden = !latest || !!renderer;
    if (!latest) {
      for (const id of ['chaseName','chaseRank','chaseScore','chaseGap','chaseMode']) text(id, '');
      return;
    }

    const { m, name, table } = latest;
    const { team, own, rows, rank, tied, gap } = table;
    const unit = m.math || m.typing ? '점' : '걸음';
    panel.style.setProperty('--jersey', jersey(team, own.key, true));
    text('chaseName', team ? `${own.key+1}팀 · ${name}` : name);
    text('chaseRank', m.st < 2 ? '출발 준비' : `${tied ? '공동 ' : ''}${rank}등`);
    text('chaseScore', `${team ? '팀 ' : ''}${own.points}${unit}`);
    text('chaseGap', m.st < 2 ? `${rows.length}${team ? '팀' : '명'} 참가` :
      gap ? `선두까지 ${gap}${unit}` : tied ? '공동 선두' : '선두');
    text('chaseMode', team ? '우리 팀 썰매' : '내 선수');
    if (renderer) {
      try { renderer.receive(latest); } catch { fallback(); }
    } else {
      // 큰 화면도 비동기 모듈이 준비될 때까지 먼저 경주를 보여 준다.
      mini ??= createMiniRace(simple, reduced.matches);
      mini.receive(latest);
      if (wants3D && !loading) open();
    }
  }
  toggle.onpointerdown = e => e.preventDefault(); // 시점 변경으로 타자 입력창의 포커스를 빼앗지 않는다.
  toggle.onclick = () => { compact = !compact; refresh(); };
  wide.addEventListener('change', refresh);
  reduced.addEventListener('change', () => {
    mini?.dispose(); mini = null;
    refresh();
  });
  return {
    receive(m, mine, name) {
      latest = mine ? { m, mine, name, at: performance.now(), table: standings(m, mine) } : null;
      refresh();
    },
    reset() { latest = null; refresh(); },
  };
}

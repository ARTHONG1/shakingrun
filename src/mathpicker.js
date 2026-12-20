import { TOPICS } from './math.js';
import './mathpicker.css';

const $ = id => document.getElementById(id);
const LEVELS = ['쉬움', '보통', '도전'];
const TABLES = [2, 3, 4, 5, 6, 7, 8, 9];

export function mathLabel(config) {
  const { grade, topics, tables, level, duration } = config;
  const selected = TOPICS.filter(t => topics.includes(t.id));
  const [first] = selected;
  const range = selected.length === 1 ? `${first.group} · ${first.label}` : `${topics.length}개 유형`;
  const dan = selected.some(t => t.tables) && tables.length < TABLES.length ? ` (${tables.join('·')}단)` : '';
  return `${grade}학년 · ${range}${dan} · ${LEVELS[level]} · ${duration / 60}분`;
}

// 초대 전까지는 방 설정과 별개인 초안이다. 뒤로 갔다 와도 고른 단과 유형을 유지한다.
export function setupMath(config, teams, confirm) {
  let grade = config?.grade ?? 1, level = config?.level ?? 1, duration = config?.duration ?? 60;
  let team = !!config && teams > 1;
  const topics = new Set(config?.topics);
  // 특정 단을 지정하지 않으면 모든 단을 섞는다. 첫 클릭으로 한 단만 바로 연습할 수 있다.
  const tables = new Set(config?.tables.length === TABLES.length ? [] : config?.tables);
  const teamCount = $('mathTeams');
  teamCount.replaceChildren(...Array.from($('lbTeams').options, o => o.cloneNode(true)));
  if (team) teamCount.value = String(teams);

  function button(parent, key, value, label, click) {
    const b = document.createElement('button');
    b.dataset[key] = value;
    b.textContent = label;
    b.onclick = () => { click(); update(); };
    parent.append(b);
    return b;
  }
  const pressed = (b, on) => b.setAttribute('aria-pressed', String(on));
  function toggle(set, ids) {
    const all = ids.every(id => set.has(id));
    for (const id of ids) all ? set.delete(id) : set.add(id);
  }

  let range, groups;
  function showGrade(g) {
    if (range && grade === g) return;
    grade = g;
    range = TOPICS.filter(t => t.grade === grade);
    groups = new Map();
    const list = $('mathGroups');
    list.replaceChildren();
    for (const t of range) {
      if (!groups.has(t.group)) {
        const row = document.createElement('div'), ids = [];
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', t.group);
        const head = button(row, 'group', t.group, t.group, () => toggle(topics, ids));
        head.setAttribute('aria-label', `${t.group} 묶음 선택`);
        const cards = document.createElement('div');
        row.append(cards);
        list.append(row);
        groups.set(t.group, { head, cards, ids });
      }
      const { cards, ids } = groups.get(t.group);
      ids.push(t.id);
      const b = button(cards, 'topic', t.id, t.label, () => toggle(topics, [t.id]));
      const example = document.createElement('small');
      example.id = `mathExample${t.id}`;
      example.textContent = t.example;
      b.setAttribute('aria-label', t.label);
      b.setAttribute('aria-describedby', example.id);
      b.append(example);
    }
    list.scrollTop = 0;
  }

  for (let g = 1; g <= 6; g++) button($('mathGrades'), 'grade', g, `${g}학년`, () => showGrade(g));
  LEVELS.forEach((name, i) => button($('mathLevels'), 'level', i, name, () => level = i));
  for (const d of [60, 180, 300]) button($('mathTimes'), 'duration', d, `${d / 60}분`, () => duration = d);
  for (const n of TABLES) button($('mathTables'), 'table', n, `${n}단`, () => toggle(tables, [n]));
  $('mathSolo').onclick = () => { team = false; update(); };
  $('mathTeam').onclick = () => { team = true; update(); };
  $('mathAll').onclick = () => { toggle(topics, range.map(t => t.id)); update(); };
  $('mathAllTables').onclick = () => { tables.clear(); update(); };

  function selection() {
    const chosen = range.filter(t => topics.has(t.id));
    const specific = chosen.some(t => t.tables) && tables.size > 0;
    return { grade, topics: chosen.map(t => t.id), tables: TABLES.filter(n => !specific || tables.has(n)), level, duration };
  }
  function update() {
    const draft = selection();
    const count = draft.topics.length;
    for (const b of $('mathGrades').children) pressed(b, +b.dataset.grade === grade);
    for (const b of $('mathLevels').children) pressed(b, +b.dataset.level === level);
    for (const b of $('mathTimes').children) pressed(b, +b.dataset.duration === duration);
    pressed($('mathSolo'), !team);
    pressed($('mathTeam'), team);
    teamCount.hidden = !team;
    pressed($('mathAll'), count === range.length);
    for (const { head, cards, ids } of groups.values()) {
      const n = ids.filter(id => topics.has(id)).length;
      pressed(head, n === ids.length ? true : n ? 'mixed' : false);
      for (const b of cards.children) pressed(b, topics.has(+b.dataset.topic));
    }
    $('mathTableOptions').hidden = !range.some(t => t.tables && topics.has(t.id));
    pressed($('mathAllTables'), draft.tables.length === TABLES.length);
    for (const b of $('mathTables').children) pressed(b, tables.has(+b.dataset.table));
    $('mathConfirm').disabled = !count;
    $('mathStatus').textContent = count ? mathLabel(draft) : `${grade}학년 문제 유형을 골라 주세요.`;
  }
  $('mathConfirm').onclick = () => {
    const draft = selection();
    if (draft.topics.length) confirm(team ? +teamCount.value : 1, draft);
  };
  showGrade(grade);
  update();
}

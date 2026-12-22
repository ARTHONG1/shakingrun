import { moveMath, moveTyping } from './mathMove.js';
import { TEAM_COLORS } from './net/proto.js';

// score에는 아이템 효과와 황금별이 이미 들어 있다. 이전 방송만 raw로 복원한다.
export const contribution = p => p.score ?? (p.raw + (p.stars ?? 0));
export const jersey = (team, key, own) => TEAM_COLORS[team ? key : own ? 1 : [0,2,3,4,5,6][key % 6]];

// 경기의 기준은 교사 방송. 근처 선수만 그려도 순위와 팀 합산에는 전원이 포함된다.
export function standings(m, mine) {
  const team = m.teams > 1;
  const entries = new Map();
  for (const p of m.list) {
    const key = team ? p.team : p.id;
    if (!entries.has(key)) entries.set(key, { key, points: 0, members: [] });
    const entry = entries.get(key);
    entry.points += contribution(p);
    entry.members.push(p);
  }
  const rows = [...entries.values()].sort((a,b) => b.points - a.points || a.key - b.key);
  const own = entries.get(team ? mine.team : mine.id);
  const rank = 1 + rows.filter(r => r.points > own.points).length;
  const tied = rows.some(r => r !== own && r.points === own.points);
  const gap = rows[0].points - own.points;
  return { team, rows, own, rank, tied, gap };
}

// 내 레인은 가운데 유지. 점수가 바뀔 때마다 레인까지 뒤집히지 않도록 기존 자리를 우선한다.
export function nearby({ rows, own, team }, previous, low, limit = team ? (low ? 2 : 3) : (low ? 5 : 9)) {
  const around = rows.filter(r => r !== own).sort((a,b) => Math.abs(a.points-own.points) - Math.abs(b.points-own.points));
  const visible = [own, ...around.slice(0, limit-1)];
  const lanes = new Set(Array.from({length:limit-1}, (_,i) => (i%2 ? 1 : -1)*Math.ceil((i+1)/2)));
  own.lane = 0;
  for (const r of visible.slice(1)) {
    const old = previous.get(r.key)?.lane;
    r.lane = lanes.delete(old) ? old : null;
  }
  for (const r of visible.slice(1)) if (!r.lane) {
    r.lane = lanes.values().next().value;
    lanes.delete(r.lane);
  }
  return visible.sort((a,b) => Math.abs(a.lane)-Math.abs(b.lane) || a.lane-b.lane);
}

export function newRace(prev, next) {
  return !prev || prev.m.round !== next.m.round || prev.m.st > next.m.st ||
    prev.m.teams !== next.m.teams || prev.mine.team !== next.mine.team ||
    prev.mine.id !== next.mine.id || next.at - prev.at > 4000;
}

// 두 시점 모두 같은 거리로 전진한다. 인원 보정은 타자·흔들기에서만, 전 팀에 똑같이 적용한다.
export function advance(view, rows, now, dt, reduced = false) {
  const { m, at, table } = view;
  const age = reduced ? 0 : Math.max(0, (now - at) / 1000);
  const racing = m.st === 2 && age < 4 && age < m.tleft;
  const snap = reduced || m.st !== 2;
  const elapsed = m.st < 2 ? 0 : Math.min(m.duration, m.duration - m.tleft + Math.min(age, 4));
  const scale = table.team ? table.rows.length / m.list.length : 1;
  for (const row of rows) {
    row.elapsed = Math.max(row.elapsed ?? 0, elapsed);
    if (m.math) moveMath(row, row.points, dt, snap, row.elapsed, racing, table.team);
    else if (m.typing) moveTyping(row, row.points * scale, dt, snap, row.elapsed, racing);
    else {
      // 흔들기는 기본 달리기 없이 실제 걸음이 쌓일 때만 움직인다.
      const target = row.points * scale * 2.1;
      if (snap || row.dist == null) row.dist = target;
      const delta = (target - row.dist) * (1 - Math.exp(-4 * dt));
      row.dist += delta;
      row.speed = dt > 0 ? Math.max(0, delta / dt) : 0;
    }
  }
  return racing;
}

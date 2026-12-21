// 경기의 기준은 교사 방송. 근처 선수만 그려도 순위와 팀 합산에는 전원이 포함된다.
export function standings(m, mine) {
  const team = m.teams > 1;
  const entries = new Map();
  for (const p of m.list) {
    const key = team ? p.team : p.id;
    if (!entries.has(key)) entries.set(key, { key, points: 0, members: [] });
    const entry = entries.get(key);
    entry.points += p.raw + (p.stars ?? 0);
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
export function nearby({ rows, own, team }, previous, low) {
  const limit = team ? (low ? 2 : 3) : (low ? 5 : 9);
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

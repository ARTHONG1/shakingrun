// 최대 40명일 때 서로 다른 두 팀 평균은 최소 1/(20×20)점 차. 표시에서만 반올림한다.
export const typingScore = points => `${Math.round(points * 1000) / 1000}점`;

export function typingGap(sim) {
  const [first, second] = sim.teamMode ? sim.squads : sim.sorted;
  if (!second) return first ? typingScore(first.localSteps) : '';
  const diff = first.localSteps - second.localSteps;
  return diff ? `${sim.teamMode ? '평균 ' : ''}${typingScore(diff)} 차` : '공동 1위';
}

// 시상용 좌표만 계산한다. 선수 배열의 인덱스는 Runners의 옷·얼굴·이름과 일치해야 한다.
export function awardLayout(sim) {
  const { players, teamMode } = sim;
  const list = teamMode ? sim.squads : sim.finalRanking || players;
  const points = p => sim.typing ? p.localSteps : Math.floor(p.localSteps) + (!teamMode && sim.math ? p.stars || 0 : 0);
  const entries = list.map(p => ({ p, points: points(p) })).sort((a, b) => b.points - a.points);
  const photo = !sim.typing && !entries[0]?.points;
  const byRank = new Map(), ranks = new Map();
  let rank = 0;
  entries.forEach(({ p, points }, i) => {
    // 공동 1위 두 명 다음은 3위. 전원이 0점이면 순위 없는 하나의 무대.
    if (!photo && entries[i - 1]?.points !== points) rank = i + 1;
    if (!byRank.has(rank)) byRank.set(rank, []);
    byRank.get(rank).push(p);
    for (const member of teamMode ? p.members : [p]) ranks.set(member, rank);
  });
  const cast = players.map(p => ({ name: p.name, team: p.team, color: p.color, rank: ranks.get(p) ?? 4,
    phase: p.phase || 0, pose: 'win', yaw: 0, speed: 0, x: 0, y: 0, z: 0 }));
  const groups = [];
  let width = 0, depth = 0;
  // 타자 대결은 우승자만 단상에 서고 나머지는 실제 등수를 유지한 채 응원석에 선다.
  for (const rank of sim.typing ? [1] : [2, 1, 3, 0]) {
    const members = cast.filter(p => p.rank === rank);
    if (!members.length) continue;
    const cols = Math.min(members.length, Math.ceil(Math.sqrt(members.length * 2.5)));
    const rows = Math.ceil(members.length / cols);
    const w = Math.max(2.58, cols * 1.42 + .55), d = 2.08 + (rows - 1) * 2.62;
    const group = { rank, entries: byRank.get(rank), members, x: width + w / 2, w, d, h: [1.1, 2.05, 1.49, 1][rank] };
    members.forEach((p, i) => {
      const row = Math.floor(i / cols), n = Math.min(cols, members.length - row * cols);
      p.x = (i % cols - (n - 1) / 2) * 1.42;
      p.z = -row * 2.62;
    });
    width += w + .12;
    depth = Math.max(depth, d);
    groups.push(group);
  }
  width = Math.max(0, width - .12);
  for (const g of groups) {
    g.x -= width / 2;
    for (const p of g.members) p.x += g.x;
  }
  const fans = cast.filter(p => p.rank > (sim.typing ? 1 : 3)), terraces = [];
  const cols = Math.max(8, Math.ceil(Math.sqrt(fans.length * 3.7)));
  for (let i = 0; i < fans.length; i += cols) {
    const row = terraces.length, members = fans.slice(i, i + cols);
    const z = -depth - 2.4 - row * 1.45, h = 1.62 + row * .76;
    members.forEach((p, j) => {
      p.x = (j - (members.length - 1) / 2) * 1.11;
      p.y = h; p.z = z;
    });
    terraces.push({ members, z, h, w: members.length * 1.11 + .45 });
  }
  return { photo, cast, groups, terraces, width, depth };
}

// 순위·점수와 독립된 칭찬. 동률은 전부 포함하고, 복구 전 자료를 추측하지 않는다.
export function honors(sim, room) {
  const results = [];
  const add = (title, list) => {
    if (list.length && results.length < 2) results.push({title, names:list.map(p => p.name)});
  };
  if (sim.typing) {
    const best = Math.max(0, ...sim.players.map(p => p.best ?? 0));
    if (best) add(`최장 연속 성공 · ${best}연속`, sim.players.filter(p => p.best === best));
    return results;
  }
  if (sim.teamMode) add('한마음상', sim.squads.filter(q => q.members.length && q.members.every(p => p.localSteps >= 1)));
  if (sim.math && room && sim.players.length) {
    const quiz = p => room.players.get(p.id)?.quiz;
    if (sim.players.every(p => Number.isInteger(quiz(p)?.retries))) {
      add('다시 도전상', sim.players.filter(p => quiz(p).retries > 0));
    }
    if (sim.players.every(p => Number.isInteger(quiz(p)?.best))) {
      const best = Math.max(...sim.players.map(p => quiz(p).best));
      if (best >= 3) add(`집중력상 · ${best}연속`, sim.players.filter(p => quiz(p).best === best));
    }
  }
  return results;
}

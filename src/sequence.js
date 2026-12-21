export const SETTLE = 2.2;
export function compose(plan, highlights, sim, reduced) {
  const groups = plan.groups.filter(g=>g.rank).sort((a,b)=>b.rank-a.rank);
  const clips = reduced || !groups.length ? [] : highlights.clips(groups,sim);
  const scale = (sim.math?.duration ?? sim.duration) <= 30 ? .43 : 1;
  const cuts = [];
  let start = SETTLE;
  function push(phase, length, group, clip) {
    const end = start + length;
    cuts.push({phase, start, end, group, clip}); start = end;
  }
  groups.forEach((g,i)=>{
    const clip = clips[i];
    if (clip && g.entries.length === 1) push('replay', [0,2.6,1.8,1.6][g.rank]*scale, g, clip);
    push('hero', reduced ? 1.8 : (g.rank === 1 ? 3.4 : 2.2)*scale, g);
  });
  if (!reduced && groups.length) push('finale',2*scale);
  return cuts;
}

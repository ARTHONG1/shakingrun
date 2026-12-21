import { Vector3, MathUtils } from 'three';

const ease = MathUtils.smoothstep;
const look = new Vector3();

// 방향은 컷을 시작할 때 한 번만 고른다. 중간에 다른 선수가 지나가도 좌우가 뒤집히지 않는다.
function offset(rank, u, team) {
  if (team) return 1.76 - .96 * u;
  if (rank === 3) return 1.46 - .84 * u;
  if (rank === 2) return 2.12 - 1.64 * u;
  return .44 * (1 - u) - .12 * u;
}
function clearance(clip, rank, team, side) {
  let cost = 0;
  for (const u of [.15, .5, .85, 1]) {
    const {players} = clip.sample(u * clip.duration), p = players[clip.focus];
    const a = p.yaw + side * offset(rank, u, team), x = Math.sin(a), z = Math.cos(a);
    for (const other of players) {
      if (other === p) continue;
      const dx = other.x - p.x, dz = other.z - p.z, ahead = x * dx + z * dz;
      if (ahead > 0 && ahead < (team ? 8 : 4.5)) cost += Math.max(0, 1.15 - Math.abs(z * dx - x * dz));
    }
  }
  return cost;
}
function aim(camera, sim, p, yaw, radius, height, target, fov) {
  const x = p.x + radius * Math.sin(yaw), z = p.z + radius * Math.cos(yaw);
  camera.position.set(x, Math.max(p.y + height, sim.heightFn(x,z) + .32), z);
  camera.up.set(0,1,0);
  camera.fov = fov;
  camera.lookAt(look.set(p.x,p.y + target,p.z));
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

export function aerial(camera, sim, u, time) {
  const p = sim.players[Math.floor(sim.players.length / 2)];
  aim(camera, sim, p, p.yaw + 2.65 + u * .26, 24, 20 + 8 * u, 2, 52);
  return { players:sim.players, squads:sim.squads, time, look };
}

export function follow(camera, sim, cut, u) {
  const {group, clip} = cut, rank = group.rank, team = sim.teamMode;
  cut.side ??= clearance(clip, rank, team, 1) < clearance(clip, rank, team, -1) ? 1 : -1;
  // 원본 시간 안에서만 이동한다. 막판 보폭을 늘려 부츠가 착지하는 무대로 연결.
  const frame = clip.sample(clip.duration * (u + .64*u*(1-u)));
  const p = frame.players[clip.focus], slide = ease(u,0,1), boot = ease(u,.72,1);
  const yaw = p.yaw + cut.side * offset(rank, slide, team);
  if (team) {
    const sled = frame.squads.find(s => s.members.includes(p));
    const k = .6 * (1-slide);
    const center = sled ? {x:p.x+(sled.x-p.x)*k, y:p.y+(sled.y-p.y)*k, z:p.z+(sled.z-p.z)*k} : p;
    aim(camera, sim, center, yaw, 10-5.7*slide, 4-3.2*slide, 1, 46-8*slide);
  } else {
    const high = rank === 2 ? 2.12 : rank === 1 ? .76 : 1.16;
    aim(camera, sim, p, yaw, 4.95 - 1.68*slide, high + (.42-high)*slide, 1.14-.77*boot, 39-5*slide-9*boot);
  }
  frame.look = look;
  return frame;
}

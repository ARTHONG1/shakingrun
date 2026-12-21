import { damp } from './noise.js';

export const METERS_PER_ANSWER = 20;
export const MATH_PACE = 3.6; // 모두 같은 기본 달리기(m/s). 순위와 무관하다.

export function moveMath(obj, points, dt, snap, elapsed, racing, teamMode) {
  const target = points * METERS_PER_ANSWER;
  if (snap || obj.gain == null) { obj.gain = target; obj.vel = 0; }
  const gap = Math.max(0, target - obj.gain);
  const want = teamMode ? gap * 2.4 : Math.min(65, gap * 3.2);
  obj.vel += (want - obj.vel) * damp(teamMode ? 5 : 7, dt);
  obj.gain = Math.min(target, obj.gain + obj.vel * dt);
  obj.dist = elapsed * MATH_PACE + obj.gain - (obj.row ?? 0) * 2.2;
  obj.speed = (racing ? MATH_PACE : 0) + obj.vel;
}

// 타자는 확정 글자를 지우면 점수가 줄어든다. 앞·뒤 모두 보간하고, 연속 성공은 거리에 넣지 않는다.
export function moveTyping(obj, points, dt, snap, elapsed, racing) {
  const target = points * 3;
  if (snap || obj.gain == null) obj.gain = target;
  const delta = Math.min(40 * dt, Math.max(-24 * dt, (target - obj.gain) * damp(5, dt)));
  obj.gain += delta;
  obj.dist = elapsed * MATH_PACE + obj.gain - (obj.row ?? 0) * 2.2;
  obj.vel = dt > 0 ? delta / dt : 0;
  obj.speed = Math.max(0, (racing ? MATH_PACE : 0) + obj.vel);
}

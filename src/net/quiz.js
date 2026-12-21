// 학생별로 최근 문제와 오답 복습 순서만 유지한다. 저장 후에도 같은 시드로 같은 네 보기를 복원한다.
import { question } from '../math.js';

export function startQuiz(id) {
  const seed = ((Math.random() * 4294967296) ^ Math.imul(id, 2654435761)) >>> 0;
  return { seq:0, seed, streak:0, best:0, retries:0, stars:0, until:0, recent:[], missed:[], review:false };
}

export function grade(config, q, choice, now) {
  const current = question(config,q.seed);
  const ok = choice === current.correct;
  if (!ok) q.missed.push({ due:q.seq+4, seed:q.seed });
  q.streak = ok ? q.streak+1 : 0;
  // 교사 기기에서만 저장한다. 구버전에서 복구한 불완전 기록은 특별상에서 제외한다.
  if (Number.isInteger(q.best)) q.best = Math.max(q.best, q.streak);
  if (ok && q.review && Number.isInteger(q.retries)) q.retries++;
  if (ok && q.streak % 3 === 0) q.stars = (q.stars ?? 0) + 1;
  q.until = now + (ok ? 400 : 2000);
  q.recent.push(current.prompt);
  if (q.recent.length > 3) q.recent.shift();
  q.seq++;
  q.review = q.missed[0]?.due <= q.seq;
  if (q.review) q.seed = q.missed.shift().seed;
  else {
    // 좁은 구구단 범위에서도 무한 반복하지 않고 가장 최근에 본 문제부터 피한다.
    let best = Infinity;
    for (let i=0; i<16; i++) {
      const seed = Math.floor(Math.random()*4294967296) >>> 0;
      const pos = q.recent.lastIndexOf(question(config,seed).prompt);
      if (pos < best) { best = pos; q.seed = seed; }
      if (pos < 0) break;
    }
  }
  return ok;
}

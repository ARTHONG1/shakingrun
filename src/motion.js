// 한 번 나갔다 돌아온 같은 방향의 봉우리만 센다. 단위: ms, m/s².
// 중력 포함 센서만으로 동작하며, 기기별 표본 수가 아니라 경과 시간으로 판단한다.
export class ShakeCounter {
  constructor() { this.reset(); }
  reset() {
    this.time = this.hit = -Infinity;
    this.rest = this.axis = null;
    this.quiet = null;
  }

  sample(a, t) {
    if (!a || !Number.isFinite(t) || t <= this.time) return false;
    const { x, y, z } = a;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    const dt = t - this.time;
    this.time = t;
    const g = Math.hypot(x, y, z);
    if (g < 11.1 && g > 8.5) {
      this.quiet ??= t;
      if (dt > 500 || t - this.quiet >= 270) this.axis = null;
      if (!this.axis && (!this.rest || dt > 500 || t - this.quiet >= 270)) {
        this.rest = { x, y, z };
        this.quiet = t;
      }
    } else this.quiet = null;

    // 정지 없이 흔드는 방향을 바꿔도, 기존 축에 움직임이 없을 때만 다시 잡는다.
    if (this.axis && t - this.hit > 380 && g > 15.5) {
      const u = this.axis;
      if (Math.abs(x*u.x + y*u.y + z*u.z) < g * 0.55) this.axis = null;
    }

    // 정지 표본이 있으면 중력을 빼서 주축을 잡고, 반대 방향은 복귀로 처리한다.
    if (!this.axis) {
      const dx = x - (this.rest?.x ?? 0), dy = y - (this.rest?.y ?? 0), dz = z - (this.rest?.z ?? 0);
      const len = Math.hypot(dx, dy, dz);
      if (g < 15.5 && !(this.rest && g > 11.2 && len >= 5.6)) return false;
      // 사선으로 복귀하는 도중의 표본을 중력으로 잘못 추정했다면,
      // 약한 쪽의 봉우리에 고정하지 않고 확실한 큰 신호에서 다시 시작한다.
      const r = this.rest;
      if (r && dx*r.x + dy*r.y + dz*r.z < -2*len) {
        this.rest = null;
        if (g < 15.5) return false;
        this.axis = { x: x/g, y: y/g, z: z/g };
      } else this.axis = { x: dx/len, y: dy/len, z: dz/len };
      this.peak = this.low = -Infinity;
      this.ready = true;
    }
    const u = this.axis, v = u.x * x + u.y * y + u.z * z;
    if (!this.ready) {
      this.peak = Math.max(this.peak, v);
      // 큰 진폭에서는 작은 센서 요철을 무시하고, 낮은 진폭에서도 재무장 가능.
      if (this.peak - v >= this.drop) { this.ready = true; this.low = v; }
      return false;
    }
    this.low = Math.min(this.low, v);
    if (g < 11.2 || v - this.low < 4.8 || v < 4 || t - this.hit < 112) return false;
    this.drop = Math.max(4, Math.min(8, (g - 9.8) * 0.32));
    this.ready = false;
    this.peak = v;
    this.hit = t;
    return true;
  }
}

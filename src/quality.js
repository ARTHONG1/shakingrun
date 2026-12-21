// 1초씩 실제 프레임을 수집한다. HUD와 경기 로직은 이 배율의 영향을 받지 않는다.
export class Quality {
  constructor(stable = false) {
    this.frames = [];
    this.fps = 60;
    this.p95 = this.stalls = 0;
    this.setStable(stable);
  }
  get ratio() { return [1, .92, .82, .74, .64, .54][this.level]; }
  get label() { return ['영화', '표준', '표준', '안정', '안정', '안정'][this.level]; }
  setStable(value) {
    this.stable = value;
    this.level = value ? 3 : 1;
    this.reset();
  }
  reset() {
    this.frames.length = 0;
    this.elapsed = this.slow = this.fast = 0;
    this.probe = 0;
    this.capped = false;
  }
  sample(dt, hidden = false) {
    if (hidden || !Number.isFinite(dt) || dt > 1) { this.reset(); return false; }
    if (dt <= 0) return false;
    const a = this.frames;
    a.push(dt * 1000);
    this.elapsed += dt;
    if (this.elapsed < .9999) return false;
    this.fps = a.length / this.elapsed;
    a.sort((x,y) => x-y);
    this.p95 = a[Math.ceil(a.length * .95) - 1];
    this.stalls = a.filter(t => t >= 100).length;
    a.length = this.elapsed = 0;

    // 일정한 30Hz라면 한 단계 시험 후 전후를 비교한다. 느린 프레임이 생기면 다시 조절한다.
    const flat = this.fps >= 28 && this.fps <= 32 && this.p95 <= 38 && !this.stalls;
    if (this.probe && flat && Math.abs(this.probe-this.fps) < 1.5) this.capped = true;
    this.probe = 0;
    if (this.fps > 40) this.capped = false;
    const slow = this.p95 > 40 || this.stalls >= 2 || (this.fps < 44 && !(flat && (this.capped || this.stable)));
    this.slow = slow ? this.slow+1 : 0;
    this.fast = this.fps > 55 && this.p95 <= 22 && !this.stalls ? this.fast+1 : 0;
    if (this.slow >= 2 && this.level < 5) {
      if (flat) this.probe = this.fps;
      this.level++;
    } else if (this.fast >= 9 && this.level > (this.stable ? 3 : 0)) this.level--;
    else return false;
    this.fast = this.slow = 0;
    return true;
  }
}

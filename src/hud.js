// 전광판 HUD: DOM으로 그리는 오버레이. 3D 장면 위에 순위·타이머·카운트다운·시상대를 표시한다.
import { METERS_PER_STEP } from './sim.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(sim, teams) {
    this.sim = sim;
    this.teams = teams.slice(0, sim.teamCount);
    this.allTeams = teams;
    this.entered = false;
    this.onStart = this.onReset = this.onMute = this.onEnter = this.onShot = null;
    this.el = {
      root: $('hud'), timer: $('timer'), timerBar: $('timerBar'), state: $('stateLabel'),
      board: $('board'), teams: $('teams'), shot: $('shotLabel'), count: $('countdown'),
      fever: $('fever'), podium: $('podium'), gate: $('gate'), stats: $('stats'),
      shots: $('shots'), mute: $('btnMute'),
    };
    // 순위표 행은 미리 만들어 두고 transform으로 자리만 옮긴다(부드러운 순위 변동).
    this.rows = [];
    this.teamEls = [];
    this.rebuild();
    this._shotKey = '';
    this._count = null;
    this._state = '';

    $('btnStart').onclick = () => this.onStart?.();
    $('btnReset').onclick = () => this.onReset?.();
    this.el.mute.onclick = () => this.setMuted(this.onMute?.());
    this.el.gate.onclick = () => this.enter();
    this.el.shots.addEventListener('click', (e) => {
      const k = e.target.closest('button')?.dataset.shot;
      if (k) this.onShot?.(k);
    });
  }

  /** 명단·팀 수가 바뀌면 순위표와 팀표를 다시 만든다 */
  rebuild(allTeams = this.allTeams) {
    const s = this.sim;
    this.allTeams = allTeams || this.teams;
    this.teams = this.allTeams.slice(0, s.teamCount);
    this.el.board.textContent = '';
    this.el.teams.textContent = '';
    this.rows = s.players.map((p) => {
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<span class="rk"></span><span class="dot"></span><span class="nm"></span><span class="m"></span>`;
      r.children[1].style.background = p.color.getStyle();
      r.children[2].textContent = p.name; // 학생이 입력한 이름은 텍스트로만 넣는다
      r._rk = r.children[0]; r._m = r.children[3];
      this.el.board.appendChild(r);
      return r;
    });
    this.rowOf = new Map(s.players.map((p, i) => [p, this.rows[i]]));
    this.teamEls = this.teams.map((t) => {
      const d = document.createElement('div');
      d.className = 'team';
      d.innerHTML = `<div class="tl"><span class="dot" style="background:${t.color}"></span>${t.label}<b></b></div><div class="tb"><i style="background:${t.color}"></i></div>`;
      this.el.teams.appendChild(d);
      return { d, b: d.querySelector('b'), i: d.querySelector('i') };
    });
  }

  enter() {
    if (this.entered) return;
    this.entered = true;
    this.el.gate.classList.add('gone');
    this.onEnter?.();
  }
  setMuted(m) { this.el.mute.textContent = m ? '🔇 소리 켜기' : '🔊 소리 끄기'; }
  toggle() { this.el.root.classList.toggle('hidden'); }

  update(dt, director, SHOTS, fps, quality) {
    const s = this.sim, el = this.el;

    // 타이머
    const t = s.state === 'race' ? s.timeLeft : s.state === 'finish' ? 0 : s.duration;
    el.timer.textContent = t.toFixed(t < 10 && s.state === 'race' ? 1 : 0).padStart(2, '0');
    el.timer.classList.toggle('hot', s.state === 'race' && s.fever);
    el.timerBar.style.transform = `scaleX(${t / s.duration})`;

    if (s.state !== this._state) {
      this._state = s.state;
      el.state.textContent = { intro: '대기 중 · 스페이스로 출발', countdown: '준비!', race: '흔들어!', finish: '경기 종료' }[s.state];
      el.root.dataset.state = s.state;
      if (s.state === 'finish') this.showPodium(); else el.podium.classList.remove('show');
      if (s.state !== 'countdown') { el.count.className = ''; this._count = null; }
    }

    // 카운트다운 3-2-1-GO
    if (s.state === 'countdown' && s.countdown !== this._count) {
      this._count = s.countdown;
      el.count.textContent = s.countdown > 0 ? s.countdown : 'GO!';
      el.count.className = '';
      void el.count.offsetWidth; // 애니메이션 재시작
      el.count.className = s.countdown > 0 ? 'pop' : 'pop go';
    }

    el.fever.classList.toggle('show', s.state === 'race' && s.fever);

    // 개인 순위(상위 8명은 크게, 나머지는 작게 숨김)
    const list = s.sorted || s.players;
    const lead = list[0]?.dist || 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], r = this.rowOf.get(p);
      if (!r) continue;
      r.style.transform = `translateY(${i * 34}px)`;
      r.style.opacity = i < 8 ? 1 : 0;
      r.style.visibility = i < 9 ? 'visible' : 'hidden';
      r._rk.textContent = i + 1;
      r._m.textContent = i === 0 ? `${Math.max(0, p.dist).toFixed(0)}m` : `-${(lead - p.dist).toFixed(1)}`;
      r.classList.toggle('glow', p.glow > 0);
    }

    // 팀 합계 (흔든 횟수 기준)
    const sums = this.teams.map((t) => s.players.filter((p) => p.team === t.id).reduce((a, p) => a + Math.floor(p.localSteps), 0));
    const max = Math.max(1, ...sums);
    this.teamEls.forEach((e, k) => {
      e.b.textContent = (sums[k] * METERS_PER_STEP).toFixed(0) + 'm';
      e.i.style.transform = `scaleX(${sums[k] / max})`;
    });

    // 현재 카메라
    const key = director.shot + (director.auto ? '' : '*');
    if (key !== this._shotKey) {
      this._shotKey = key;
      el.shot.textContent = `🎥 ${SHOTS[director.shot]}${director.auto ? ' · 자동' : ' · 수동'}`;
      el.shot.classList.remove('flash'); void el.shot.offsetWidth; el.shot.classList.add('flash');
      for (const b of el.shots.children) b.classList.toggle('on', director.auto ? b.dataset.shot === 'auto' : b.dataset.shot === director.shot);
    }
    this._fpsT = (this._fpsT || 0) + dt;
    if (this._fpsT > 0.5) { this._fpsT = 0; el.stats.textContent = `${fps.toFixed(0)} fps · ${Math.round(quality * 100)}%`; }
  }

  showPodium() {
    setTimeout(() => this.sim.state === 'finish' && this.renderPodium(), 2200);
  }
  renderPodium() {
    const r = this.sim.finalRanking || [];
    const esc = (s) => String(s).replace(/[<>&"']/g, '');
    const slot = (p, place) => p ? `<div class="pl p${place}"><div class="pn" style="--c:${p.color.getStyle()}">${esc(p.name)}</div><div class="pm">${(Math.floor(p.localSteps) * METERS_PER_STEP).toFixed(0)}m · ${Math.floor(p.localSteps)}회</div><div class="ped">${place}</div></div>` : '';
    this.el.podium.innerHTML = `<h2>🏆 결과 발표</h2><div class="pods">${slot(r[1], 2)}${slot(r[0], 1)}${slot(r[2], 3)}</div><p>R 키로 다시 시작</p>`;
    this.el.podium.classList.add('show');
  }
}

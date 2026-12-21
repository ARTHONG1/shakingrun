// 전광판 HUD: DOM으로 그리는 오버레이. 3D 장면 위에 순위·타이머·카운트다운·시상대를 표시한다.
import './teamhud.css';
import { clockText, feverSeconds } from './timing.js';
import { Vector3 } from 'three';
import { METERS_PER_STEP } from './sim.js';

const $ = (id) => document.getElementById(id);
const isTied = (list, i) => list[i - 1]?.rank === list[i].rank || list[i + 1]?.rank === list[i].rank;
const placeLabel = (rank, tied) => `${tied ? '공동 ' : ''}${rank}위`;
const mathScore = (points, stars) => `${points}점${stars ? ` · ★${stars}` : ''}`;

export class HUD {
  constructor(sim) {
    this.sim = sim;
    this.entered = false;
    this.onStart = this.onReset = this.onMute = this.onEnter = this.onShot = null;
    this.el = {
      root: $('hud'), title: $('title'), timer: $('timer'), timerBar: $('timerBar'), state: $('stateLabel'),
      left: $('left'), right: $('right'), board: $('board'), teams: $('teams'), shot: $('shotLabel'), count: $('countdown'),
      fever: $('fever'), podium: $('podium'), gate: $('gate'), stats: $('stats'),
      shots: $('shots'), mute: $('btnMute'),
    };
    this.baseTitle = this.el.title.textContent;
    // 썰매 이름표는 타이머·순위표보다 뒤에 그린다.
    this.tagLayer = document.createElement('div');
    this.tagLayer.className = 'sled-tags';
    this.tagLayer.setAttribute('aria-hidden', 'true');
    this.el.root.prepend(this.tagLayer);
    this.projected = new Vector3();
    this.rebuild();
    this._shotKey = '';
    this._count = null;
    this._state = '';

    $('btnStart').onclick = () => this.onStart?.();
    $('btnReset').onclick = () => this.onReset?.();
    this.el.mute.onclick = () => this.setMuted(this.onMute?.());
    this.el.shots.addEventListener('click', (e) => {
      const k = e.target.closest('button')?.dataset.shot;
      if (k) this.onShot?.(k);
    });
  }

  /** 명단·팀 수가 바뀌면 순위표와 팀표를 다시 만든다 */
  rebuild() {
    const s = this.sim, el = this.el;
    if (this.teamMode !== !!s.teamMode || this.mathGrade !== s.math?.grade) {
      this._state = '';
      el.podium.classList.remove('show');
      el.podium.replaceChildren();
    }
    this.teamMode = !!s.teamMode;
    this.mathGrade = s.math?.grade;
    this.rosterVersion = s.rosterVersion;
    el.root.classList.toggle('math-mode', !!s.math);
    el.title.textContent = s.math ? `${s.math.grade}학년 · 수학 레이스` : this.baseTitle;
    el.left.querySelector('h3').textContent = s.math ? '개인 순위 · 정답 + ★' : '개인 순위';
    el.right.querySelector('h3').textContent = s.math ? '팀 순위 · 정답 + ★' : '팀 순위 · 흔들기 합계';
    el.board.style.height = s.math ? `calc(var(--row-step) * ${Math.min(8, s.players.length)})` : '';
    el.root.classList.toggle('team-mode', this.teamMode);
    el.left.hidden = this.teamMode;
    el.right.hidden = !this.teamMode || !s.squads.length;
    el.board.replaceChildren();
    el.teams.replaceChildren();
    this.tagLayer.replaceChildren();
    this.teamEls = new Map();
    this.rows = [];
    this.rowOf = new Map();
    if (this.teamMode) {
      for (const q of s.squads) this.teamEls.set(q.teamIdx, this.makeTeamRow(q));
      this.updateTeams();
      return;
    }
    this.rows = s.players.map((p) => {
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<span class="rk"></span><span class="dot"></span><span class="nm"></span><span class="m"></span>`;
      r.children[1].style.background = p.color.getStyle();
      r.children[2].textContent = p.name; // 학생이 입력한 이름은 텍스트로만 넣는다
      r._rk = r.children[0]; r._m = r.children[3];
      if (s.math) {
        r._streak = document.createElement('small');
        r._streak.className = 'streak';
        r.insertBefore(r._streak, r._m);
      }
      this.el.board.appendChild(r);
      return r;
    });
    this.rowOf = new Map(s.players.map((p, i) => [p, this.rows[i]]));
  }

  makeTeamRow(q) {
    const row = document.createElement('div');
    row.className = 'squad-row';
    row.innerHTML = '<span class="place"></span><strong></strong><small></small><b></b><i></i>';
    const [place, name, size, score, bar] = row.children;
    name.textContent = q.name;
    size.textContent = `${q.members.length}명`;
    const tag = document.createElement('div');
    tag.className = 'sled-tag';
    tag.textContent = q.name;
    const color = q.color.getStyle?.() ?? q.color;
    row.style.setProperty('--team', color);
    tag.style.setProperty('--team', color);
    this.tagLayer.append(tag);
    return { row, place, score, bar, tag };
  }

  // 화면 보간 거리 대신 실제 팀 합계와 시뮬레이션의 공동 순위를 그대로 표시한다.
  updateTeams() {
    const list = this.sim.squads; // RaceSim.pull에서 합계·팀 번호 순으로 정렬했다.
    const board = this.el.teams;
    const max = Math.max(1, list[0]?.localSteps ?? 0);
    let changed = !list.length;
    list.forEach((q, i) => {
      const e = this.teamEls.get(q.teamIdx);
      if (board.children[i] !== e.row) board.insertBefore(e.row, board.children[i] || null);
      const tied = isTied(list, i);
      if (e.rank !== q.rank || e.tied !== tied) {
        e.rank = q.rank; e.tied = tied;
        e.place.textContent = placeLabel(q.rank, tied);
        e.row.dataset.rank = q.rank;
        changed = true;
      }
      if (this.mathGrade) {
        const active = this.sim.state === 'race' && q.members.some(p => p.starTime > 0);
        e.row.classList.toggle('gold-star', active);
        if (e.active !== active) {
          e.active = active;
          e.tag.textContent = active ? `★ ${q.name} +1` : q.name;
        }
      }
      const total = Math.floor(q.localSteps);
      if (e.max !== max || e.total !== total) {
        e.max = max;
        e.bar.style.transform = `scaleX(${total / max})`;
      }
      if (e.total !== total) {
        e.total = total;
        e.score.textContent = this.mathGrade ? mathScore(total, q.stars) : `${total.toLocaleString('ko-KR')}회`;
        changed = true;
      }
    });
    // 복원된 종료 화면도 마지막 1.5초 동안 들어오는 기록을 반영한다.
    if (changed && this.sim.state === 'finish' && this.el.podium.classList.contains('show')) this.renderTeamPodium();
    return list;
  }

  // 카메라 갱신 뒤 썰매 중앙에 한 장씩. 겹치면 상위 팀 이름표를 남긴다.
  updateTags(camera, list) {
    if (!camera || this.sim.state !== 'race') return;
    const placed = [];
    for (const q of list) {
      const e = this.teamEls.get(q.teamIdx);
      const v = this.projected.set(q.x, q.y + 2.1, q.z).project(camera);
      const x = Math.round((1 + v.x) * innerWidth / 2), y = Math.round((1 - v.y) * innerHeight / 2) - 12;
      const visible = v.z >= -1 && v.z <= 1 && x > 32 && x < innerWidth - 32 && y > 40 && y < innerHeight - 100
        && !placed.some((other) => Math.abs(other.x - x) < 64 && Math.abs(other.y - y) < 40);
      if (e.tag.hidden !== !visible) e.tag.hidden = !visible;
      if (!visible) continue;
      e.x = x; e.y = y;
      e.tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      placed.push(e);
    }
  }

  enter() {
    if (this.entered) return;
    this.entered = true;
    this.el.gate.hidden = true;
    this.el.root.hidden = false;
    this.onEnter?.();
  }
  setMuted(m) { this.el.mute.textContent = m ? '🔇 소리 켜기' : '🔊 소리 끄기'; }
  toggle() { this.el.root.classList.toggle('hidden'); }

  update(dt, director, SHOTS, fps, quality) {
    const s = this.sim, el = this.el;

    if (this.teamMode !== !!s.teamMode || this.mathGrade !== s.math?.grade || this.rosterVersion !== s.rosterVersion) this.rebuild();

    // 긴 경기와 수학은 분:초, 짧은 흔들기 경기는 마지막 10초에 소수점까지 표시한다.
    const duration = s.math?.duration ?? s.duration;
    const t = s.state === 'race' ? Math.max(0, s.timeLeft) : s.state === 'finish' ? 0 : duration;
    const clock = s.math || duration > 60 ? clockText(t)
      : t < 10 && s.state === 'race' ? (Math.ceil(t * 10) / 10).toFixed(1) : String(Math.ceil(t)).padStart(2, '0');
    if (el.timer.textContent !== clock) el.timer.textContent = clock;
    const fever = !s.math && !this.teamMode && s.state === 'race' && s.fever;
    el.timer.classList.toggle('hot', fever || ((this.teamMode || !!s.math) && s.state === 'race' && t <= feverSeconds(duration)));
    el.timerBar.style.transform = `scaleX(${t / duration})`;

    if (s.state !== this._state) {
      this._state = s.state;
      el.state.textContent = { intro: '대기 중 · 스페이스로 출발', countdown: '준비!', race: s.math ? '3연속 정답 → 황금별!' : '흔들어!', finish: '경기 종료' }[s.state];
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

    el.fever.classList.toggle('show', fever);
    if (this.teamMode) {
      const standings = this.updateTeams();
      this.updateTags(director.cam, standings);
    } else if (s.math) this.updateMathBoard();
    else this.updateIndividuals();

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

  updateIndividuals() {
    const s = this.sim;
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
  }

  // 등수와 화면 위치를 분리해 공동 입상자도 한 줄씩 보여 준다.
  updateMathBoard() {
    const list = this.sim.sorted || this.sim.players;
    let changed = !list.length;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], r = this.rowOf.get(p);
      if (!r) continue;
      const tied = isTied(list, i);
      if (r._position !== i) {
        r._position = i;
        r.style.transform = `translateY(${i * 100}%)`;
        r.style.visibility = i < 8 ? 'visible' : 'hidden';
        changed = true;
      }
      if (r._rank !== p.rank || r._tied !== tied) {
        r._rank = p.rank; r._tied = tied;
        r.dataset.rank = p.rank;
        r._rk.textContent = placeLabel(p.rank, tied);
        changed = true;
      }
      if (r._score !== p.localSteps) {
        r._score = p.localSteps;
        r._m.textContent = mathScore(p.steps, p.stars);
        changed = true;
      }
      const active = this.sim.state === 'race' && p.starTime > 0;
      if (r._combo !== p.streak || r._star !== active) {
        r._star = active;
        r.classList.toggle('gold-star', active);
        const n = r._combo = p.streak;
        r._streak.textContent = active ? '황금별!' : n >= 3 ? `${n}연속` : '';
        r._streak.dataset.tier = n >= 15 ? 15 : n >= 10 ? 10 : n >= 5 ? 5 : n >= 3 ? 3 : 0;
      }
      r.classList.toggle('glow', p.boost > 0.4);
    }
    if (changed && this.sim.state === 'finish' && this.el.podium.classList.contains('show')) this.renderMathPodium();
  }

  renderMathPodium() {
    const { podium } = this.el;
    const list = this.sim.finalRanking || this.sim.sorted || this.sim.players;
    podium.innerHTML = '<h2>🏆 개인전 · 정답 + 황금별</h2><div class="squad-results" tabindex="0" aria-label="개인전 입상자"></div><p>R 키로 다시 시작</p>';
    const results = podium.querySelector('.squad-results');
    list.forEach((p, i) => {
      if (p.rank > 3) return;
      const row = document.createElement('div');
      row.className = 'squad-row';
      row.dataset.rank = p.rank;
      row.style.setProperty('--team', p.color.getStyle());
      row.innerHTML = '<span class="place"></span><strong></strong><b></b>';
      row.children[0].textContent = placeLabel(p.rank, isTied(list, i));
      row.children[1].textContent = p.name;
      row.children[2].textContent = `${p.localSteps}개 + ★${p.stars} = ${p.steps}점`;
      results.append(row);
    });
    podium.classList.toggle('show', !!results.children.length);
  }

  renderTeamPodium() {
    const { podium, teams } = this.el;
    podium.innerHTML = '<h2>🏆 팀전 최종 순위</h2><div class="squad-results"></div><p>R 키로 다시 시작</p>';
    if (this.mathGrade) podium.querySelector('h2').textContent = '🏆 팀전 · 정답 + 황금별';
    const results = podium.querySelector('.squad-results');
    for (const row of teams.children) results.append(row.cloneNode(true));
    podium.classList.toggle('show', !!results.children.length);
  }

  showPodium() {
    setTimeout(() => this.sim.state === 'finish' && this.renderPodium(), 2200);
  }
  renderPodium() {
    if (this.teamMode) {
      this.updateTeams();
      this.renderTeamPodium();
      return;
    }
    if (this.mathGrade) return this.renderMathPodium();
    const r = this.sim.finalRanking || [];
    const esc = (s) => String(s).replace(/[<>&"']/g, '');
    const slot = (p, place) => p ? `<div class="pl p${place}"><div class="pn" style="--c:${p.color.getStyle()}">${esc(p.name)}</div><div class="pm">${(Math.floor(p.localSteps) * METERS_PER_STEP).toFixed(0)}m · ${Math.floor(p.localSteps)}회</div><div class="ped">${place}</div></div>` : '';
    this.el.podium.innerHTML = `<h2>🏆 결과 발표</h2><div class="pods">${slot(r[1], 2)}${slot(r[0], 1)}${slot(r[2], 3)}</div><p>R 키로 다시 시작</p>`;
    this.el.podium.classList.add('show');
  }
}

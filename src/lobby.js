// 교사 대기실 패널: 방 번호·QR·입장 명단·팀 수·연결 상태. DOM과 캔버스로만 그린다.
import { DEFAULT_TIME, SHAKE_TIMES, durationLabel } from './timing.js';
import { drawQR } from './net/qr.js';
import { isRelay } from './net/proto.js';
import { setupMath, mathLabel } from './mathpicker.js';

const $ = (id) => document.getElementById(id);

export class Lobby {
  constructor(sim, teams) {
    this.sim = sim;
    this.teams = teams;
    this.el = $('lobby');
    this.el.hidden = false;
    this.list = $('lbList');
    this.badge = $('roomBadge');
    this.t = 0;
  }
  attach(room) {
    this.room = room;
    $('lbCode').textContent = room.code;
    $('lbName').textContent = room.name ? room.name + ' · ' : '';
    $('raceCode').textContent = room.code;
    this.badge.onclick = () => this.badge.setAttribute('aria-pressed', String(this.badge.getAttribute('aria-pressed') !== 'true'));
    $('btnHome').onclick = () => {
      if (this.sim.state === 'finish' && !room.closing) room.newRoom();
    };
    const url = room.studentUrl;
    const copy = $('lbUrl');
    copy.textContent = '초대 링크 복사';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = '링크 복사 완료'; }
      catch { prompt('초대 링크를 복사하세요', url); }
      setTimeout(() => { copy.textContent = '초대 링크 복사'; }, 1800);
    };
    drawQR($('lbQr'), url, 6);
    drawQR($('raceQr'), url, 6);
    // 초대 전까지는 초안만 바꾸고, 수학 설정은 별도로 유지한다.
    let duration = room.math ? DEFAULT_TIME : this.sim.duration;
    const times = $('shakeTimes');
    const selectTime = value => {
      duration = value;
      for (const b of times.children) b.setAttribute('aria-pressed', String(+b.dataset.seconds === value));
    };
    times.replaceChildren(...SHAKE_TIMES.map(value => {
      const b = document.createElement('button');
      b.dataset.seconds = value;
      b.textContent = durationLabel(value);
      b.onclick = () => selectTime(value);
      return b;
    }));
    selectTime(duration);
    const pick = team => {
      $('lbSolo').setAttribute('aria-pressed', String(!team));
      $('lbTeam').setAttribute('aria-pressed', String(team));
      $('lbTeamOptions').hidden = !team;
    };
    $('lbSolo').onclick = () => pick(false);
    $('lbTeam').onclick = () => pick(true);
    const invite = (n, config) => {
      if (!room.choosing || room.order.length) return;
      if (config) room.setTeams(n, config);
      else room.setTeams(n, null, duration);
      if (!room.choosing) {
        this.el.scrollTop = 0;
        $('lbCode').focus({ preventScroll: true });
      }
    };
    $('lbConfirm').onclick = () => invite($('lbTeamOptions').hidden ? 1 : +$('lbTeams').value);
    const math = $('mathPicker');
    let ready = false;
    const showMath = open => {
      math.hidden = !open;
      $('modePicker').hidden = open;
      this.el.scrollTop = 0;
      $(open ? 'mathTitle' : 'lbMath').focus({ preventScroll: true });
    };
    $('lbMath').onclick = () => {
      if (!ready) { setupMath(room.math, room.teams, invite); ready = true; }
      showMath(true);
    };
    $('mathBack').onclick = () => showMath(false);
    math.onkeydown = e => {
      if (e.key === 'Escape' && e.target !== $('mathTeams')) showMath(false);
    };
    $('lbEdit').onclick = () => {
      if (room.order.length) return;
      room.choosing = true; room.save(); pick(!room.math && room.teams > 1); this.render();
      this.el.scrollTop = 0;
      $(room.math ? 'lbMath' : room.teams > 1 ? 'lbTeam' : 'lbSolo').focus();
    };
    if (!room.math && room.teams > 1) $('lbTeams').value = String(room.teams);
    pick(!room.math && room.teams > 1);
    $('lbNew').onclick = () => confirm('방을 종료하고 처음으로 돌아갈까요? 명단과 점수가 지워져요.') && room.newRoom();
    $('lbFold').onclick = () => this.el.classList.add('fold');
    $('lbQr').onclick = () => this.el.classList.remove('fold');
    $('lbQr').title = '대기실 펼치기';
    this.list.onclick = (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      const id = +b.dataset.id;
      if (e.target.closest('.x')) { if (confirm(`${b.dataset.name} 학생을 내보낼까요?`)) room.remove(id); }
    };
    this.render();
  }
  net(on) {
    const pub = on.filter((u) => !isRelay(u)).length, rel = on.some(isRelay);
    const s = $('lbNet');
    s.textContent = !on.length ? '연결 중…' : `연결됨 · 중계 ${pub + (rel ? 1 : 0)}곳${rel ? ' (예비 서버 포함)' : ''}`;
    s.className = on.length ? 'ok' : 'wait';
  }
  render() {
    if (!this.room) return;
    const r = this.room, frag = document.createDocumentFragment();
    const team = this.sim.teamMode;
    this.el.classList.toggle('choosing', r.choosing);
    if (!r.choosing) $('mathPicker').hidden = true;
    $('modePicker').hidden = !r.choosing || !$('mathPicker').hidden;
    const play = team ? `팀전 · ${r.teams}팀` : '개인전';
    $('lbMode').textContent = r.math ? `수학 ${play} · ${mathLabel(r.math)}` : `${play} · ${durationLabel(this.sim.duration)}`;
    $('lbEdit').hidden = !!r.order.length;
    $('btnItems').hidden = team || r.choosing || !!r.math;
    $('btnStart').disabled = r.choosing || !r.order.length || (team && this.sim.squads.length < 2);
    const players = team ? [...this.sim.players].sort((a,b) => a.teamIdx - b.teamIdx) : this.sim.players;
    for (const p of players) {
      const d = document.createElement('div');
      d.className = 'chip'; d.dataset.id = p.id; d.dataset.name = p.name;
      d.style.setProperty('--c', p.color.getStyle());
      const nm = document.createElement('span'); nm.textContent = team ? `${this.teams[p.teamIdx].label} · ${p.name}` : p.name;
      const x = document.createElement('b'); x.className = 'x'; x.textContent = '×';
      d.append(nm, x);
      frag.append(d);
    }
    this.list.replaceChildren(frag);
    $('lbCount').textContent = `${this.sim.players.length}명`;
    $('lbHint').textContent = !players.length ? 'QR을 찍거나 방 번호를 입력해요' + (team ? ' · 입장할 때 팀을 선택해요' : ' · 별명이나 번호로 입장해요')
      : team && this.sim.squads.length < 2 ? '두 팀 이상 입장하면 출발할 수 있어요.'
      : r.math ? '준비되면 ▶ 출발 · 흔들지 않고 휴대폰에서 정답을 골라요.'
      : '준비되면 ▶ 출발 · 학생 입장 후에는 모드가 고정돼요.';
    this.update(1);
  }
  update(dt) {
    this.t += dt;
    const intro = this.sim.state === 'intro';
    this.el.classList.toggle('away', !intro);
    this.el.toggleAttribute('inert', !intro); // 숨은 자료실·초대 버튼으로 키보드 초점이 가지 않도록 한다.
    if (this.state !== this.sim.state) {
      this.state = this.sim.state;
      this.badge.classList.toggle('show', this.state === 'race');
      this.badge.setAttribute('aria-pressed', 'false');
      $('btnHome').hidden = this.state !== 'finish';
      $('btnStart').hidden = this.state === 'finish';
    }
    if (this.t < 1 || !this.room) return;
    this.t = 0;
    for (const c of this.list.children) c.classList.toggle('off', !this.room.present(+c.dataset.id));
  }
}

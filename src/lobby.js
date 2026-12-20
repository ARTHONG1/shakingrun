// 교사 대기실 패널: 방 번호·QR·입장 명단·팀 수·연결 상태. DOM과 캔버스로만 그린다.
import { drawQR } from './net/qr.js';
import { isRelay } from './net/proto.js';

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
    this.badge.textContent = [room.name, '방 ' + room.code].filter(Boolean).join(' · ');
    const url = room.studentUrl;
    const copy = $('lbUrl');
    copy.textContent = '초대 링크 복사';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = '링크 복사 완료'; }
      catch { prompt('초대 링크를 복사하세요', url); }
      setTimeout(() => { copy.textContent = '초대 링크 복사'; }, 1800);
    };
    drawQR($('lbQr'), url, 6);
    $('lbTeams').value = String(room.teams);
    $('lbTeams').onchange = (e) => room.setTeams(+e.target.value);
    $('lbNew').onclick = () => confirm('방을 종료하고 처음으로 돌아갈까요? 명단과 점수가 지워져요.') && room.newRoom();
    $('lbFold').onclick = () => this.el.classList.add('fold');
    $('lbQr').onclick = () => this.el.classList.remove('fold');
    $('lbQr').title = '대기실 펼치기';
    this.list.onclick = (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      const id = +b.dataset.id;
      if (e.target.closest('.x')) { if (confirm(`${b.dataset.name} 학생을 내보낼까요?`)) room.remove(id); }
      else if (this.sim.state === 'intro') room.cycleTeam(id);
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
    for (const p of this.sim.players) {
      const d = document.createElement('div');
      d.className = 'chip'; d.dataset.id = p.id; d.dataset.name = p.name;
      d.style.setProperty('--c', p.color.getStyle());
      const nm = document.createElement('span'); nm.textContent = p.name;
      const x = document.createElement('b'); x.className = 'x'; x.textContent = '×';
      d.append(nm, x);
      frag.append(d);
    }
    this.list.replaceChildren(frag);
    $('lbCount').textContent = `${this.sim.players.length}명`;
    $('lbHint').textContent = this.sim.players.length ? '이름을 누르면 팀이 바뀌어요 · 준비되면 ▶ 출발' : 'QR을 찍거나 학생 참가하기에서 방 번호를 입력해요 · 별명이나 번호를 써 주세요';
    this.update(1);
  }
  update(dt) {
    this.t += dt;
    const intro = this.sim.state === 'intro';
    this.el.classList.toggle('away', !intro);
    this.el.toggleAttribute('inert', !intro); // 숨은 자료실·초대 버튼으로 키보드 초점이 가지 않도록 한다.
    this.badge.classList.toggle('show', !intro);
    if (this.t < 1 || !this.room) return;
    this.t = 0;
    for (const c of this.list.children) c.classList.toggle('off', !this.room.present(+c.dataset.id));
  }
}

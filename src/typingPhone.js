// 입력 원문은 이 화면 안에서만 쓴다. 진행 상황은 교사가 확인할 때까지 같은 순번으로 다시 보낸다.
import { TypingRound } from './typing.js';
import { Typewriter } from './typewriter.js';
import { typingProgress } from './net/proto.js';
import { clockText } from './timing.js';
import { contribution, standings } from './chaseState.js';

const $ = id => document.getElementById(id);
const now = () => performance.now();
function text(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}

export function typingPhone(me, online, send) {
  const input = $('tpInput'), prompt = $('tpPrompt'), hint = $('tpHint');
  const machine = new Typewriter($('tpMachine'));
  // 버튼을 탭해도 포커스를 옮기지 않는다. blur 후 다시 focus하면 한글 조합이 확정된다.
  function keepInput(e) {
    if (document.activeElement === input && e.target.closest?.('#bItem,#bChase,#tpSound,#tpMachine,#tpSubmit')) e.preventDefault();
  }
  document.addEventListener('pointerdown',keepInput,true);
  document.addEventListener('mousedown',keepInput,true);
  let st = -1, round = -1, grade, game, deadline, admitted = false, muted = false;
  let composing = false, struck = false, seq = 0, ack = 0, sentAt = -Infinity;
  let progress = [0,0,0], remaining = 0;
  const left = () => Math.max(0,(deadline-now())/1000);
  const playable = () => admitted && (st === 0 || (st === 2 && left()>0 && online()));
  const focus = () => { if (playable()) input.focus({preventScroll:true}); };
  function fit() {
    const viewport = window.visualViewport;
    const panel = $('vPlay'), h = viewport?.height ?? window.innerHeight;
    // 경주와 아이템도 입력 영역과 같은 가시 영역을 사용한다.
    document.body.style.setProperty('--tp-h', `${h}px`);
    document.body.style.setProperty('--tp-y', `${viewport?.offsetTop || 0}px`);
    panel.classList.toggle('compact', h < 610);
  }
  window.visualViewport?.addEventListener('resize',fit);
  window.visualViewport?.addEventListener('scroll',fit);
  fit();
  $('tpSound').onclick = () => {
    muted = !muted; machine.mute(muted);
    if (!muted) machine.unlock();
    $('tpSound').setAttribute('aria-pressed', String(!muted));
    text('tpSound', muted ? '소리 끔' : '소리 켬'); focus();
  };
  text('tpSound','소리 켬');
  $('tpSound').setAttribute('aria-pressed','true');
  $('tpMachine').onclick = () => { machine.unlock(); focus(); };
  input.onpointerdown = () => machine.unlock();
  function clearLine() {
    composing = struck = false;
    input.value = ''; input.setAttribute('aria-invalid','false');
    hint.classList.remove('error'); machine.print('');
  }
  function message(value, error = false) {
    text('tpHint',value); hint.classList.toggle('error', error);
  }
  function stats(raw, streak) {
    text('tpActual',`정확히 친 글자 ${raw}`);
    text('tpCombo', st===3 ? `최장 ${streak}연속` : `${streak>=5?'날개 ':streak>=3?'황금 ':''}${streak}연속`);
    $('tpCombo').classList.toggle('gold', streak>=3);
  }
  function flush() {
    if (!game || ack >= seq || !online() || now()-sentAt < 220) return;
    if (send(typingProgress(me.id,round,seq,...progress,me.tag))) sentAt = now();
  }
  function score() {
    if (!game) return;
    const next = [game.score, game.streak, game.best];
    stats(game.score, game.streak);
    if (next.some((v,i) => v!==progress[i])) {
      progress = next; me.raw = game.score; seq++; sentAt = -Infinity; flush();
    }
  }
  function render(confirmed = '') {
    const target = game?.target ?? '눈';
    const error = game ? game.errorIndex : target.startsWith(confirmed) ? -1 : 0;
    const cursor = error === -1 ? confirmed.length : error;
    if (prompt.textContent !== target || prompt.children.length !== target.length) {
      prompt.classList.toggle('long',target.length>6);
      prompt.replaceChildren(...Array.from(target, c => {
        const span = document.createElement('span'); span.textContent = c; return span;
      }));
    }
    Array.from(prompt.children).forEach((span,i) => {
      span.className = i < cursor ? 'right' : i !== cursor ? '' : error<0 ? 'cursor' : 'wrong';
    });
    text('tpNext', game ? `다음  ·  ${game.next}` : '한글 키보드로 ‘눈’을 쳐 보세요');
    input.setAttribute('aria-invalid',String(error>=0));
    machine.print(input.value,error,composing);
    if (error>=0) message(`${error+1}번째부터 고쳐 주세요`,true);
    else if (!game) message(confirmed==='눈' ? '준비 완료! 출발을 기다려요' : '연습 중 · 점수에 들어가지 않아요');
    else message(grade>=4 ? '스페이스 또는 Enter로 완료' : '띄어쓰기와 문장부호까지 · Enter로 완료');
  }
  function edit(e) {
    if (!playable()) return;
    // IME 조합 범위 앞만 채점한다. 조합 중인 글자는 종이에는 찍되 오타로 판단하지 않는다.
    let value = input.value;
    if (composing || e?.isComposing) {
      const end = input.selectionEnd ?? value.length;
      value = value.slice(0, Math.max(0,end-(e?.data?.length || 1)));
    }
    value = value.normalize('NFC');
    game?.edit(value); score(); render(value);
  }
  function submit() {
    if (!playable() || composing || !input.value) return;
    if (!game) { edit(); return; }
    const ok = game.submit(input.value.normalize('NFC'));
    score();
    if (ok) { machine.returnLine(); clearLine(); render(); }
    else { edit(); if (game.errorIndex<0) message('끝까지 입력해 주세요',true); }
  }
  input.oncompositionstart = () => { composing = true; };
  input.oncompositionend = () => { composing = false; edit(); };
  input.onpaste = input.ondrop = e => e.preventDefault();
  input.onbeforeinput = e => {
    if (!playable() || /Paste|Drop|Replacement/.test(e.inputType)) return e.preventDefault();
    if (!composing && !e.isComposing && ((grade>=4 && e.data===' ') || e.inputType==='insertLineBreak')) {
      e.preventDefault(); submit();
    }
  };
  input.onkeydown = e => {
    if (!playable() || e.metaKey || e.ctrlKey || e.altKey) return;
    machine.unlock();
    if (e.code==='ShiftLeft' || e.code==='ShiftRight') {
      if (!e.repeat) machine.strike(e.code);
      return;
    }
    if (e.code && (e.code.startsWith('Key') || ['Backspace','Space','Period','Comma','Enter','Slash','Digit1'].includes(e.code))) {
      machine.strike(e.code); struck = true;
    }
    if (composing || e.isComposing || e.keyCode===229) return;
    if (e.key==='Enter' || (grade>=4 && e.key===' ')) { e.preventDefault(); if (!e.repeat) submit(); }
  };
  input.onkeyup = () => { struck = false; };
  input.oninput = e => {
    if (!playable()) return;
    if (!struck) machine.strike(e.inputType?.startsWith('delete') ? 'Backspace' : '');
    struck = false;
    if (!composing && !e.isComposing && grade>=4 && input.value.endsWith(' ')) {
      input.value = input.value.trimEnd(); submit(); return;
    }
    edit(e);
  };
  $('tpSubmit').onpointerdown = e => { e.preventDefault(); machine.unlock(); };
  $('tpSubmit').onclick = () => {
    // 모바일 완료는 마지막 조합을 먼저 확정한다.
    if (composing) input.blur();
    submit(); focus();
  };
  function tick() {
    if (!admitted) return;
    if (st===1) text('tpPrompt', left()<=1 ? '출발!' : `준비  ${Math.ceil(left()-1)}`);
    if (st!==2) return;
    text('tpTimer',clockText(Math.ceil(left())));
    $('tpTimer').classList.toggle('sprint',left()<=5);
    const locked = !playable();
    if (input.readOnly !== locked) input.readOnly = locked;
    $('tpSubmit').disabled = locked;
    flush();
  }
  function stale(m, mine) {
    if (round===-1) return false;
    if (round!==m.round) return ((m.round-round+256)%256)>127;
    return m.st<st || (m.st===2 && st===2 && mine && (mine.seq<ack || (mine.seq===ack && m.tleft>remaining)));
  }
  function receive(m,mine) {
    const changed = m.round!==round || st!==m.st || grade!==m.typing.grade || admitted!==!!mine;
    grade=m.typing.grade; round=m.round; st=m.st; admitted=!!mine;
    remaining = m.tleft;
    deadline = now()+remaining*1000;
    text('tpName', me.name + (m.teams>1 ? ` · ${me.team+1}팀` : ''));
    text('tpGrade',`타자 대결 · ${grade}급`);
    // 입력한 글자·연속 성공은 즉시, 아이템이 반영된 점수·합계·순위는 교사 판정으로만 갱신한다.
    if (mine && st>=2) {
      const {team,own,tied,rank} = standings(m,mine);
      text('tpRank',`${team?'팀 ':''}${tied?'공동 ':''}${rank}등`);
      text('tpScore',`내 ${contribution(mine)}점${team ? ` · 팀 ${own.points}점` : ''}`);
    } else {
      text('tpRank',''); text('tpScore',mine ? '내 0점' : '');
    }
    if (changed) {
      if (composing) input.blur();
      clearLine(); game=null; seq=ack=0; progress=[0,0,0]; me.raw=0;
      stats(0,0); text('tpTimer',clockText(m.duration)); $('tpTimer').classList.remove('sprint');
      $('tpEntry').hidden = !mine || st===3;
      input.readOnly = !playable(); $('tpSubmit').disabled = input.readOnly;
      prompt.classList.remove('long'); text('tpNext',''); message('');
      if (!mine) {
        text('tpPrompt',st ? '다음 판 대기' : '입장 중');
        message(st ? '이번 경기가 끝나면 참가할 수 있어요' : '선생님 화면을 확인해 주세요');
      } else if (st===0) { render(); focus(); }
      else if (st===1) { text('tpNext','손을 자판 위에 올려요'); }
      else if (st===2) { game=new TypingRound(grade,m.typing.seed); render(); focus(); }
      else { text('tpTimer','종료'); text('tpPrompt','완주!'); message('이번 판 기록은 저장되지 않아요'); }
    }
    if (mine && st===2) ack = Math.max(ack,mine.seq);
    if (mine && st===3) {
      me.raw=mine.raw; stats(mine.raw,mine.best);
      text('tpNext', `${$('tpRank').textContent} · ${$('tpScore').textContent}`);
    }
    tick();
  }
  function destroy() {
    admitted = false; game = null; clearLine(); machine.destroy();
    document.removeEventListener('pointerdown',keepInput,true);
    document.removeEventListener('mousedown',keepInput,true);
    document.body.style.removeProperty('--tp-h'); document.body.style.removeProperty('--tp-y');
    $('vPlay').classList.remove('compact');
    window.visualViewport?.removeEventListener('resize',fit);
    window.visualViewport?.removeEventListener('scroll',fit);
    for (const k of ['compositionstart','compositionend','paste','drop','beforeinput','keydown','keyup','input','pointerdown']) input['on'+k]=null;
    $('tpSound').onclick = $('tpMachine').onclick = $('tpSubmit').onclick = $('tpSubmit').onpointerdown = null;
    for (const id of ['tpName','tpRank','tpGrade','tpScore','tpActual','tpCombo','tpTimer','tpPrompt','tpNext','tpHint']) text(id,'');
  }
  return {receive, tick, stale, destroy, unlock:()=>machine.unlock()};
}

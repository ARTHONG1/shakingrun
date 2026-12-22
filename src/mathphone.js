// 수학 레이스: 채점·진도는 STATE만 믿고, 방금 누른 문제는 피드백이 끝날 때까지 화면에 남긴다.
import { question } from './math.js';
import * as P from './net/proto.js';
import { contribution } from './chaseState.js';

const $ = id => document.getElementById(id);
function text(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}

// 실제 답을 누를 때만 오디오를 연다. 무음 기기에서도 채점·전송은 그대로 진행한다.
let audio;
function chime(ok, star) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    (star ? [659, 831, 988, 1319] : ok ? [659, 988] : [392, 523]).forEach((hz, i) => {
      const tone = audio.createOscillator(), gain = audio.createGain();
      const t = audio.currentTime + i * .085;
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.exponentialRampToValueAtTime(ok ? .085 : .045, t + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, t + .21);
      tone.connect(gain).connect(audio.destination);
      tone.start(t); tone.stop(t + .22);
    });
  } catch {}
}

export function mathPhone(online, publish, multiplier = () => 1) {
  const panel = $('mathPhone'), choices = $('mathChoices'), buttons = [...choices.children];
  let state, card, pending, starUntil = 0, until = 0, timeout, endAt = 0;

  function reset() {
    clearTimeout(timeout);
    state = card = pending = null;
    starUntil = until = endAt = 0;
    panel.dataset.star = 'off';
    choices.hidden = true;
    panel.dataset.feedback = '';
    text('mathPrompt', ''); text('mathFeedback', '');
    for (const b of buttons) { b.className = ''; b.disabled = true; }
  }

  // round는 8비트이고, 리셋 시에는 같은 round의 대기실을 거쳐 다음 출발 때 증가한다.
  function stale(m, mine) {
    if (!state) return false;
    if (state.round !== m.round) return ((m.round - state.round) & 255) >= 128;
    if (m.st === 0) return false;
    if (state.reset || m.st < state.st) return true;
    if (mine && state.mine && mine.seq !== state.mine.seq) return mine.seq < state.mine.seq;
    return m.st === state.st && m.tleft > state.tleft;
  }

  function receive(m, mine, me, full) {
    const now = performance.now();
    const same = state?.round === m.round;
    const back = same && m.st === 0 && (state.st !== 0 || state.reset);
    if (!same || (back && state.st !== 0)) reset();
    // 한 seq의 첫 패킷에서만 마감 시각을 정한다. 중복 방송으로 연장하거나,
    // 늦게 도착한 wait=0으로 로컬 오답 안내(2초)를 지우지 않는다.
    if (mine && state?.mine?.seq !== mine.seq) {
      until = Math.max(until, now + mine.wait);
      if (pending && mine.seq > pending.seq) pending = null;
      clearTimeout(timeout);
      if (until > now) timeout = setTimeout(tick, Math.ceil(until - now));
    }
    if (m.st === 2 && (state?.st !== 2 || m.tleft !== state.tleft)) endAt = now + m.tleft * 1000;
    // 버튼을 누른 직후에는 현재 배율로 피드백하고, 판정이 오면 반점까지 교사 값으로 바로잡는다.
    const prev = state?.mine;
    if (prev && mine?.raw > prev.raw && m.st === 2 && panel.dataset.feedback === 'correct') {
      const base = p => contribution(p) + (p.half ? .5 : 0) - p.stars;
      const gained = base(mine) - base(prev);
      text('mathFeedback', `정답! +${gained}점` + (mine.stars > prev.stars ? ' · 황금별 +1점!' : ''));
    }
    if (prev && mine?.stars > prev.stars && m.st === 2) {
      starUntil = now + 1800;
      chime(true, true);
    }
    state = { round: m.round, st: m.st, tleft: m.tleft, config: m.math, mine, me, full, reset: back };
    text('mathScore', `${mine?.raw ?? 0}개`);
    text('mathStars', `★ ${mine?.stars ?? 0}`);
    text('mathStreak', `${mine?.streak ?? 0}개`);
    tick();
  }

  function showQuestion({ config, mine }) {
    const q = question(config, mine.seed);
    card = { ...q, seq: mine.seq };
    panel.dataset.feedback = '';
    text('mathLabel', `${mine.seq + 1}번 문제${mine.review ? ' · 다시 도전!' : ''}`);
    text('mathStatus', ''); text('mathPrompt', q.prompt);
    const width = q.prompt.replace(/[가-힣]/g, 'aa').length;
    $('mathPrompt').className = width > 16 ? 'long' : width > 10 ? 'medium' : '';
    const longest = Math.max(...q.choices.map(c => c.length));
    choices.className = longest > 8 ? 'long' : longest > 5 ? 'medium' : '';
    buttons.forEach((b, i) => { b.className = ''; b.textContent = q.choices[i]; });
    choices.hidden = false;
  }

  function choose(i) {
    if (!state || state.st !== 2 || !online() || pending || buttons[i].disabled) return;
    const { mine, me } = state, now = performance.now();
    if (!mine || mine.seq !== card?.seq || now < until || now >= endAt) return;
    const ok = i === card.correct;
    pending = { seq: mine.seq, bytes: P.answer(me.id, me.round, mine.seq, i, me.tag), sent: now };
    until = now + (ok ? 400 : 2000);
    for (const b of buttons) b.disabled = true;
    buttons[card.correct].className = 'right';
    if (!ok) buttons[i].className = 'wrong';
    panel.dataset.feedback = ok ? 'correct' : 'wrong';
    text('mathFeedback', ok ? `정답! +${multiplier()}점` : `정답은 ${card.choices[card.correct]}`);
    publish(pending.bytes);
    if (!ok || (mine.streak + 1) % 3) chime(ok);
  }
  buttons.forEach((b, i) => { b.onclick = () => choose(i); });
  addEventListener('keydown', e => {
    if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
        panel.hidden || choices.hidden || !/^[1-4]$/.test(e.key) ||
        e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    choose(Number(e.key) - 1);
  });

  function tick() {
    if (!state) return;
    const { st, tleft, config, mine, full } = state;
    const now = performance.now(), connected = online();
    const left = st === 2 ? Math.max(0, (endAt - now) / 1000) : st === 3 ? 0 : config.duration;
    const seconds = Math.ceil(left);
    text('mathTimer', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    $('mathTimer').classList.toggle('last', st === 2 && seconds <= 10);
    $('bar').firstChild.style.transform = `scaleX(${left / config.duration})`;
    const star = st === 2 && now < starUntil;
    panel.dataset.star = star ? 'on' : 'off';
    if (pending && connected && st === 2 && now - pending.sent >= 500) {
      pending.sent = now;
      publish(pending.bytes);
    }
    if (card && st === 2 && mine && (now < until || pending)) return;
    if (mine && st === 2 && now >= until) {
      if (card?.seq !== mine.seq) showQuestion(state);
      const enabled = connected && left > 0;
      for (const b of buttons) b.disabled = !enabled;
      const hint = star ? '황금별 발동! 추가 가속 +1점' : `황금별까지 ${3 - mine.streak % 3}문제 남았어요!`;
      text('mathFeedback', !connected ? '다시 연결하는 중…' : left ? hint : '결과를 기다려요');
      return;
    }
    choices.hidden = true;
    for (const b of buttons) b.disabled = true;
    card = null;
    panel.dataset.feedback = '';
    text('mathPrompt', '');
    text('mathLabel', `수학 레이스 · ${config.grade}학년 · ${config.duration / 60}분`);
    const status = !mine ? (full ? '입장 대기 중' : '입장하는 중…')
      : st === 0 ? '출발을 기다려요!' : st === 1 ? `준비! ${Math.max(1, Math.ceil(tleft - 1))}`
      : st === 2 ? '다음 문제 준비 중…' : '경기 끝! 수고했어요';
    text('mathStatus', status);
    text('mathFeedback', !mine ? '' : st === 3 ? `정답 ${mine.raw}개 · 황금별 ${mine.stars}개 · 내 ${contribution(mine)}점` : '정답은 가속! 3연속마다 황금별 +1점');
  }
  return { stale, receive, tick, reset };
}

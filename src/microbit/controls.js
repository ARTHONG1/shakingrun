import { ShakeCounter } from '../motion.js';
import { openBoard } from './serial.js';

export function boardControls({ hit, stopPhone, resetPhone }) {
  const $ = id => document.getElementById(id);
  const panel = $('mbPanel'), button = $('mbConnect'), text = $('mbStatus');
  const counter = new ShakeCounter();
  let session, stage = 'practice', round, practice = 0, last = -1, prevA, prevB;
  const supported = !!navigator.serial?.requestPort;
  const hint = '폰은 그대로 흔들고, PC는 USB로 연결하세요.';
  function render() {
    if (panel.dataset.state !== 'ready') return;
    text.textContent = stage === 'practice' ? `연결됨 · 연습 ${practice}회 · B 초기화`
      : stage === 'race' ? '연결됨 · A로 아이템 사용' : '연결됨 · 마이크로비트';
  }
  function sample(t, xyz, a, b) {
    if (t <= last || t - last > 500) {
      counter.reset(); prevA = a; prevB = b;
    }
    last = t;
    if (stage === 'race' && a && !prevA) $('bItem').click();
    if (stage === 'practice' && b && !prevB) { practice = 0; render(); }
    prevA = a; prevB = b;
    if ((stage === 'race' || stage === 'practice') && counter.sample(xyz, t)) {
      if (stage === 'race') hit();
      else { practice++; render(); }
    }
  }
  function status(state, message) {
    panel.dataset.state = state;
    button.disabled = state === 'selecting' || state === 'closing';
    button.textContent = { selecting: '기기 선택 중…', waiting: '취소', ready: '연결 해제', closing: '해제 중…',
      closed: message ? '다시 연결' : '마이크로비트 연결' }[state];
    if (state === 'ready') render();
    else text.textContent = { selecting: '목록에서 micro:bit를 선택하세요.', waiting: '센서 신호 확인 중…',
      closing: 'USB 연결을 닫고 있어요.', closed: message || hint }[state];
    if (state === 'closed') { session = null; resetPhone(); }
  }
  function close() {
    if (!session) return;
    status('closing');
    session.stop();
  }
  button.onclick = () => {
    if (session) return close();
    stopPhone(); counter.reset(); last = -1; practice = 0;
    status('selecting');
    session = openBoard(navigator.serial, status, sample);
  };
  if (!supported) {
    button.hidden = true;
    text.textContent = '폰은 그대로 흔들어요. USB는 PC 크롬·엣지에서 지원해요.';
    if (matchMedia('(pointer: coarse)').matches) panel.hidden = true;
  } else text.textContent = hint;
  addEventListener('pagehide', close);
  return {
    get active() { return !!session; },
    update(enabled, playing, state, nextRound) {
      panel.hidden = !enabled || (!supported && matchMedia('(pointer: coarse)').matches);
      if (!enabled) close();
      const parent = playing ? $('vPlay') : $('vJoin');
      if (panel.parentElement !== parent) parent.append(panel);
      const next = !playing || state === 0 ? 'practice' : state === 2 ? 'race' : 'pause';
      if (stage !== next || round !== nextRound) {
        counter.reset();
        if (next === 'practice' && stage !== next) practice = 0;
        stage = next; round = nextRound; render();
      }
    },
    close,
  };
}

// 파일 없이 WebAudio로 합성하는 크리스마스 레이스 사운드.
// 바람 소리, 낮게 깔리는 드론, 템포가 바뀌는 리듬, 카운트다운과 효과음.

let ac, master, music, windGain, windFilter, started = false, muted = false;
let bpm = 104, nextBeat = 0, beatIdx = 0, intensity = 0, timerId = 0;

const SCALE = [0, 3, 5, 7, 10, 12, 15, 17]; // 마이너 펜타토닉 + 옥타브
const ROOT = 110; // A2

function noiseBuffer(sec) {
  const n = ac.sampleRate * sec, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = last * 4; }
  return b;
}

export function startAudio() {
  if (started) { ac.resume(); return; }
  started = true;
  ac = new AudioContext();
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 8;
  comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = 0.8; master.connect(comp);

  // 잔향: 소음이 감쇠하는 임펄스
  const conv = ac.createConvolver();
  const ir = ac.createBuffer(2, ac.sampleRate * 2.5, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  conv.buffer = ir;
  const wet = ac.createGain(); wet.gain.value = 0.25; conv.connect(wet); wet.connect(master);
  music = ac.createGain(); music.gain.value = 0.55; music.connect(master); music.connect(conv);

  // 바람
  const src = ac.createBufferSource(); src.buffer = noiseBuffer(6); src.loop = true;
  windFilter = ac.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
  windGain = ac.createGain(); windGain.gain.value = 0.22;
  src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
  src.start();
  const lfo = ac.createOscillator(); lfo.frequency.value = 0.07;
  const lg = ac.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(windFilter.frequency); lfo.start();

  // 드론 패드: 근음 + 5도, 살짝 어긋난 쌍
  for (const f of [ROOT / 2, ROOT * 0.75, ROOT]) {
    for (const det of [0, 0.4]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f + det;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const g = ac.createGain(); g.gain.value = 0.018;
      o.connect(lp); lp.connect(g); g.connect(music); o.start();
    }
  }
  nextBeat = ac.currentTime + 0.1;
  timerId = setInterval(schedule, 25);
}

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function kick(t, v = 1) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  env(g, t, 0.002, 0.7 * v, 0.28);
  o.connect(g); g.connect(music); o.start(t); o.stop(t + 0.4);
}
function hat(t, v = 1) {
  const s = ac.createBufferSource(); s.buffer = hat.buf || (hat.buf = (() => {
    const b = ac.createBuffer(1, ac.sampleRate * 0.1, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })());
  const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
  const g = ac.createGain(); env(g, t, 0.001, 0.12 * v, 0.05);
  s.connect(hp); hp.connect(g); g.connect(music); s.start(t);
}
function shaker(t, v = 1) {
  const s = ac.createBufferSource(); s.buffer = hat.buf;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 2;
  const g = ac.createGain(); env(g, t, 0.01, 0.07 * v, 0.07);
  s.connect(bp); bp.connect(g); g.connect(music); s.start(t);
}
function pluck(t, semi, v = 1, dur = 0.35) {
  const f = ROOT * 2 * Math.pow(2, semi / 12);
  const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
  const o2 = ac.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.002;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + dur);
  const g = ac.createGain(); env(g, t, 0.004, 0.13 * v, dur);
  const g2 = ac.createGain(); g2.gain.value = 0.25;
  o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(music);
  o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
}
function bass(t, semi, dur) {
  const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = (ROOT / 2) * Math.pow(2, semi / 12);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 4;
  const g = ac.createGain(); env(g, t, 0.01, 0.22, dur);
  o.connect(lp); lp.connect(g); g.connect(music); o.start(t); o.stop(t + dur + 0.1);
}

// 결정적인 멜로디 패턴(시드 없는 고정 배열)
const MEL = [0, -1, 3, -1, 5, 4, 3, -1, 2, -1, 3, 5, 7, -1, 5, 3];
const BASS = [0, 0, 0, 0, 5, 5, 3, 3];

function schedule() {
  if (!ac) return;
  const spb = 60 / bpm / 4; // 16분음표
  while (nextBeat < ac.currentTime + 0.12) {
    const t = nextBeat, i = beatIdx % 16, bar = Math.floor(beatIdx / 16);
    if (intensity > 0) {
      if (i % 4 === 0) kick(t, i === 0 ? 1 : 0.8);
      if (intensity > 1 && i % 4 === 2) kick(t, 0.5);
      if (i % 2 === 1) hat(t, intensity > 1 ? 1.2 : 0.7);
      shaker(t, (i % 4 === 2 ? 1 : 0.5) * intensity);
      if (i % 8 === 0) bass(t, BASS[(bar * 2 + i / 8) % 8], spb * 7);
      const m = MEL[(i + bar * 3) % 16];
      if (m >= 0 && (intensity > 1 || i % 2 === 0)) pluck(t, SCALE[m] + (bar % 4 === 3 ? 2 : 0), 0.8);
    } else if (i === 0 && bar % 2 === 0) {
      pluck(t, SCALE[[0, 3, 4, 2][(bar / 2) % 4]], 0.5, 1.6);
    }
    nextBeat += spb;
    beatIdx++;
  }
}

/** state: 'intro' | 'countdown' | 'race' | 'fever' | 'finish' */
export function setMusicState(state) {
  if (!ac) return;
  const t = ac.currentTime;
  if (state === 'race') { intensity = 1; bpm = 118; }
  else if (state === 'fever') { intensity = 2; bpm = 140; }
  else { intensity = 0; bpm = 104; }
  windGain.gain.setTargetAtTime(state === 'race' || state === 'fever' ? 0.12 : 0.22, t, 1);
}

export function beep(go = false) {
  if (!ac) return;
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.value = go ? 1320 : 660;
  env(g, t, 0.005, 0.18, go ? 0.7 : 0.25);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 1);
}

export function whoosh() {
  if (!ac) return;
  const t = ac.currentTime;
  const s = ac.createBufferSource(); s.buffer = hat.buf || noiseBuffer(0.5);
  const s2 = ac.createBufferSource(); s2.buffer = noiseBuffer(0.6);
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
  const g = ac.createGain(); env(g, t, 0.15, 0.25, 0.3);
  s2.connect(bp); bp.connect(g); g.connect(master); s2.start(t);
}

export function fanfare() {
  if (!ac) return;
  const t = ac.currentTime;
  [0, 4, 7, 12, 7, 12, 16].forEach((s, k) => pluck(t + k * 0.13, s + 12, 1.2, k === 6 ? 1.4 : 0.3));
  for (let k = 0; k < 3; k++) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = ROOT * 4 * Math.pow(2, [0, 4, 7][k] / 12);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    env(g, t + 0.8, 0.1, 0.06, 2.2);
    o.connect(lp); lp.connect(g); g.connect(music); o.start(t + 0.8); o.stop(t + 3.2);
  }
}

// --- 아이템전 효과음
/** 종소리 한 번: 비정수 배음이 섞인 사인파 */
function bell(t, f, v = 1, dur = 0.6) {
  for (const [m, a] of [[1, 1], [2.76, 0.45], [5.4, 0.22]]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = f * m;
    env(g, t, 0.002, 0.09 * v * a, dur / m);
    o.connect(g); g.connect(music); o.start(t); o.stop(t + dur + 0.1);
  }
}
/** 산타 등장: 방울 짤랑 + '징글벨' 첫 소절 */
export function sleighBells() {
  if (!ac) return;
  const t = ac.currentTime + 0.05;
  for (let k = 0; k < 36; k++) {
    const s = ac.createBufferSource(); s.buffer = hat.buf || noiseBuffer(0.2);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6000 + Math.random() * 3000; bp.Q.value = 8;
    const g = ac.createGain(); env(g, t + k * 0.085, 0.002, 0.16 * (k % 2 ? 0.6 : 1), 0.12);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t + k * 0.085);
  }
  const E = 659.3, G = 784, C = 523.3, D = 587.3;
  [[E, 0], [E, 1], [E, 2], [E, 4], [E, 5], [E, 6], [E, 8], [G, 9], [C, 10], [D, 11], [E, 12]].forEach(([f, b]) => bell(t + 0.4 + b * 0.18, f, b === 12 ? 1.4 : 1, b === 12 ? 1.6 : 0.5));
}
/** 선물이 머리 위에 닿을 때: 뿅 + 반짝 */
export function giftPop() {
  if (!ac) return;
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(1300, t + 0.09);
  env(g, t, 0.003, 0.22, 0.14);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3);
  [12, 16, 19, 24].forEach((s, k) => bell(t + 0.06 + k * 0.05, 523.3 * Math.pow(2, s / 12), 0.7, 0.4));
}
/** 아이템 사용 */
export function itemUse(item) {
  if (!ac) return;
  const t = ac.currentTime;
  if (item === 3) { // 눈덩이: 휙 던지는 소리
    const s = ac.createBufferSource(); s.buffer = noiseBuffer(0.5);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(600, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.3);
    const g = ac.createGain(); env(g, t, 0.05, 0.35, 0.3);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t);
  } else if (item === 4) { // 눈보라: 길게 휘몰아치는 바람
    const s = ac.createBufferSource(); s.buffer = noiseBuffer(2);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(300, t); bp.frequency.linearRampToValueAtTime(1800, t + 0.8); bp.frequency.linearRampToValueAtTime(500, t + 1.8);
    const g = ac.createGain(); env(g, t, 0.3, 0.5, 1.5);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t);
  } else {
    // 좋은 효과: 아이템마다 다른 상승 아르페지오
    const arp = { 1: [0, 4, 7, 12, 16], 2: [0, 7, 12], 5: [0, 5, 9, 12], 6: [0, 4, 7, 11, 14, 19, 24] }[item] || [0, 7];
    arp.forEach((s, k) => bell(t + k * 0.055, 523.3 * Math.pow(2, s / 12), 0.9, 0.5));
    if (item === 1) sleighShake(t, 1.2);
  }
}
function sleighShake(t, sec) {
  for (let k = 0; k < sec / 0.07; k++) {
    const s = ac.createBufferSource(); s.buffer = hat.buf || noiseBuffer(0.2);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7000; bp.Q.value = 6;
    const g = ac.createGain(); env(g, t + k * 0.07, 0.002, 0.08, 0.08);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t + k * 0.07);
  }
}
/** 공격 결과: 1 맞음(퍽), 2 방패(땡), 3 별(튕김) */
export function hitSfx(res) {
  if (!ac) return;
  const t = ac.currentTime;
  if (res === 1) {
    const s = ac.createBufferSource(); s.buffer = noiseBuffer(0.4);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(200, t + 0.25);
    const g = ac.createGain(); env(g, t, 0.003, 0.7, 0.25);
    s.connect(lp); lp.connect(g); g.connect(master); s.start(t);
    kick(t, 0.6);
  } else if (res === 2) {
    bell(t, 880, 1.6, 0.9); bell(t + 0.08, 1318.5, 1.2, 0.7);
  } else {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(1800, t + 0.15); o.frequency.exponentialRampToValueAtTime(900, t + 0.3);
    env(g, t, 0.005, 0.25, 0.3);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.5);
  }
}

export function toggleMute() {
  if (!ac) return muted;
  muted = !muted;
  master.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.05);
  return muted;
}

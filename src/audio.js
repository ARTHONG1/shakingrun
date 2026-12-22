// Web Audio만으로 연주. 음량은 교사 브라우저에만 저장하고, 전송하지 않는다.
import { songs, chords, notes } from './carols.js';
let ac, master, music, effects, duck, part, windGain, windFilter, muted = false;
let state = 'home', cursor = 0, next = 0;
let windBuffer, adventure;
const ROOT = 130.8128; // C3
const levels = { bgm: 65, sfx: 75 };
try {
  const saved = JSON.parse(localStorage.getItem('sr_mix'));
  for (const k in levels) if (Number.isInteger(saved?.[k]) && saved[k] >= 0 && saved[k] <= 100) levels[k] = saved[k];
} catch {}
export function setVolume(kind, value) {
  if (!Object.hasOwn(levels, kind) || !Number.isFinite(value)) return;
  levels[kind] = Math.max(0, Math.min(100, value));
  try { localStorage.setItem('sr_mix', JSON.stringify(levels)); } catch {}
  if (ac) (kind === 'bgm' ? music : effects).gain.setTargetAtTime(levels[kind]/100, ac.currentTime, .015);
}
export function mix() {
  return { ...levels, muted, state, song:songs[state]?.title || '카운트다운' };
}

// 시연 영상이 나오는 동안 캐럴과 바람 소리를 멈춘다. 반환한 함수를 부르면 멈춘 곳부터 이어진다.
export function pause() {
  if (ac?.state !== 'running') return () => {};
  ac.suspend();
  return () => ac.resume();
}

function noiseBuffer(sec) {
  const n = ac.sampleRate * sec, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = last * 4; }
  return b;
}

export function startAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new AudioContext(); } catch { return; }
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 8;
  comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = 0.8; master.connect(comp);

  music = ac.createGain(); music.gain.value = levels.bgm / 100; music.connect(master);
  effects = ac.createGain(); effects.gain.value = levels.sfx / 100; effects.connect(master);
  duck = ac.createGain(); duck.connect(music);
  // 잔향: 소음이 감쇠하는 임펄스
  const conv = ac.createConvolver();
  const ir = ac.createBuffer(2, ac.sampleRate * 2.5, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  conv.buffer = ir;
  const wet = ac.createGain(); wet.gain.value = 0.15; conv.connect(wet); wet.connect(music);
  duck.connect(conv);
  hat.buf = ac.createBuffer(1, ac.sampleRate * 0.12, ac.sampleRate);
  const data = hat.buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // 바람
  windBuffer = noiseBuffer(6);
  const src = ac.createBufferSource(); src.buffer = windBuffer; src.loop = true;
  windFilter = ac.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
  windGain = ac.createGain(); windGain.gain.value = 0.22;
  src.connect(windFilter); windFilter.connect(windGain); windGain.connect(effects);
  src.start();
  const lfo = ac.createOscillator(); lfo.frequency.value = 0.07;
  const lg = ac.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(windFilter.frequency); lfo.start();

  setMusicState(state);
  setInterval(schedule, 40);
}

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function kick(t, v = 1, bus = part) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  env(g, t, 0.002, 0.48 * v, 0.28);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.4);
}
function hat(t, v = 1) {
  const s = ac.createBufferSource(); s.buffer = hat.buf;
  const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
  const g = ac.createGain(); env(g, t, 0.001, 0.12 * v, 0.05);
  s.connect(hp); hp.connect(g); g.connect(part); s.start(t);
}
function shaker(t, v = 1) {
  const s = ac.createBufferSource(); s.buffer = hat.buf;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 2;
  const g = ac.createGain(); env(g, t, 0.01, 0.07 * v, 0.07);
  s.connect(bp); bp.connect(g); g.connect(part); s.start(t);
}
function pluck(t, semi, v = 1, dur = 0.35, bus = part) {
  const f = ROOT * 2 * Math.pow(2, semi / 12);
  const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
  const o2 = ac.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.002;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + dur);
  const g = ac.createGain(); env(g, t, 0.004, 0.13 * v, dur);
  const g2 = ac.createGain(); g2.gain.value = 0.25;
  o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(bus);
  o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
}
function bass(t, semi, dur) {
  const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = (ROOT / 2) * Math.pow(2, semi / 12);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 4;
  const g = ac.createGain(); env(g, t, 0.01, 0.16, dur);
  o.connect(lp); lp.connect(g); g.connect(part); o.start(t); o.stop(t + dur + 0.1);
}

// 화음의 세 음은 짧은 활처럼 포개고, 피버에서는 밝은 금관으로 바꾼다.
function pad(t, chord, length, bright, bus = part) {
  for (const semi of chord) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = bright ? 'sawtooth' : 'triangle';
    o.frequency.value = ROOT * 2 * 2 ** (semi/12);
    const lp = ac.createBiquadFilter(); lp.frequency.value = bright ? 1450 : 850;
    const peak = bright ? .027 : .034;
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(peak,t + .055);
    g.gain.linearRampToValueAtTime(peak*.68,t + length*.73);
    g.gain.linearRampToValueAtTime(0,t + length);
    o.connect(lp); lp.connect(g); g.connect(bus);
    o.start(t); o.stop(t + length + .01);
  }
}
function play(song, tick, t, step) {
  const width = song.beats * 2, i = tick % width, bar = Math.floor(tick/width);
  const [line, harmony] = song.bars[bar % song.bars.length];
  const span = width / harmony.length;
  const chord = chords[harmony[Math.floor(i/span)]];
  const fever = state === 'fever', run = fever || state === 'race';
  const box = state === 'home' || (state === 'intro' && bar % 8 < 4);
  const note = notes[line[i]];
  if (note !== undefined) {
    let n = 1;
    while (line[i+n] === '-') n++;
    const length = Math.min(1.7, step * (n + 1.2));
    if (!box) pluck(t, 12 + note, run ? 1.06 : .78, length);
    if (box || i % 4 === 0 || fever) bell(t, ROOT*4 * 2 ** (note/12), box ? .93 : .48, length+.23, part);
  }
  if (i % span === 0) {
    if (state !== 'home') pad(t, chord, step*span, fever);
    if (run || state === 'finish') bass(t, chord[0], step*2.8);
  }
  if (i % 2 || state === 'home') {
    const h = chord[[0,2,1,2][(i + bar) % 4]];
    pluck(t, h, run ? .32 : .26, step*2.2);
  }
  if (run) {
    if (i % 2 === 0) kick(t, i === 0 ? .85 : .58);
    else hat(t, fever ? .88 : .62);
    shaker(t, i % 2 ? .45 : .85);
    if (fever) shaker(t + step/2, .56);
    if (i % 4 === 2) bass(t, chord[2], step*1.6);
  } else if (state === 'intro' && i % 2) shaker(t, .42);
}
function schedule() {
  const song = songs[state];
  if (!song || ac.state !== 'running') return;
  const now = ac.currentTime, step = 30/song.bpm;
  if (cue && now >= cue.until) cutCue(now);
  // 백그라운드 탭에서 돌아올 때 지나간 음을 한 번에 재생하지 않는다.
  if (next < now - .05) {
    const skip = Math.ceil((now - next)/step);
    next += skip*step; cursor += skip;
  }
  while (next < now + .13) {
    if (!muted && levels.bgm) play(song, cursor, Math.max(now, next), step);
    cursor++; next += step;
  }
}
export function setMusicState(value) {
  if (!ac || (part && state === value)) return;
  if (cue && value !== 'finish') ceremonyCue('stop');
  state = value;
  const t = ac.currentTime;
  // 재시작하면 이전 경기의 예약음도 함께 감쇠시킨다.
  if (adventure && (state === 'intro' || state === 'home' || state === 'countdown')) {
    adventure.gain.setTargetAtTime(0, t, .015);
    adventure = null;
  }
  if (part) {
    const old = part;
    old.gain.cancelScheduledValues(t);
    old.gain.setTargetAtTime(0, t, .025);
    setTimeout(() => old.disconnect(), 250);
  }
  part = ac.createGain(); part.connect(duck);
  // 종료 프레임에 intro가 먼저 왔다면 큐의 페이드와 캐럴 복귀 시점을 유지한다.
  if (!cue) {
    duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(1,t,.05);
    windGain.gain.setTargetAtTime(state === 'countdown' ? .06 : .12, t, .3);
    cursor = 0;
    next = t + (state === 'finish' && levels.sfx ? 1.52 : .04);
  }
  schedule();
}
export function beep(go = false) {
  if (!ac) return;
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.value = go ? 1320 : 660;
  env(g, t, 0.005, 0.18, go ? 0.7 : 0.25);
  o.connect(g); g.connect(effects); o.start(t); o.stop(t + 1);
}

export function whoosh() {
  if (!ac) return;
  const t = ac.currentTime;
  const s2 = ac.createBufferSource(); s2.buffer = noiseBuffer(0.6);
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
  const g = ac.createGain(); env(g, t, 0.15, 0.25, 0.3);
  s2.connect(bp); bp.connect(g); g.connect(effects); s2.start(t);
}

export function medalBell() {
  if (!ac) return;
  bell(ac.currentTime, 784, .8, 1.15);
  bell(ac.currentTime + .14, 1046.5, .7, 1.35);
}

export function fanfare() {
  if (!ac) return;
  const t = ac.currentTime;
  [0, 4, 7, 12, 7, 12, 16].forEach((s, k) => pluck(t + k * 0.13, s + 12, 0.85, k === 6 ? 1.4 : 0.3, effects));
  for (let k = 0; k < 3; k++) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = ROOT * 4 * Math.pow(2, [0, 4, 7][k] / 12);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    env(g, t + 0.8, 0.1, 0.06, 2.2);
    o.connect(lp); lp.connect(g); g.connect(effects); o.start(t + 0.8); o.stop(t + 3.2);
  }
}

// --- 설원 모험. 긴 바람과 짧은 마찰음은 기존 소음 버퍼를 나눠 쓴다.
function rush(t, from, to, attack, length, peak) {
  const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = length <= .12 ? hat.buf : windBuffer;
  bp.type = 'bandpass'; bp.Q.value = .8;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.linearRampToValueAtTime(0, t + length);
  s.connect(bp); bp.connect(g); g.connect(adventure);
  s.start(t, s.buffer === windBuffer ? Math.random() * 3 : 0); s.stop(t + length);
}

// 숨을 불어넣듯 음높이와 세기를 함께 올린 뒤 꼬리를 휘어 준다.
function glide(t, from, crest, to, attack, length, peak, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(crest, t + attack);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.linearRampToValueAtTime(peak * .65, t + length * .7);
  g.gain.linearRampToValueAtTime(0, t + length);
  o.connect(g); g.connect(adventure); o.start(t); o.stop(t + length);
}

/** 장면당 한 번 호출. 마지막 다섯 초의 심장 박동만 초마다 한 번씩 호출한다. */
export function adventureCue(kind) {
  if (ac?.state !== 'running' || muted || !levels.sfx) return;
  const t = ac.currentTime;
  if (kind === 'hush') {
    // 현재 캐럴만 숨긴다. 시상식과 산타가 쓰는 duck에는 손대지 않는다.
    if (cue || state === 'finish') return;
    part.gain.cancelScheduledValues(t);
    part.gain.setTargetAtTime(.1, t, .045);
    part.gain.setTargetAtTime(1, t + .9, .07);
    return;
  }
  if (!adventure) { adventure = ac.createGain(); adventure.connect(effects); }
  if (kind === 'avalanche') {
    rush(t, 165, 55, .34, 1.88, .68);
    glide(t, 92, 68, 37, .28, 1.35, .12, 'triangle');
    rush(t + .18, 410, 2450, .55, 1.45, .72);
    rush(t + .75, 2100, 320, .12, .93, .43);
  } else if (kind === 'express') {
    // 두 관의 기적과 점점 빨라지는 레일 이음매 소리.
    rush(t, 820, 2700, .13, 1.08, .42);
    glide(t, 344, 392, 374, .14, .92, .105, 'triangle');
    glide(t + .04, 469, 524, 499, .1, .83, .068);
    for (let i = 0; i < 4; i++) {
      const at = t + .18 + i * (.355 - i * .018);
      glide(at, 220, 153, 82, .004, .082, .105, 'triangle');
      rush(at, 1680, 450, .003, .09, .31);
      rush(at + .096, 3100, 950, .003, .071, .23);
    }
  } else if (kind === 'whale') {
    glide(t, 142, 328, 194, .51, 1.62, .105);
    glide(t + .03, 284, 656, 388, .48, 1.59, .037);
    rush(t, 480, 2150, .09, .62, .49);
    rush(t + 1.08, 2100, 240, .14, .76, .62);
    for (let i = 0; i < 4; i++) rush(t + 1.24 + i * .075, 4200, 980, .008, .1, .16 - i * .025);
  } else if (kind === 'kingdom') {
    for (const [dt, n, len] of [[0, 7, .24], [.27, 12, .18], [.48, 16, .72]]) {
      horn(t + dt, n, len, .83, adventure);
      bell(t + dt, ROOT * 4 * 2 ** (n / 12), .88, len + .43, adventure);
    }
    pad(t + .48, [0, 7, 12], .85, true, adventure);
  } else if (kind === 'hero') {
    glide(t, 330, 784, 1047, .095, .18, .125, 'triangle');
    bell(t + .13, 1046.5, .93, .5, adventure);
    bell(t + .2, 1568, .68, .46, adventure);
  } else if (kind === 'miracle') {
    // 별이 떠오르고 트리 꼭대기에서 작은 빛으로 흩어진다.
    pad(t, [0, 7, 16], 1.46, false, adventure);
    [0, 4, 7, 12, 16, 19].forEach((n, i) => pluck(t + i * .115, n + 12, .68, .54, adventure));
    [1046.5, 2093, 1568, 2637, 2093].forEach((f, i) => bell(t + .72 + i * .09, f, .92 - i * .12, .8, adventure));
  } else if (kind === 'pulse') {
    glide(t, 128, 92, 48, .014, .18, .255, 'triangle');
  } else if (kind === 'shutter') {
    // 셔터 막이 닫혔다 열리고, 뒤늦게 불꽃이 터진다.
    rush(t, 6100, 1400, .002, .041, .54);
    glide(t, 490, 310, 154, .003, .052, .13, 'triangle');
    rush(t + .069, 3600, 720, .002, .062, .46);
    rush(t + .21, 380, 1850, .018, .52, .42);
    [1318.5, 2093, 1568, 2637, 3136].forEach((f, i) => {
      const at = t + .235 + i * .067;
      rush(at, 7200, 2200, .002, .055, .14);
      bell(at, f, .56 - i * .06, .62, adventure);
    });
  }
}

// --- 설원 시상식. 한 컷 안에서만 예약하고, 다음 컷에서 두 채널을 함께 페이드아웃한다.
let cue;
function cutCue(t) {
  for (const bus of [cue.score, cue.foley]) {
    bus.gain.setValueAtTime(1, t);
    bus.gain.linearRampToValueAtTime(0, t + .015);
    setTimeout(() => bus.disconnect(), 80);
  }
  cue = null;
}

// 눈을 누르는 짧은 저음과 부서지는 얼음. 좌우 발의 음색을 달리한다.
function snowStep(t, v, right, bus) {
  const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = hat.buf; bp.type = 'bandpass'; bp.Q.value = .8;
  bp.frequency.setValueAtTime(right ? 3300 : 2400, t);
  bp.frequency.exponentialRampToValueAtTime(540, t + .1);
  env(g, t, .006, .28 * v, .11);
  s.connect(bp); bp.connect(g); g.connect(bus); s.start(t);
  const o = ac.createOscillator(), low = ac.createGain();
  o.frequency.setValueAtTime(right ? 185 : 156, t);
  o.frequency.exponentialRampToValueAtTime(62, t + .095);
  env(low, t, .004, .2 * v, .13);
  o.connect(low); low.connect(bus); o.start(t); o.stop(t + .14);
}

// 어택에서만 배음이 피어나는 호른. 도·미·솔을 한 음씩 모아 마지막 사진에서 합친다.
function horn(t, semi, length, v, bus) {
  const o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.value = ROOT * 2 * 2 ** (semi / 12);
  lp.frequency.setValueAtTime(620, t);
  lp.frequency.linearRampToValueAtTime(2350, t + .065);
  lp.frequency.exponentialRampToValueAtTime(750, t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(.095 * v, t + .04);
  g.gain.linearRampToValueAtTime(.062 * v, t + length * .62);
  g.gain.linearRampToValueAtTime(0, t + length);
  o.connect(lp); lp.connect(g); g.connect(bus); o.start(t); o.stop(t + length);
}

/** 각 큐는 단독 재생 가능. 짧은 경기·공동 순위는 실제 컷이 악보보다 우선한다. */
export function ceremonyCue(kind, rank = 0) {
  if (!ac) return;
  const t = ac.currentTime;
  const replay = rank === 1 ? 2.6 : rank === 2 ? 1.8 : 1.65;
  // 다음 신호가 생략돼도 캐럴이 돌아오도록 오디오 시계에 복귀 시점을 둔다.
  const hold = { intro: 2.4, replay: replay + .2, land: 1, reveal: rank === 1 ? 2.8 : 1.95, finale: 1.95 };
  const stop = kind === 'stop';
  if (stop ? !cue : !Object.hasOwn(hold, kind)) return;
  if (cue) cutCue(t);
  duck.gain.cancelScheduledValues(t);
  duck.gain.setTargetAtTime(stop ? 1 : 0, t, .045);
  windGain.gain.cancelScheduledValues(t);
  const wind = state === 'countdown' ? .06 : .12;
  const hush = kind === 'land' && rank === 1;
  windGain.gain.setTargetAtTime(hush ? 0 : wind, t, .045);
  if (stop) {
    if (!cursor) next = t + .04;
    return;
  }
  const until = t + hold[kind];
  cursor = 0; next = until;
  duck.gain.setTargetAtTime(1, until - .05, .08);
  if (hush) windGain.gain.setTargetAtTime(wind, until, .2);
  const score = ac.createGain(), foley = ac.createGain();
  score.connect(music); foley.connect(effects);
  cue = { score, foley, until };
  if (muted) return;

  if (kind === 'intro') {
    [0, .26, .6, 1.06, 1.68].forEach((dt, i) => snowStep(t + dt, 1 - i * .16, i % 2, foley));
  } else if (kind === 'replay') {
    // 보폭이 길어지며 슬로 모션으로. 우승 장면에서만 호른으로 도미넌트를 쌓는다.
    [0, .14, .29, .47, .69].forEach((beat, i) => snowStep(t + beat * replay, .45 + i * .09, i % 2, foley));
    const run = rank === 1 ? [-5, 2, 7, 9, 14] : rank === 2 ? [-3, 4, 9, 12] : [-7, 0, 7];
    run.forEach((n, i) => pluck(t + replay * (.08 + .72 * i / run.length), n, .54 + i * .06, .55, score));
    if (rank === 1) horn(t + 1.42, -5, 1.12, .92, score);
  } else if (kind === 'land') {
    snowStep(t, 1.35, false, foley);
    if (rank === 3) kick(t, .85, foley);
    // 1위는 착지음 뒤 트로피를 들기까지 정적을 남긴다.
  } else if (kind === 'reveal') {
    if (rank === 1) {
      kick(t, .86, foley);
      pad(t, [-12, -5, 0, 4, 7], 2.38, true, score);
      horn(t, 0, 2.24, 1, score);
      horn(t, -5, 1.15, .9, score);
      // 트로피가 올라갈 때 솔–미–솔–높은 도. 종은 호른 한 옥타브 위.
      for (const [dt, n, len] of [[0, 7, .52], [.57, 4, .2], [.78, 7, .24], [1.04, 12, 1.35]]) {
        horn(t + dt, n, len, 1, score);
        bell(t + dt, ROOT * 4 * 2 ** (n/12), .85, n === 12 ? 1.46 : .72, foley);
      }
    } else if (rank === 2) {
      pad(t, [-3, 4, 9], 1.48, false, score);
      horn(t, 0, .31, 1, score); horn(t + .28, 4, 1.18, 1, score);
      bell(t, ROOT * 4, .75, .75, foley); bell(t + .28, ROOT * 4 * 2 ** (4/12), .93, 1.3, foley);
    } else {
      horn(t, 0, 1.18, 1, score);
      bell(t, ROOT * 4, .83, 1.28, foley);
    }
  } else if (kind === 'finale') {
    [0, 4, 7].forEach((n, i) => {
      horn(t + i * .18, n, 1.8 - i * .18, .86, score);
      bell(t + i * .18, ROOT * 4 * 2 ** (n/12), .79, 1.3, foley);
    });
    pad(t + .36, [-12, -5, 12], 1.48, false, score);
  }
}

// --- 아이템전 효과음
/** 종소리 한 번: 비정수 배음이 섞인 사인파 */
function bell(t, f, v = 1, dur = 0.6, bus = effects) {
  for (const [m, a] of [[1, 1], [2.76, 0.45], [5.4, 0.22]]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = f * m;
    env(g, t, 0.002, 0.09 * v * a, dur / m);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.1);
  }
}
/** 산타 등장: 방울 짤랑 + '징글벨' 첫 소절 */
export function sleighBells() {
  if (!ac) return;
  const t = ac.currentTime + 0.05;
  if (levels.sfx > 0) {
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(.23, t, .06);
    duck.gain.setTargetAtTime(1, t + 2.9, .26);
  }
  for (let k = 0; k < 36; k++) {
    const s = ac.createBufferSource(); s.buffer = hat.buf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6000 + Math.random() * 3000; bp.Q.value = 8;
    const g = ac.createGain(); env(g, t + k * 0.085, 0.002, 0.16 * (k % 2 ? 0.6 : 1), 0.12);
    s.connect(bp); bp.connect(g); g.connect(effects); s.start(t + k * 0.085);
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
  o.connect(g); g.connect(effects); o.start(t); o.stop(t + 0.3);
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
    s.connect(bp); bp.connect(g); g.connect(effects); s.start(t);
  } else if (item === 4) { // 눈보라: 길게 휘몰아치는 바람
    const s = ac.createBufferSource(); s.buffer = noiseBuffer(2);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(300, t); bp.frequency.linearRampToValueAtTime(1800, t + 0.8); bp.frequency.linearRampToValueAtTime(500, t + 1.8);
    const g = ac.createGain(); env(g, t, 0.3, 0.5, 1.5);
    s.connect(bp); bp.connect(g); g.connect(effects); s.start(t);
  } else {
    // 좋은 효과: 아이템마다 다른 상승 아르페지오
    const arp = { 1: [0, 4, 7, 12, 16], 2: [0, 7, 12], 5: [0, 5, 9, 12], 6: [0, 4, 7, 11, 14, 19, 24] }[item] || [0, 7];
    arp.forEach((s, k) => bell(t + k * 0.055, 523.3 * Math.pow(2, s / 12), 0.9, 0.5));
    if (item === 1) sleighShake(t, 1.2);
  }
}
function sleighShake(t, sec) {
  for (let k = 0; k < sec / 0.07; k++) {
    const s = ac.createBufferSource(); s.buffer = hat.buf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7000; bp.Q.value = 6;
    const g = ac.createGain(); env(g, t + k * 0.07, 0.002, 0.08, 0.08);
    s.connect(bp); bp.connect(g); g.connect(effects); s.start(t + k * 0.07);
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
    s.connect(lp); lp.connect(g); g.connect(effects); s.start(t);
    kick(t, 0.6, effects);
  } else if (res === 2) {
    bell(t, 880, 1.6, 0.9); bell(t + 0.08, 1318.5, 1.2, 0.7);
  } else {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(1800, t + 0.15); o.frequency.exponentialRampToValueAtTime(900, t + 0.3);
    env(g, t, 0.005, 0.25, 0.3);
    o.connect(g); g.connect(effects); o.start(t); o.stop(t + 0.5);
  }
}

export function toggleMute() {
  if (!ac) return muted;
  muted = !muted;
  master.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.05);
  return muted;
}

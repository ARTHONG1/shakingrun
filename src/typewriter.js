// 두벌식 활자와 실제 키의 대응. 모바일 IME에서는 마지막 음절 안에서만 바뀌기도 한다.
const alphabet = 'QWERTYUIOPASDFGHJKLZXCVBNM';
const jamo = 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ';
const symbols = { ',': 'Comma', '.': 'Period', '?': 'Slash', '/': 'Slash', '!': 'Digit1', ' ': 'Space' };
const initials = 'RRSEEFAQQTTDWWCZXVG';
const vowels = 'K O I O J P U P H HK HO HL Y N NJ NP NL B M ML L'.split(' ');
const finals = ' R R RT S SW SG E F FR FA FQ FT FX FV FG A Q QT T T D W C Z X V G'.split(' ');

function strokes(c) {
  if (!c) return '';
  const n = c.charCodeAt(0) - 0xac00;
  if (n >= 0 && n < 11172) return initials[Math.floor(n / 588)] + vowels[Math.floor(n / 28) % 21] + finals[n % 28];
  const i = jamo.indexOf(c);
  if (i >= 0) return alphabet[i];
  return 'REQTWOP'['ㄲㄸㅃㅆㅉㅒㅖ'.indexOf(c)] || c.toUpperCase();
}

function inferredKey(previous, value) {
  let i = 0;
  while (i < value.length && previous[i] === value[i]) i++;
  const before = strokes(previous[i]), after = strokes(value[i]);
  if (previous.length > value.length || (previous.length === value.length && before.length > after.length)) return 'Backspace';
  // 받침이 다음 글자 초성으로 넘어가면 새로 입력한 것은 뒤 음절의 모음이다.
  const c = value.length > previous.length && previous[i] ? value[i + 1] : value[i];
  return symbols[c] || 'Key' + strokes(c).slice(-1);
}

// 그림의 좌우 부품은 같은 금형을 사용한다. 여러 기계가 한 문서에 있어도 도료 ID가 겹치지 않는다.
let serial = 0;
const repeat = (count, draw) => Array.from({length: count}, (_, i) => draw(i)).join('');
const mirror = part => `${part}<g transform="translate(800 0) scale(-1 1)">${part}</g>`;
function metal(id, colors, horizontal = false) {
  const stops = colors.split(' ');
  return `<linearGradient id="tw-${id}" x2="${+horizontal}" y2="${+!horizontal}">
    ${stops.map((s, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="#${s}"/>`).join('')}
  </linearGradient>`;
}

function paints() {
  return `<defs>
    ${metal('gold', 'fff1a6 ffd572 98551c fff3b2 e49d3f 7d411b')}
    ${metal('rim', 'a16226 ffee9b c48237 fff9c6 e09d40 985520 ffd978 ffffcd aa6123', true)}
    ${metal('steel', '2e4459 8298a3 f6fdff 718891 31404c 9eb4b8')}
    ${metal('rubber', '161923 566573 333e49 141e2c 070f19 303138')}
    ${metal('enamel', 'a3fff1 34d9c5 15a8a2 087c81 086875 0b5569 00334b')}
    ${metal('flank', '07364c 02747c 20bba9 94fbe3 13a99f 06606d 03283e', true)}
    ${metal('lip', 'a0ffea 32c2ae 0b918e 086779 01364a')}
    ${metal('well', '020f1b 092637 18485a 103344')}
    ${metal('scarlet', 'ffa084 f55046 d6243d 920f36')}
    ${metal('redWall', '8e1928 4a0e21')}
    ${metal('porcelain', 'ffffff fff9e6 fbe9c6 edc98c')}
    ${metal('keyWall', 'd9ac6a 875536 4a2d23')}
    ${metal('sheet', 'f0d4a3 fff0cf fffbea fffbed fff7e0 f9e9cb c9ae87')}
    <radialGradient id="tw-shade"><stop stop-color="#020917"/><stop offset=".7" stop-color="#020917" stop-opacity=".66"/><stop offset="1" stop-color="#020917" stop-opacity="0"/></radialGradient>
    <radialGradient id="tw-reel"><stop stop-color="#5c6871"/><stop offset=".65" stop-color="#1a2c40"/><stop offset=".9" stop-color="#0c1824"/><stop offset="1" stop-color="#617789"/></radialGradient>
    <g id="tw-screw"><circle cy="1" r="6.6" fill="#012337"/><circle r="5.3" fill="url(#tw-gold)"/><path d="M-3 2L3 -2" stroke="#713e25" stroke-width="1.7"/></g>
  </defs>`;
}

function carriage() {
  return `<g class="tw-carriage"><g class="tw-slide">
    <g class="tw-return">
      <path d="M97 130L86 85 41 56" stroke="#152233" stroke-width="17" stroke-linejoin="round"/>
      <path d="M97 129L86 84 41 55" stroke="url(#tw-gold)" stroke-width="12" stroke-linejoin="round"/>
      <g transform="translate(35 46) rotate(28)">
        <rect x="-11" y="-11" width="43" height="24" rx="10" fill="url(#tw-scarlet)" stroke="#461222" stroke-width="2"/>
        <path d="M-4 -6H20" stroke="#ffdac2" stroke-width="3" stroke-linecap="round"/>
        <rect x="25" y="-11" width="8" height="23" rx="2" fill="url(#tw-gold)"/>
      </g>
    </g>
    <rect x="40" y="126" width="720" height="19" rx="7" fill="url(#tw-steel)"/>
    <rect x="76" y="100" width="648" height="77" rx="20" fill="url(#tw-rubber)" stroke="#07192a" stroke-width="3"/>
    ${mirror(`<rect x="25" y="108" width="37" height="55" rx="10" fill="url(#tw-rubber)" stroke="#081623" stroke-width="3"/>
      <path d="${repeat(5,i=>`M${32+i*6} 111v48`)}" stroke="#091323" stroke-width="2"/>
      <rect x="58" y="111" width="6" height="49" rx="3" fill="url(#tw-gold)"/>
      <rect x="80" y="101" width="13" height="74" rx="5" fill="url(#tw-gold)"/>
      <rect x="103" y="101" width="8" height="74" rx="3" fill="url(#tw-steel)"/>`)}
    <path d="M133 157L122 13Q391 1 650 12L677 37 667 157Z" fill="url(#tw-sheet)" stroke="#ad8662" stroke-width="2"/>
    <path d="M124 15Q390 4 649 14" fill="none" stroke="#fffdf0" stroke-width="4"/>
    <path d="M650 12L645 42 677 37" fill="#b67d46" opacity=".32"/>
    <path d="M650 12L648 36 677 37" fill="#fff8dd" stroke="#dfbe8f"/>
    <path d="M129 58H666M132 114H668" stroke="#5999b0" stroke-opacity=".29" stroke-width="1.6"/>
    <path d="M160 13L166 140" stroke="#e05852" stroke-opacity=".54" stroke-width="2"/>
    <g class="tw-feed"><g class="tw-ink"></g><rect class="tw-caret" width="4" height="44" rx="2" x="398" y="62" fill="#bf2537"/></g>
    <rect x="98" y="134" width="604" height="17" rx="7" opacity=".3"/>
    <rect x="97" y="131" width="606" height="13" rx="6" fill="url(#tw-steel)"/>
    ${mirror(`<rect x="139" y="124" width="36" height="26" rx="5" fill="url(#tw-rubber)" stroke="#172232"/>
      <rect x="144" y="124" width="6" height="26" fill="url(#tw-gold)"/>
      <rect x="164" y="124" width="6" height="26" fill="url(#tw-gold)"/>`)}
    <rect x="77" y="152" width="646" height="23" rx="6" fill="url(#tw-rim)" stroke="#5b3b25" stroke-width="2"/>
    <path d="${repeat(69, i=>`M${94+i*9} 154v${i%5 ? 6 : 11}`)}" stroke="#744321" stroke-width="2"/>
  </g></g>`;
}

function shell() {
  const contour = 'M125 170H675Q717 170 725 215L765 456Q779 516 704 523H96Q21 516 35 456L75 215Q83 170 125 170Z';
  return `<ellipse cx="400" cy="518" rx="397" ry="35" fill="url(#tw-shade)"/>
    ${mirror('<rect x="103" y="507" width="90" height="35" rx="12" fill="url(#tw-rubber)"/>')}
    <path d="${contour}" transform="translate(0 11)" stroke="#031322" stroke-width="6" fill="#052337"/>
    <path d="${contour}" stroke="#032137" stroke-width="6" fill="url(#tw-enamel)"/>
    <path d="M36 465Q29 515 94 519H706Q771 515 764 465Q755 498 710 498H90Q45 498 36 465" fill="url(#tw-lip)"/>
    <path d="M44 487Q51 512 99 512H701Q749 512 756 487" stroke="url(#tw-rim)" stroke-width="5" fill="none"/>
    ${mirror(`<path d="M101 183Q84 193 79 220L39 457Q34 485 67 491L116 210Z" fill="url(#tw-flank)"/>
      <path d="M86 212L47 450" stroke="#dbfff1" stroke-width="3.5" opacity=".75" stroke-linecap="round"/>
      <path d="M89 253L54 459" stroke="url(#tw-gold)" stroke-width="4"/>
      <use href="#tw-screw" x="54" y="469"/><use href="#tw-screw" x="96" y="196"/>`)}
    <path d="M112 275H688Q707 275 713 307L738 448Q746 487 712 487H88Q54 487 62 448L87 307Q93 275 112 275Z" stroke="#003447" stroke-width="9" fill="url(#tw-well)"/>
    <path d="M86 299L61 448Q53 489 88 489H712Q747 489 739 448L714 299" stroke="#68d6c1" stroke-width="3" fill="none"/>
    ${repeat(3,i=>`<rect x="91" y="${315+i*51}" width="618" height="10" rx="4" fill="url(#tw-steel)" opacity=".48"/>`)}
    ${mirror(`${repeat(3,i=>`<rect x="${112+i*14}" y="${448+i*9}" width="${90-i*14}" height="5" rx="2.5" fill="url(#tw-rim)"/>`)}
      <use href="#tw-screw" x="87" y="459"/>`)} `;
}

function reel(x) {
  return `<g transform="translate(${x} 209) scale(1 .57)">
    <circle cy="9" r="78" fill="#021e31" stroke="#57d5be" stroke-width="3"/>
    <circle r="74" fill="url(#tw-reel)" stroke="url(#tw-gold)" stroke-width="5"/>
    <circle r="64" stroke="#788b95" fill="none" stroke-width="2"/>
    <g class="tw-spokes">${repeat(7,i=>`<circle transform="rotate(${i*360/7})" cy="42" r="14" stroke="#74777c" stroke-width="2" fill="#020e18"/>`)}
      <circle r="21" fill="url(#tw-gold)"/><circle r="13" fill="#0d1924"/><use href="#tw-screw"/>
    </g>
  </g>`;
}

function basket() {
  // 반원형 활자 바구니와 검정·빨강 두 줄 잉크 리본
  return `<path d="M244 174H556Q526 273 400 272Q274 273 244 174" fill="#071829" stroke="url(#tw-rim)" stroke-width="5"/>
    ${repeat(35,i=>{
      const a = (i-17)*.076, x = Math.sin(a), y = Math.cos(a);
      const d = `M${400+x*35} ${158+y*27}L${400+x*146} ${154+y*111}`;
      return `<path d="${d}" stroke="#425565" stroke-width="5"/><path d="${d}" stroke="${i%3 ? '#a7bfc4' : '#fff1c6'}" stroke-width="2"/>`;
    })}
    <g class="tw-ribbon">
      <path d="M176 192L318 164H482L624 192" stroke="#161623" stroke-width="19" fill="none"/>
      <path d="M176 197L318 169H482L624 197" stroke="#e73146" stroke-width="9" fill="none"/>
      ${mirror('<rect x="302" y="155" width="12" height="27" rx="4" fill="url(#tw-gold)"/>')}
    </g>
    ${reel(180)}${reel(620)}
    ${mirror(`<path d="M391 178L357 132H376L394 165V178Z" fill="url(#tw-rim)" stroke="#513721" stroke-width="2"/>
      <use href="#tw-screw" x="371" y="138"/>
      <path d="M99 247Q212 245 311 263L338 274H105Q86 272 99 247Z" fill="url(#tw-lip)"/>
      <path d="M109 252Q212 250 301 264" fill="none" stroke="url(#tw-rim)" stroke-width="4"/>`)}
    <path d="M393 135L400 123 407 135Z" fill="#e82e37"/>
    <g transform="translate(400 265)"><g class="tw-hammer">
      <path d="M-7 0L-4 -113H4L7 0Z" fill="url(#tw-rim)" stroke="#3b2522" stroke-width="2"/>
      <rect x="-12" y="-136" width="24" height="26" rx="4" fill="url(#tw-steel)" stroke="#142130" stroke-width="2"/>
      <path d="M-7 -131H7V-122H-7Z" fill="#132939"/>
    </g></g>
    <g transform="translate(400 263)">
      ${mirrorWing()}
      <circle r="21" fill="url(#tw-gold)" stroke="#13333e" stroke-width="2"/>
      <circle r="16" fill="url(#tw-scarlet)" stroke="#883224" stroke-width="2"/>
      ${repeat(6,i=>`<path d="M0 0V-12M-3 -9L0 -6 3 -9" transform="rotate(${i*60})" stroke="#fff4c4" stroke-width="2.2" fill="none" stroke-linecap="round"/>`)}
    </g>`;
}

function mirrorWing() {
  const wing = '<path d="M14 -10L97 -15 86 -6 18 -3ZM15 0L76 -2 65 5 14 6ZM15 9L53 9 43 14 13 15Z" fill="url(#tw-gold)" stroke="#744322"/>';
  return wing + `<g transform="scale(-1 1)">${wing}</g>`;
}

function key(x, y, code, label, width = 46, red = false) {
  const left = -width / 2;
  return `<g transform="translate(${x} ${y})">
    <rect x="${left-1}" y="-13" width="${width+2}" height="47" rx="23" fill="#020d19" opacity=".8"/>
    <g data-code="${code}" data-side="${x < 400 ? -1 : 1}">
      <rect x="${left}" y="-13" width="${width}" height="42" rx="21" fill="url(#tw-${red ? 'redWall' : 'keyWall'})" stroke="#1b1a21" stroke-width="2"/>
      <rect x="${left}" y="-20" width="${width}" height="41" rx="21" stroke="#352d2c" stroke-width="1.5" fill="url(#tw-gold)"/>
      <rect x="${left+2.6}" y="-17.5" width="${width-5.2}" height="36" rx="18" fill="url(#tw-${red ? 'scarlet' : 'porcelain'})" stroke="${red ? '#8d2938' : '#ba8d54'}"/>
      <rect class="tw-lit" x="${left+1}" y="-19" width="${width-2}" height="39" rx="20"/>
      <text y="9" fill="${red ? '#fff6d8' : '#152333'}">${label}</text>
      <path d="M${left+10} -11Q${left+14} -15 ${left+22} -15H${-left-20}" stroke="white" stroke-opacity=".68" fill="none" stroke-width="2.5" stroke-linecap="round"/>
    </g>
  </g>`;
}

function keyboard() {
  const letters = (start, count, x, y) => repeat(count,i=>key(x+i*52,y,'Key'+alphabet[start+i],jamo[start+i]));
  return `<g class="tw-keys">
    ${letters(0,10,126,306)}${key(665,306,'Backspace','←',82,true)}
    ${key(105,356,'Digit1','!',42)}${letters(10,9,155,356)}${key(656,356,'Enter','↵',106,true)}
    ${key(109,406,'ShiftLeft','⇧',60,true)}${letters(19,7,169,406)}
    ${key(533,406,'Comma',',')}${key(585,406,'Period','.')}${key(637,406,'Slash','?')}${key(694,406,'ShiftRight','⇧',55,true)}
    ${key(400,455,'Space','',358,true)}
  </g>`;
}

function artwork() {
  const id = `tw${++serial}-`;
  // 스타일 클래스는 유지하고 각 기계의 도료와 부품 참조만 구분한다.
  const drawing = (paints() + carriage() + shell() + basket() + keyboard())
    .replace(/(id="|#)tw-/g, '$1' + id);
  return `<svg class="tw-machine" viewBox="0 0 800 552" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${drawing}</svg>`;
}

// 한 번만 합성한 나무 키의 저음, 금속 마찰과 복귀음. 재생은 사용자 동작 뒤에만 허용한다.
function soundBuffer(ctx, bell) {
  const rate = ctx.sampleRate, buffer = ctx.createBuffer(1, rate * (bell ? .86 : .12), rate);
  const data = buffer.getChannelData(0);
  const wave = (t,hz,decay) => Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * decay);
  let prev = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i/rate, noise = Math.random()*2-1;
    if (bell) {
      data[i] = .19 * wave(t,1320,6) + .08 * wave(t,2070,10) + .05 * wave(t,3530,22);
      if (t < .15) data[i] += .07 * noise * (1-t/.15) * (1+Math.cos(330*t));
    } else {
      const tap = Math.exp(-t*200) + (t > .036 ? .43 * Math.exp(-220*(t-.036)) : 0);
      data[i] = .25 * wave(t,205,78) + .1 * wave(t,844,95) + .05 * wave(t,2715,72) + .23 * tap * (noise-prev);
    }
    prev = noise;
  }
  return buffer;
}

export class Typewriter {
  constructor(root) {
    root.innerHTML = artwork();
    this.svg = root.firstElementChild;
    const find = name => this.svg.querySelector('.tw-' + name);
    this.keys = new Map([...this.svg.querySelectorAll('[data-code]')].map(el=>[el.dataset.code, el]));
    this.reels = this.svg.querySelectorAll('.tw-spokes');
    this.ink = find('ink');
    this.caret = find('caret');
    this.slide = find('slide');
    this.carriage = find('carriage');
    this.handle = find('return');
    this.hammer = find('hammer');
    this.ribbon = find('ribbon');
    this.feed = find('feed');
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.value = '';
    this.angle = 0;
  }

  // 원문은 SVG 마크업에 넣지 않는다. 긴 문장은 종이를 한 줄씩 올린다.
  print(value, errorIndex = -1, composing = false) {
    if (this.pending && value !== this.value) this.press(inferredKey(this.value, value));
    this.pending = false;
    this.value = value;
    const chars = Array.from(value), n = chars.length;
    const columns = n <= 10 ? 10 : 15, step = 450 / columns;
    const last = Math.max(0, Math.ceil(n / columns) - 1);
    const origin = last ? 175 : 400 - n*step/2;
    const baseline = row => last ? 109 - (last-row)*35 : 100;
    const nodes = [];
    let offset = 0;
    // 가장 긴 예문도 세 줄에 들어간다. 초과 입력 시에는 맨 아래 세 줄만 남긴다.
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / columns), c = chars[i];
      if (row >= last-2) {
        const x = origin + step * (i % columns + .5), y = baseline(row);
        const error = offset === errorIndex, active = composing && i === n-1;
        const letter = document.createElementNS(this.svg.namespaceURI, 'text');
        letter.setAttribute('x', x);
        letter.setAttribute('y', y);
        letter.setAttribute('font-size', step - 2);
        if (error || active) {
          // 공백 오타도 눈에 띄게 글자 장식 대신 별도 선을 긋는다.
          const mark = document.createElementNS(this.svg.namespaceURI, 'path');
          mark.setAttribute('d', `M${x-step*.41} ${y+5}h${step*.82}`);
          mark.setAttribute('stroke', error ? '#c71933' : '#006f78');
          mark.setAttribute('stroke-width', 3);
          nodes.push(mark);
          letter.classList.add(error ? 'tw-error' : 'tw-composing');
        }
        letter.textContent = c;
        nodes.push(letter);
      }
      offset += c.length;
    }
    this.ink.replaceChildren(...nodes);
    this.caret.setAttribute('x', origin + (n-last*columns)*step - 2);
    this.caret.setAttribute('y', baseline(last) - step*.83);
    this.caret.setAttribute('height', step);
    this.slide.style.transform = `translateX(${n ? 12 - 2*(n-last*columns) : 0}px)`;
  }

  animate(el, frames, duration) {
    if (this.reduced.matches || !el.animate) return;
    for (const animation of el.getAnimations()) animation.cancel();
    el.animate(frames, { duration, easing:'ease-out' });
  }

  press(code) {
    const cap = this.keys.get(code);
    if (!cap) return;
    const flash = cap.querySelector('.tw-lit');
    if (flash.animate) flash.animate({ opacity:[.96,.9,0] }, 205);
    this.animate(cap, { transform:['translateY(0)','translateY(9px)','translateY(8px)','translateY(-1px)','translateY(0)'] }, 145);
    if (['ShiftLeft','ShiftRight','Space','Enter','Backspace'].includes(code)) return;
    const rest = `rotate(${cap.dataset.side * 54}deg) scaleY(.48)`;
    this.animate(this.hammer, [
      { transform:rest, opacity:0 }, { transform:'rotate(0deg) scaleY(1.14)', opacity:1, offset:.32 },
      { transform:'rotate(0deg) scaleY(1.1)', opacity:1, offset:.48 }, { transform:rest, opacity:0 },
    ], 140);
    this.animate(this.ribbon, { transform:['translateY(0)','translateY(-41px)','translateY(-35px)','translateY(0)'] }, 125);
    this.angle += 11;
    for (const reel of this.reels) reel.style.transform = `rotate(${this.angle}deg)`;
  }

  strike(code = '') {
    this.pending = !code || code === 'Unidentified';
    if (!this.pending) this.press(code);
    this.play(this.click);
  }

  returnLine() {
    this.pending = false;
    this.animate(this.handle, { transform:['rotate(0)','rotate(-21deg)','rotate(0)'] }, 290);
    this.animate(this.carriage, { transform:['translateX(-15px)','translateX(21px)','translateX(-4px)','translateX(0)'] }, 280);
    this.animate(this.feed, { transform:['translateY(13px)','translateY(-4px)','translateY(0)'] }, 230);
    this.play(this.bell);
  }

  unlock() {
    if (this.muted || this.closed) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!this.ctx) {
        const ctx = this.ctx = new Audio();
        this.output = ctx.createGain();
        this.output.connect(ctx.destination);
        this.click = soundBuffer(ctx,false);
        this.bell = soundBuffer(ctx,true);
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(()=>{});
    } catch { /* 소리를 지원하지 않아도 입력은 계속된다. */ }
  }

  play(buffer) {
    if (!buffer || this.closed || this.muted || this.ctx.state !== 'running') return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    if (buffer === this.click) source.playbackRate.value = .94 + Math.random()*.13;
    source.connect(this.output);
    source.start();
  }

  mute(on) {
    this.muted = !!on;
    if (this.output) this.output.gain.value = on ? 0 : 1;
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.ctx?.close().catch(()=>{});
    this.value = '';
    this.ink.replaceChildren();
    this.svg.remove();
  }
}

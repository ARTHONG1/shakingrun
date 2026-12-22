// 교사가 알려 준 보유 상태만 사용한다. 버튼을 눌렀다는 이유로 점수나 효과를 먼저 적용하지 않는다.
import { ITEMS, FX, SLEIGH, COOKIE, STAR, SNOWBALL, BLIZZARD } from './items.js';
import { EV } from './net/proto.js';

const $ = id => document.getElementById(id);
const buzz = pattern => { try { navigator.vibrate?.(pattern); } catch {} };

function description(item, team, math, typing) {
  const d = ITEMS[item];
  if (math || typing) {
    if (item === COOKIE) return `바로 +${math ? 1 : 5}점`;
    if (item === SLEIGH) return '5초 새 점수 ×2';
    if (item === STAR) return '4초 무적 · 새 점수 ×1.5';
    if (item === SNOWBALL) return '상대 1명 3초 ×0.5';
    if (item === BLIZZARD) return '상위 최대 3명 4초 ×0.5';
  }
  return team && d.team || d.d;
}

export function phoneItems(send) {
  const button = $('bItem');
  let on = false, held = 0, gift = 0, flags = 0, pending = null, toastTimer;
  let effect = '', shake = false, attackAt = -Infinity;
  function toast(message, ms = 1800) {
    const t = $('toast'); t.textContent = message;
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  function draw() {
    const d = ITEMS[held];
    document.body.classList.toggle('itemsOn', on);
    button.classList.toggle('show', on);
    button.classList.toggle('on', !!held && !pending);
    button.classList.toggle('pending', !!pending);
    button.classList.toggle('empty', !held);
    button.disabled = !held || !!pending;
    if (button.disabled) button.classList.remove('new');
    button.style.setProperty('--c', d?.c ?? '#6986a9');
    button.querySelector('.e').textContent = d?.e ?? '🎁';
    button.querySelector('.n').textContent = pending ? '사용 확인 중' : d?.n ?? '선물 대기';
    button.querySelector('.d').textContent = effect;
    button.querySelector('.tap').textContent = button.disabled ? '' : shake ? '잠깐 멈추고 사용하기' : '사용하기';
  }
  function showEffects(next) {
    if (flags === next) return;
    flags = next;
    const tags = [];
    if (flags & FX.boost) tags.push(['boost', '🦌 ×2']);
    if (flags & FX.star) tags.push(['star', '⭐ 무적 ×1.5']);
    if (flags & FX.slow) tags.push(['slow', '🥶 ×0.5']);
    if (flags & FX.shield) tags.push(['shield', '🍬 방패']);
    $('fx').replaceChildren(...tags.map(([c, t]) => {
      const s = document.createElement('span'); s.className = c; s.textContent = t; return s;
    }));
    document.body.classList.toggle('slow', shake && !!(flags & FX.slow));
  }
  function reset() {
    if (on) {
      on = false; held = gift = 0; pending = null; effect = ''; attackAt = -Infinity;
      showEffects(0); draw();
    }
    clearTimeout(toastTimer); $('toast').classList.remove('show'); $('toast').textContent = '';
    document.body.classList.remove('frost', 'slow');
  }
  function receive(m, me, math, typing) {
    if (m.t === 13) {
      if (on) event(m, me.id);
      return;
    }
    if (m.t !== 12) return;
    const mine = m.list.find(p => p.id === me.id);
    if (!m.on || !mine) { if (on) reset(); return; }
    shake = !math && !typing;
    // 사용 완료(같은 차수의 빈손)보다 이전 수신 상태로 되돌아가지 않는다.
    if (mine.gift < gift || (gift && mine.gift === gift && !held && mine.item)) return;
    showEffects(mine.flags);
    if (on && held === mine.item && gift === mine.gift) return;
    gift = mine.gift;
    if (pending) {
      const d = ITEMS[held];
      if (!mine.item) {
        if (d.atk) attackAt = pending.at;
        toast(`${d.e} ${d.n} 사용!${held === COOKIE ? ' ' + effect : ''}`);
      }
      pending = null;
    }
    on = true; held = mine.item;
    effect = held ? description(held, me.teams > 1, math, typing) : '';
    draw();
    if (held) {
      const d = ITEMS[held];
      button.classList.add('new'); toast(`🎁 선물! ${d.e} ${d.n}`); buzz([60, 40, 60, 40, 120]);
    }
  }
  function event(m, id) {
    if (m.kind === EV.santa) { toast('🎅 산타가 온다!', 2600); buzz(80); }
    else if (!m.ids.includes(id)) return;
    else if (m.kind === EV.hit) {
      toast(`${ITEMS[m.item]?.e || '❄️'} ${shake ? '꽁꽁 느려져요' : '새 점수 ×0.5'}`, 2200);
      buzz([200, 60, 200]);
      if (shake) { document.body.classList.remove('frost'); void document.body.offsetWidth; document.body.classList.add('frost'); }
    } else if (m.kind === EV.shield) { toast('🍬 방패로 막았다!'); buzz(60); }
    else if (m.kind === EV.star) { toast('⭐ 별이 튕겨냈다!'); buzz(60); }
  }
  button.onclick = () => {
    if (!on || !held || pending) return;
    const at = performance.now();
    if (ITEMS[held].atk && at - attackAt < 5000) return toast('공격은 5초마다 할 수 있어요.');
    if (!send(held, gift)) return toast('연결되면 다시 눌러 주세요.');
    pending = { at }; draw(); buzz(40);
    $('toast').classList.remove('show');
  };
  function tick() {
    if (pending && performance.now() - pending.at >= 2200) {
      pending = null; draw();
      toast(ITEMS[held].atk ? '공격 확인 실패 · 5초 후 다시 눌러 주세요.' : '사용 확인이 안 됐어요. 다시 눌러 주세요.');
    }
  }
  return {
    reset, receive, tick,
    get held() { return held; },
    get multiplier() { return (flags & FX.boost ? 2 : 1) * (flags & FX.star ? 1.5 : flags & FX.slow ? .5 : 1); },
  };
}

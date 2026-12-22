// 아이템전 화면 정보(DOM): 산타 등장 배너, 순위표 옆 아이템·효과 표시, 아이템 소식판, 켜기/끄기 버튼, 아이템 안내.
import { ITEMS, FX, RES, dropTimes, SLEIGH, COOKIE, SNOWBALL, BLIZZARD, STAR } from './items.js';

const $ = (id) => document.getElementById(id);
// 선물 소식은 일부 강조 마크업만 허용하고 별명은 텍스트로 보존한다.
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export class ItemHUD {
  constructor(sim, items, hud) {
    this.sim = sim; this.items = items; this.hud = hud;
    this.banner = $('santaBanner'); this.feed = $('itemFeed'); this.btn = $('btnItems'); this.legend = $('itemLegend');
    this.onToggle = null;
    this.btn.onclick = () => this.onToggle?.();
    this.t = 0; this.v = -1; this.bannerT = 0;
    this.render();
  }
  render() {
    const on = this.items.on;
    this.lastState = null;
    const { math, typing, teamMode } = this.sim;
    const effects = (math || typing) && {
      [SLEIGH]: '5초간 기본 점수 ×2',
      [COOKIE]: `바로 +${math ? 1 : 5}점`,
      [SNOWBALL]: '상대 1명 3초 ×0.5',
      [BLIZZARD]: '최대 3명 4초 ×0.5',
      [STAR]: '4초 무적 · 기본 ×1.5',
    };
    this.legend.innerHTML = ITEMS.map((it, id) => {
      if (!it) return '';
      const desc = effects?.[id] || (teamMode && it.team) || it.d;
      return `<span title="${desc}"><b>${it.e}</b>${it.n}<i>${desc}</i></span>`;
    }).join('');
    const hint = $('lbGift');
    hint.hidden = !on;
    hint.textContent = `🎁 빈손인 학생 ${teamMode ? '전원' : '중 약 절반'}에게 한 개씩 · 오른쪽에서 직접 사용` +
      (math || typing ? ` · 쿠키 +${math ? 1 : 5}점` : '');
    this.btn.setAttribute('aria-pressed', String(on));
    this.btn.textContent = on ? '🎁 아이템전 켬' : '🎁 아이템전 끔';
    this.btn.classList.toggle('on', on);
    document.getElementById('hud').classList.toggle('items', on);
  }
  name(id) { return esc(this.sim.players.find((p) => p.id === id)?.name || '?'); }
  say(html, cls = '') {
    const d = document.createElement('div');
    d.className = 'fi ' + cls; d.innerHTML = html;
    this.feed.prepend(d);
    while (this.feed.children.length > 5) this.feed.lastChild.remove();
    setTimeout(() => d.classList.add('old'), 6000);
  }
  showBanner(text, sec = 3) {
    this.banner.textContent = text;
    this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show');
    this.bannerT = sec;
  }
  on(ev) {
    if (ev.type === 'santa') {
      const n = dropTimes(this.sim.duration).length;
      this.showBanner(`🎅 산타가 온다! 선물 ${ev.n + 1}/${n}`, 3.4);
    } else if (ev.type === 'gift') {
      if (ev.gifts.length) this.showBanner(`🎁 ${ev.gifts.length}명에게 선물 도착! 오른쪽에서 사용해요`, 2.6);
      this.say(`🎁 선물 도착 · <b>${ev.gifts.length}명</b>`, 'gift');
    } else if (ev.type === 'use') {
      const it = ITEMS[ev.item];
      let html = `<b>${this.name(ev.id)}</b> ${it.e} ${it.n}`;
      if (ev.item === COOKIE) html += this.sim.math ? ' +1점' : this.sim.typing ? ' +5점' : ' +15걸음';
      if (ev.hits.length) {
        const res = ev.hits.map((h) => `${this.name(h.id)}${h.res === RES.shield ? ' 🍬막음' : h.res === RES.star ? ' ⭐튕김' : ''}`).join(', ');
        html += ` → ${res}`;
      }
      this.say(html, it.atk ? 'atk' : 'buff');
    }
  }
  update(dt) {
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.banner.classList.remove('show');
    const st = this.sim.state;
    if (this.btn.disabled !== (st !== 'intro')) this.btn.disabled = st !== 'intro';
    if (st !== 'race' && this.bannerT > 0) {
      this.bannerT = 0;
      this.banner.classList.remove('show');
    }
    if (this.lastState !== st) {
      this.lastState = st;
      // 작은 화면에서도 초대 코드와 범례가 겹치지 않도록 대기실 안에 배치한다.
      if (st === 'intro' && this.sim.online) $('lbGift').after(this.legend);
      else $('itemFeed').after(this.legend);
    }
    this.legend.classList.toggle('show', this.items.on && (st === 'intro' || st === 'countdown'));
    if ((st === 'intro' || st === 'countdown') && this.feed.children.length) this.feed.replaceChildren();
    // 순위표 이름 옆: 들고 있는 아이템과 걸린 효과
    this.t += dt;
    if (this.t < 0.2 && this.v === this.items.version) return;
    this.t = 0; this.v = this.items.version;
    for (const p of this.sim.players) {
      const r = this.hud.rowOf?.get(p); if (!r) continue;
      let tag = r._it;
      if (!tag) { tag = r._it = document.createElement('span'); tag.className = 'it'; r.insertBefore(tag, r._m); }
      const it = this.items.held(p.id), f = this.items.flags(p.id);
      const s = (it ? ITEMS[it].e : '') + (f & FX.slow ? '🥶' : '') + (f & FX.boost ? '🔥' : '') + (f & FX.star ? '🌟' : '') + (f & FX.shield ? '🛡️' : '');
      if (tag.textContent !== s) tag.textContent = s;
    }
  }
}

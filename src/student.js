// 학생 폰: 방 입장 → 흔들기 감지 → 누적 횟수 전송. 순위·상태는 교사 PC 방송을 그대로 보여 준다.
import { Link } from './net/mqtt.js';
import * as P from './net/proto.js';
import { ITEMS, FX } from './items.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const KEY = 'sr_me';
const TEAM_NAMES = ['1팀', '2팀', '3팀', '4팀', '5팀', '6팀', '7팀', '8팀'];

const validTag = (v) => Number.isInteger(v) && v >= 0 && v <= 65535;
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
function store(key, value) {
  try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {}
}
function updateUrl() {
  try { history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch {}
}
function qrTag(room) {
  if (!q.has('k') || room !== q.get('r')) return -1;
  const k = q.get('k');
  return /^\d{1,5}$/.test(k) && validTag(+k) ? +k : null;
}
let me = null; // {room,id,name,round,raw,tag,at}
if (q.get('join') === '1') {
  store(KEY, null); store('sr_name', null);
  q.delete('join'); updateUrl(); // 한 번만 적용: 입장 뒤 새로고침은 같은 선수로
} else {
  try { me = JSON.parse(read(KEY)); } catch {}
  if (me) {
    const tag = qrTag(me.room);
    if (!/^\d{4}$/.test(me.room) || !me.name || !me.id || !(Date.now() - me.at < 3 * 3600e3)
      || (q.has('r') && q.get('r') !== me.room) || tag === null
      || (me.tag !== -1 && !validTag(me.tag)) || (validTag(tag) && validTag(me.tag) && tag !== me.tag)) me = null;
    else if (validTag(tag)) me.tag = tag;
  }
}
function save() { me.at = Date.now(); store(KEY, JSON.stringify(me)); }
let link = null, timer, st = 0, tleft = 0, duration = 0, listed = false, full = false, roomName = '';
let startedAt, openedAt, seenAt, unlistedAt, sentRaw, sentAt, helloAt;
let preferred = read('sr_broker');
if (!P.PUBLIC.includes(preferred)) preferred = null;

// ---- 입장 화면
$('iRoom').value = q.get('r') || me?.room || '';
$('iName').value = me?.name || '';
if (!me && q.get('r')) $('iName').focus();
$('bJoin').onclick = (e) => {
  e?.preventDefault();
  if (me) return;
  const room = $('iRoom').value.trim(), name = P.cleanName($('iName').value);
  if (!/^\d{4}$/.test(room)) return ($('jWarn').textContent = '방 번호 4자리를 적어 주세요.');
  if (!name) return ($('jWarn').textContent = '별명이나 번호를 적어 주세요.');
  const tag = qrTag(room);
  if (tag === null) return ($('jWarn').textContent = '입장 링크가 잘못됐어요. QR을 다시 찍어 주세요.');
  if (room !== q.get('r')) { q.set('r', room); q.delete('k'); updateUrl(); }
  me = { room, name, id: crypto.getRandomValues(new Uint32Array(1))[0] || 1, round: -1, raw: 0, tag };
  save(); start();
};

function start() {
  $('vJoin').classList.remove('on'); $('vPlay').classList.add('on');
  $('me').textContent = me.name;
  startedAt = performance.now();
  const down = P.topicDown(me.room);
  link = new Link({
    urls: P.brokerList(), mode: 'one', preferred, staged: 2, stageDelay: 3500,
    subs: [down],
    onMsg: (t, b, c) => { if (t === down && c === link?.active) recv(b); },
    onState: (on) => {
      // 연결마다 첫 STATE를 따로 기다린다. 이전 연결의 시간을 재사용하지 않는다.
      openedAt = performance.now(); seenAt = unlistedAt = null;
      helloAt = sentAt = -Infinity; sentRaw = -1;
      if (!on.length) listed = false;
      netText();
    },
    maxAge: (u) => (P.isRelay(u) ? 50 * 60e3 : 0), rotateOk: () => st !== 2,
  });
  timer = setInterval(tick, 250);
  draw(); wake();
  // 권한 응답이 늦어져도 방 찾기와 돌아가기 버튼을 막지 않는다.
  if (!motionOn) needPerm ? askMotion() : listenMotion();
}

function disconnect(bye) {
  clearInterval(timer);
  if (bye && link?.active && validTag(me.tag) && seenAt != null) link.publish(P.topicUp(me.room), P.bye(me.id, me.tag));
  link?.stop(); link = null;
  lock?.release().catch(() => {}); lock = null;
}
function leave(reason = '') {
  if (!me) return;
  disconnect(!reason);
  gotItems({ round: me.round, on: false, list: [] });
  me = null; store(KEY, null); store('sr_name', null);
  q.delete('r'); q.delete('k'); updateUrl();
  st = tleft = duration = usedItem = 0; listed = full = false; roomName = '';
  $('rank').textContent = $('team').textContent = '';
  clearTimeout(toastT); $('toast').classList.remove('show');
  document.body.classList.remove('fever', 'shake', 'frost', 'slow');
  $('vPlay').classList.remove('on'); $('vJoin').classList.add('on');
  $('jWarn').textContent = reason;
  $('iRoom').value = ''; $('iRoom').focus();
}
$('bLeave').onclick = () => leave();

function netText() {
  const now = performance.now();
  const fresh = link?.active && seenAt != null && now - seenAt < 4000;
  const status = fresh ? (listed ? '연결됨' : full ? '정원 초과' : '입장 중…')
    : now - startedAt < 6000 ? '선생님 화면 찾는 중…' : '다시 연결하는 중…';
  $('dot').className = fresh && listed ? 'ok' : '';
  const text = `방 ${me.room}${roomName ? ' · ' + roomName : ''} · ${status}`;
  if ($('netT').textContent !== text) $('netT').textContent = text;
  const help = fresh && full ? '방이 가득 찼어요. 선생님께 알려 주세요.'
    : !fresh && st === 2 ? '연결이 끊겨도 흔든 횟수는 계속 쌓여요.'
    : (!fresh || !listed) && now - startedAt >= 8000 ? '방 번호를 확인하거나 선생님 화면의 QR을 다시 찍어 주세요.' : '';
  if ($('netHelp').textContent !== help) $('netHelp').textContent = help;
}

function recv(b) {
  const m = P.decode(b);
  if (!m || !validTag(m.tag) || (me.tag !== -1 && m.tag !== me.tag)) return;
  if (m.t !== 10) {
    if (m.tag !== me.tag) return;
    if (m.t === 11 && m.id === me.id) leave(m.why === 2 ? '선생님이 방을 종료했어요.' : m.why ? '새 방의 QR을 다시 찍어 주세요.' : '선생님이 명단에서 뺐어요.');
    else if (m.t === 14) { roomName = m.name || ''; netText(); }
    else if (m.t === 12 && st === 2 && listed) gotItems(m);
    else if (m.t === 13 && listed) gotEvent(m);
    return;
  }
  if (m.st > 3 || m.teams < 1 || m.teams > TEAM_NAMES.length || m.list.length > P.MAX_PLAYERS) return;
  // 수동 입장은 첫 STATE로 교사 고정. 시간이 지나거나 중계 서버를 바꿔도 다른 교사로 넘어가지 않는다.
  if (me.tag === -1) { me.tag = m.tag; save(); }
  seenAt = performance.now();
  const mine = m.list.find((p) => p.id === me.id);
  if (m.round !== me.round || (m.st === 0 && me.raw)) {
    gotItems({ round: me.round, on: false, list: [] });
    usedItem = 0; me.round = m.round; me.raw = 0; sentRaw = -1; save();
  }
  if (m.st === 0) duration = m.tleft;
  if (m.st === 2) duration = Math.max(duration, m.tleft);
  st = m.st; tleft = m.tleft;
  if (listed && !mine) helloAt = -Infinity;
  listed = !!mine; full = !listed && m.list.length >= P.MAX_PLAYERS;
  if (mine) {
    unlistedAt = null;
    const url = link.active.url, isPublic = !P.isRelay(url);
    link.confirm(isPublic);
    if (isPublic && preferred !== url) { preferred = url; store('sr_broker', url); }
    if (Date.now() - me.at > 60000) save();
    const t = $('team'); t.textContent = m.teams > 1 ? TEAM_NAMES[mine.team] : '개인전';
    t.style.background = P.TEAM_COLORS[mine.team];
    $('rank').textContent = `${mine.rank}등 / ${m.list.length}명 · ${(mine.raw * 2.1).toFixed(0)}m`;
  } else {
    unlistedAt ??= seenAt;
    $('team').textContent = $('rank').textContent = '';
  }
  draw(); netText();
}

// ---- 아이템전: 교사 PC가 정한 내 아이템을 큰 버튼으로, 누르면 USE를 보낸다
let myItem = 0, myFlags = 0, usedAt = 0, usedItem = 0, toastT = 0;
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
function toast(text, ms = 1800) {
  const t = $('toast'); t.textContent = text;
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function gotItems(m) {
  if (!me || m.round !== me.round) return;
  const mine = m.list.find((p) => p.id === me.id);
  let it = m.on && mine && ITEMS[mine.item] ? mine.item : 0;
  const fl = m.on && mine ? mine.flags : 0;
  // 방금 쓴 아이템이 아직 반영 전이면 잠깐 숨긴 채로 둔다(버튼이 다시 튀어나오지 않게)
  if (it && it === usedItem && performance.now() - usedAt < 1500) it = 0;
  if (it !== myItem) {
    const b = $('bItem');
    if (it) {
      const d = ITEMS[it];
      b.querySelector('.e').textContent = d.e; b.querySelector('.n').textContent = d.n; b.querySelector('.d').textContent = d.d;
      b.style.setProperty('--c', d.c);
      b.classList.remove('new'); void b.offsetWidth; b.classList.add('on', 'new');
      if (!myItem) { toast(`🎁 선물! ${d.e} ${d.n}`); buzz([60, 40, 60, 40, 120]); }
    } else b.classList.remove('on', 'new');
    myItem = it;
  }
  if (fl !== myFlags) {
    const fx = $('fx'), tags = [];
    if (fl & FX.boost) tags.push(['boost', '🦌 썰매 ×2']);
    if (fl & FX.star) tags.push(['star', '⭐ 무적']);
    if (fl & FX.slow) tags.push(['slow', '🥶 꽁꽁 느림']);
    if (fl & FX.shield) tags.push(['shield', '🍬 방패']);
    fx.replaceChildren(...tags.map(([c, t]) => { const s = document.createElement('span'); s.className = c; s.textContent = t; return s; }));
    document.body.classList.toggle('slow', !!(fl & FX.slow));
    myFlags = fl;
  }
}
function gotEvent(m) {
  if (!me || m.round !== me.round || st !== 2) return;
  const mine = m.ids.includes(me.id), it = ITEMS[m.item];
  if (m.kind === P.EV.santa) { toast('🎅 산타가 온다! 선물을 기다려요', 2600); buzz(80); }
  else if (mine && m.kind === P.EV.hit) { toast(`${it?.e || '❄️'} 맞았다! 꽁꽁 느려져요`, 2200); buzz([200, 60, 200]); document.body.classList.remove('frost'); void document.body.offsetWidth; document.body.classList.add('frost'); }
  else if (mine && m.kind === P.EV.shield) { toast('🍬 방패로 막았다!'); buzz(60); }
  else if (mine && m.kind === P.EV.star) { toast('⭐ 별이 튕겨냈다!'); buzz(60); }
}
$('bItem').onclick = () => {
  if (!myItem || st !== 2 || !link || !me) return;
  if (!listed || !validTag(me.tag) || seenAt == null || !link.publish(P.topicUp(me.room), P.use(me.id, me.round, myItem, me.tag))) {
    return toast('연결되면 다시 눌러 주세요.');
  }
  usedItem = myItem; usedAt = performance.now();
  const d = ITEMS[myItem];
  toast(`${d.e} ${d.n} 사용!`, 1200); buzz(40);
  $('bItem').classList.remove('on', 'new'); myItem = 0;
};

function draw() {
  const msg = $('msg');
  document.body.classList.toggle('fever', st === 2 && tleft <= 10);
  if (!listed) msg.textContent = full ? '입장 대기 중' : '입장하는 중…';
  else if (st === 0) msg.textContent = '입장 완료! 출발을 기다려요';
  else if (st === 1) msg.textContent = `준비! ${Math.max(1, Math.ceil(tleft - 1))}`;
  else if (st === 2) msg.textContent = tleft <= 10 ? `🎄 피버 ×2 · ${tleft.toFixed(0)}초` : `흔들어! ${tleft.toFixed(0)}초`;
  else msg.textContent = '경기 끝! 선생님 화면을 봐요';
  if (st !== 2 && (myItem || myFlags)) gotItems({ round: me.round, on: false, list: [] });
  $('big').textContent = me.raw;
  $('bar').firstChild.style.transform = `scaleX(${st === 2 ? tleft / Math.max(1, duration) : st === 3 ? 0 : 1})`;
}

// ---- 전송: 입장 알림(명단에 오를 때까지 1.5초마다, 그 뒤 10초마다) + 누적 횟수(바뀌면 0.5초마다, 아니어도 3초마다)
function tick() {
  if (!link || !me || link.stopped) return;
  const now = performance.now();
  netText();
  if (!link.active) return;
  // 예비 서버는 교사가 10초마다 학생 수를 조회한 뒤 합류한다. 첫 신호에는 그만큼 여유를 둔다.
  const firstWait = P.isRelay(link.active.url) ? 16000 : 5000;
  const silent = seenAt == null ? now - openedAt > firstWait : now - seenAt > 6000;
  if (silent || (!full && unlistedAt != null && now - unlistedAt > 7000)) return link.rotate();
  if (seenAt == null || !validTag(me.tag)) return;
  const up = P.topicUp(me.room);
  if (!full && now - helloAt >= (listed ? 10000 : 1500)) {
    if (link.publish(up, P.hello(me.id, 0, me.name, me.tag))) helloAt = now;
  }
  if (listed && (st >= 2 || me.raw) && ((me.raw !== sentRaw && now - sentAt >= 500) || now - sentAt >= 3000)) {
    if (link.publish(up, P.steps(me.id, me.round, me.raw, me.tag))) { sentRaw = me.raw; sentAt = now; }
  }
}

// ---- 흔들기 감지: 가속도 크기가 기준을 넘었다가 내려와야 다음 한 번(최소 0.16초 간격)
let motionOn = false, armed = true, lastHit = 0, needPerm = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
async function askMotion() {
  if (!needPerm) return;
  try { if ((await DeviceMotionEvent.requestPermission()) === 'granted') { needPerm = false; listenMotion(); } } catch {}
  $('bMotion').hidden = !needPerm;
}
$('bMotion').onclick = askMotion;
if (needPerm) $('bMotion').hidden = false;
// iOS는 새로고침마다 권한을 다시 물어야 하므로, 화면 어디를 눌러도 한 번 요청한다
addEventListener('pointerup', (e) => { if (needPerm && me && !e.target.closest('button')) askMotion(); });
function listenMotion() {
  if (motionOn) return;
  motionOn = true;
  let got = false;
  addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity; if (!a || a.x === null) return;
    if (!got) { got = true; $('pWarn').textContent = ''; }
    const g = Math.hypot(a.x, a.y, a.z), now = performance.now();
    if (armed && g > 15.5 && now - lastHit > 160) { armed = false; lastHit = now; hit(); }
    else if (!armed && g < 11.5) armed = true;
  });
  setTimeout(() => { if (!got) $('pWarn').textContent = q.has('tap') ? '' : '이 기기에서는 흔들기 센서를 찾지 못했어요'; }, 3000);
}
function hit() {
  if (!me || st !== 2 || me.round < 0) return;
  me.raw++; save();
  document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
  $('big').textContent = me.raw;
}
// 시험용: ?tap 이면 화면을 눌러도 한 번
if (q.has('tap')) addEventListener('pointerdown', (e) => { if (!e.target.closest('button,input')) hit(); });

// ---- 화면 꺼짐 방지
let lock = null;
async function wake() {
  if (!link || !navigator.wakeLock || lock || document.visibilityState !== 'visible') return;
  try {
    const request = link, held = await navigator.wakeLock.request('screen');
    if (link !== request || lock) return await held.release();
    lock = held;
    held.onrelease = () => { if (lock === held) lock = null; };
  } catch {}
}
function resume() {
  if (!link || link.stopped || document.visibilityState !== 'visible') return;
  wake(); helloAt = -Infinity; sentRaw = -1;
  if (!link.active) link.race();
  tick();
}
document.addEventListener('visibilitychange', resume);
addEventListener('online', resume);
addEventListener('pagehide', () => { if (me) disconnect(true); });
addEventListener('pageshow', () => { if (me && !link) start(); });
window.__s = { get me() { return me; }, get link() { return link; }, hit, get item() { return myItem; }, use: () => $('bItem').onclick() };

if (me && me.name) start(); // 새로고침: 같은 선수로 바로 다시 입장 (모든 선언 뒤에 실행)

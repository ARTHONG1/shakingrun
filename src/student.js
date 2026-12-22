// 학생 폰: 방 입장 → 경기 방식에 따라 흔든 횟수 또는 수학 답안을 전송한다.
import { clockText, durationLabel, feverSeconds } from './timing.js';
import { ShakeCounter } from './motion.js';
import { Link } from './net/mqtt.js';
import * as P from './net/proto.js';
import { ITEMS, FX } from './items.js';
import { chaseView } from './chase.js';
import { typingPhone } from './typingPhone.js';
import { mathPhone } from './mathphone.js';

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
// 같은 기기에서 마지막으로 참가한 선수만 보관한다. 방 번호만으로 점수를 복원하지 않는다.
function recent(player) {
  return player && /^\d{4}$/.test(player.room) && validTag(player.tag) && player.name && player.id
    && Date.now() - player.at < 3 * 3600e3;
}
let me = null, saved = null, typing = null, keyboard = null, lastTypingState = 0;
try { saved = JSON.parse(read(KEY)); } catch {}
if (!recent(saved)) saved = null;
function pausePlayer() {
  if (saved) { saved.paused = true; store(KEY, JSON.stringify(saved)); }
}
if (q.get('join') === '1') {
  if (saved) saved.paused = true;
  q.delete('join'); updateUrl();
}
function save() { if (typing) return; me.at = Date.now(); saved = me; store(KEY, JSON.stringify(me)); }
let link = null, timer, st = 0, tleft = 0, duration = 0, listed = false, full = false, roomName = '';
let startedAt, openedAt, seenAt, unlistedAt, sentRaw, sentAt, helloAt;
let preferred = read('sr_broker');
if (!P.PUBLIC.includes(preferred)) preferred = null;

// ---- 입장 화면: 방 번호만으로 먼저 구독한다. 선택과 입장 확인 전에는 HELLO를 보내지 않는다.
let lobby = null;
let math; // undefined: 첫 STATE 전, null: 흔들기, 설정 객체: 수학
const freshState = () => link?.active && seenAt != null && performance.now() - seenAt < 4000;
const chase = typeof matchMedia === 'function' ? chaseView(read, store) : null;
const quiz = mathPhone(
  () => listed && navigator.onLine !== false && freshState(),
  bytes => link.publish(P.topicUp(me.room), bytes),
);
function setMode(config, type = null) {
  const same = !!typing === !!type && (math === config || (math != null && config != null));
  typing = type;
  math = config;
  if (same) return;
  quiz.reset(); chase?.reset();
  stopMotion();
  if (me) clearItems();
  $('nameLabel').hidden = !!typing;
  $('typingPhone').hidden = !typing;
  $('vPlay').classList.toggle('typing',!!typing);
  if (typing) { $('iName').value = ''; $('iName').blur(); }
  $('mathPhone').hidden = !math;
  $('vPlay').classList.toggle('math', !!math);
  $('vPlay').classList.remove('finding');
  $('joinHint').textContent = typing ? '자동 별명으로 참가해요. 기록은 저장하지 않아요.\n새로고침하면 다음 판부터 참가할 수 있어요.' : math ? '정답을 맞히면 가속! 3연속 정답마다 황금별 보너스!'
    : math === null ? '휴대폰을 두 손으로 꼭 잡고\n제자리에서 가볍게 흔들어요.'
    : '같은 기기에서는 초대 코드만 입력해도 이어서 달릴 수 있어요.';
}
function discover() {
  if (me) return;
  const room = $('iRoom').value.trim(), tag = qrTag(room);
  if (link && lobby?.room === room) return;
  disconnect(false);
  setMode(undefined);
  full = false; lobby = null;
  $('roomStatus').textContent = $('jWarn').textContent = '';
  resetPicker();
  if (!/^\d{4}$/.test(room) || tag === null) return;
  lobby = { room, tag, teams: 0, team: -1, pending: '' };
  connect(room);
}
function resetPicker() {
  if (lobby) { lobby.teams = 0; lobby.team = -1; }
  $('teamPick').hidden = true;
  $('teamGrid').textContent = '';
  $('bJoin').disabled = false;
}
function showTeams(m) {
  const grid = $('teamGrid');
  if (lobby.teams !== m.teams) {
    resetPicker();
    lobby.teams = m.teams;
    $('jWarn').textContent = '';
    if (m.teams > 1) {
      $('teamPick').hidden = false;
      $('bJoin').disabled = true;
      grid.style.setProperty('--cols', m.teams === 5 || m.teams === 6 ? 3 : Math.min(m.teams, 4));
      TEAM_NAMES.slice(0, m.teams).forEach((name, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.team = i; b.style.setProperty('--team', P.TEAM_COLORS[i]);
        b.setAttribute('aria-pressed', 'false');
        b.textContent = name; b.append(document.createElement('small'));
        b.onclick = () => {
          if (!lobby || !freshState() || grid.children[i] !== b) return;
          lobby.team = i;
          for (const button of grid.children) button.setAttribute('aria-pressed', String(button === b));
          $('bJoin').disabled = false;
          $('jWarn').textContent = '';
        };
        grid.append(b);
      });
    }
  }
  if (m.teams > 1) {
    const counts = Array(m.teams).fill(0);
    for (const p of m.list) counts[p.team]++;
    counts.forEach((n, i) => {
      const count = grid.children[i].lastElementChild;
      if (count.textContent !== `${n}명`) count.textContent = `${n}명`;
    });
  }
  netText();
}
$('iRoom').oninput = () => {
  if (q.has('r') && $('iRoom').value.trim() !== q.get('r')) {
    q.delete('r'); q.delete('k'); updateUrl();
  }
  discover();
};
$('iName').oninput = () => { if (lobby) lobby.pending = ''; $('jWarn').textContent = ''; };
$('iRoom').value = q.get('r') ?? (saved && !saved.paused ? saved.room : '');
$('iName').value = '';
if (q.get('r') && saved?.room !== q.get('r')) $('iName').focus();
$('bJoin').onclick = (e) => {
  e?.preventDefault();
  if (me) return;
  const room = $('iRoom').value.trim(), name = typing ? alias() : P.cleanName($('iName').value);
  if (!/^\d{4}$/.test(room)) return ($('jWarn').textContent = '방 번호 4자리를 적어 주세요.');
  if (!name) return ($('jWarn').textContent = '별명이나 번호를 적어 주세요.');
  const tag = qrTag(room);
  if (tag === null) return ($('jWarn').textContent = '입장 링크가 잘못됐어요. QR을 다시 찍어 주세요.');
  discover();
  if (lobby.teams > 1 && lobby.team < 0) return;
  if (lobby.choosing) return;
  if (!freshState()) {
    lobby.pending = name;
    netText(); return;
  }
  join(name);
  // 첫 STATE가 이미 도착한 흔들기 방만 입장 터치에서 iOS 권한을 요청한다.
  if (!typing && math === null && needPerm) askMotion();
};

function alias() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  return ['눈꽃','별빛','노을','산타','햇살','달빛','눈송이','썰매','바람','오로라','반딧불','바다'][n%12] + (1000 + Math.floor(n/12)%9000);
}
function join(name) {
  const { room, tag, teams, team } = lobby;
  q.set('r', room); q.set('k', tag); updateUrl();
  me = lobby.returning || { room, id: crypto.getRandomValues(new Uint32Array(1))[0] || 1, round: -1, raw: 0 };
  delete me.paused;
  Object.assign(me, { name, tag, teams, team: teams === 1 ? 0 : team });
  save(); start();
}
function start() {
  lobby = null;
  resetPicker();
  $('roomStatus').textContent = '';
  $('vJoin').classList.remove('on'); $('vPlay').classList.add('on');
  $('me').textContent = me.name;
  if (!link) connect(me.room);
  startedAt = performance.now();
  if (typing) {
    lastTypingState = performance.now();
    keyboard = typingPhone(me, () => listed && freshState() && navigator.onLine !== false,
      bytes => link.publish(P.topicUp(me.room),bytes));
    keyboard.unlock();
  } else draw();
  wake(); tick();
}
function connect(room) {
  startedAt = performance.now(); roomName = '';
  const down = P.topicDown(room);
  link = new Link({
    urls: P.brokerList(), mode: 'one', preferred, staged: 2, stageDelay: 3500,
    subs: [down],
    onMsg: (t, b, c) => { if (t === down && c === link?.active) recv(b); },
    onState: (on) => {
      // 연결마다 첫 STATE를 따로 기다린다. 이전 연결의 시간을 재사용하지 않는다.
      openedAt = performance.now(); seenAt = unlistedAt = null;
      helloAt = sentAt = -Infinity; sentRaw = -1;
      if (!on.length) listed = false;
      if (math) quiz.tick();
      netText();
    },
    maxAge: (u) => (P.isRelay(u) ? 50 * 60e3 : 0), rotateOk: () => st !== 2,
  });
  timer = setInterval(tick, 250);
}

function disconnect(bye) {
  chase?.reset();
  clearInterval(timer);
  if (bye && link?.active && validTag(me.tag) && seenAt != null) link.publish(P.topicUp(me.room), P.bye(me.id, me.tag));
  link?.stop(); link = null;
  lock?.release().catch(() => {}); lock = null;
}
function leave(reason = '') {
  if (!me) return;
  disconnect(!reason);
  clearPlay();
  if (!typing) {
    if (reason) { saved = null; store(KEY, null); }
    else pausePlayer();
    store('sr_name', null);
  }
  me = null;
  q.delete('r'); q.delete('k'); updateUrl();
  $('iRoom').value = $('iName').value = ''; discover();
  $('jWarn').textContent = reason;
  $('iRoom').focus();
}
$('bLeave').onclick = () => leave();
function clearItems() {
  gotItems({ round: me.round, on: false, list: [] });
  usedItem = 0;
  clearTimeout(toastT); $('toast').classList.remove('show'); $('toast').textContent = '';
  document.body.classList.remove('fever', 'shake', 'frost', 'slow');
}
function clearPlay() {
  keyboard?.destroy(); keyboard = null;
  $('me').textContent = $('netT').textContent = '';
  clearItems(); stopMotion(); quiz.reset(); chase?.reset();
  st = tleft = duration = 0; listed = full = false;
  unlistedAt = null; helloAt = sentAt = -Infinity; sentRaw = -1;
  $('rank').textContent = $('team').textContent = $('teamTotal').textContent = '';
  $('vPlay').classList.remove('on'); $('vJoin').classList.add('on');
}

function netText() {
  const now = performance.now();
  const fresh = freshState() && (!math || navigator.onLine !== false);
  if (lobby) {
    if (!fresh && lobby.teams) { resetPicker(); startedAt = now; }
    const status = fresh ? (lobby.teams > 1 ? `팀전 · ${lobby.teams}개 팀` : '개인전')
      : now - startedAt < 8000 ? '선생님 화면 찾는 중…' : '방 번호를 확인해 주세요. 다시 연결하고 있어요.';
    if (lobby.choosing && fresh) { $('roomStatus').textContent='선생님이 경기 방식을 고르고 있어요'; return; }
    const mode = fresh && typing ? `타자 대결 · 한글 ${typing.grade}급 · ` : fresh && math ? `수학 레이스 · ${math.grade}학년 · ` : '';
    const text = `${roomName ? roomName + ' · ' : ''}${mode}${status}`;
    if ($('roomStatus').textContent !== text) $('roomStatus').textContent = text;
    return;
  }
  const status = fresh ? (listed ? '연결됨' : typing && st ? '다음 판 대기' : full ? '정원 초과' : '입장 중…')
    : now - startedAt < 6000 ? '선생님 화면 찾는 중…' : '다시 연결하는 중…';
  $('dot').className = fresh && listed ? 'ok' : '';
  const text = `방 ${me.room}${roomName ? ' · ' + roomName : ''} · ${status}`;
  if ($('netT').textContent !== text) $('netT').textContent = text;
  const help = fresh && full ? '방이 가득 찼어요. 선생님께 알려 주세요.'
    : !fresh && typing ? '다시 연결하고 있어요.'
    : !fresh && st === 2 && math ? '다시 연결되면 문제를 이어서 풀 수 있어요.'
    : !fresh && st === 2 ? '연결이 끊겨도 흔든 횟수는 계속 쌓여요.'
    : (!fresh || !listed) && now - startedAt >= 8000 ? '방 번호를 확인하거나 선생님 화면의 QR을 다시 찍어 주세요.' : '';
  if ($('netHelp').textContent !== help) $('netHelp').textContent = help;
}

function recv(b) {
  const m = P.decode(b);
  const session = me || lobby;
  if (!session || !m || !validTag(m.tag) || (session.tag !== -1 && m.tag !== session.tag)) return;
  if (m.t !== 10) {
    if (m.tag !== session.tag) return;
    if (m.t === 14) { roomName = m.name || ''; netText(); return; }
    if (!me) return;
    if (m.t === 11 && m.id === me.id) return leave(m.why === 2 ? '선생님이 방을 종료했어요.' : m.why ? '새 방의 QR을 다시 찍어 주세요.' : '선생님이 명단에서 뺐어요.');
    if (typing || math !== null || !listed || st !== 2) return;
    if (m.t === 12) gotItems(m);
    else if (m.t === 13) gotEvent(m);
    return;
  }
  if (m.st > 3 || m.teams < 1 || m.teams > TEAM_NAMES.length || m.list.length > P.MAX_PLAYERS) return;
  // 수동 입장은 첫 STATE로 교사 고정. 시간이 지나거나 중계 서버를 바꿔도 다른 교사로 넘어가지 않는다.
  if (session.tag === -1) { session.tag = m.tag; if (me) save(); }
  // QR·코드·새로고침 모두 첫 방송의 방 식별자와 명단을 확인한 뒤에만 이어서 입장한다.
  if (lobby) {
    if (m.choosing) {
      seenAt = performance.now(); lobby.choosing = true;
      $('bJoin').disabled = true; netText(); return;
    }
    if (lobby.choosing) { lobby.choosing = false; resetPicker(); }
  }
  const returning = !m.typing && lobby && recent(saved) && saved.room === lobby.room && saved.tag === m.tag;
  const id = returning ? saved.id : me?.id;
  const mine = id && m.list.find(p => p.id === id);
  if (me && math && (!m.math || quiz.stale(m, mine))) return;
  if (me && (!!typing !== !!m.typing || keyboard?.stale(m,mine))) return;
  setMode(m.math ?? null,m.typing);
  seenAt = performance.now();
  if (returning && mine) {
    Object.assign(lobby, { returning: saved, teams: m.teams, team: mine.team });
    join(saved.name);
  } else if (lobby) {
    const name = lobby.pending;
    lobby.pending = '';
    full = m.list.length >= P.MAX_PLAYERS;
    showTeams(m);
    if (typing || !name || m.teams !== 1 || name !== P.cleanName($('iName').value) || lobby.room !== $('iRoom').value.trim()) return;
    join(name);
  }
  // 명단이 있으면 선생님이 바꾼 배정을 우선한다. 명단이 없고 팀 구성이 바뀌면 다시 선택한다.
  if (!mine && m.teams > 1 && (me.teams !== m.teams || !Number.isInteger(me.team) || me.team < 0 || me.team >= m.teams)) {
    clearPlay();
    lobby = { room: me.room, tag: me.tag, teams: 0, team: -1, pending: '', returning: me };
    $('iRoom').value = me.room; $('iName').value = me.name;
    me = null; if (!typing) store(KEY, null);
    showTeams(m); return;
  }
  const team = mine ? mine.team : m.teams === 1 ? 0 : me.team;
  if (me.teams !== m.teams || me.team !== team) {
    clearItems();
    me.teams = m.teams; me.team = team; save();
  }
  if (!typing && !math && (m.round !== me.round || st !== m.st)) counter.reset();
  if (m.round !== me.round || (m.st === 0 && me.raw)) {
    if (!typing && !math) gotItems({ round: me.round, on: false, list: [] });
    usedItem = 0; me.round = m.round; me.raw = 0; sentRaw = -1; save();
  }
  duration = m.duration;
  st = m.st; tleft = m.tleft;
  $('bLeave').textContent = st === 3 ? '처음 화면으로' : '방 바꾸기';
  $('bLeave').classList.toggle('finished', st === 3);
  if (listed && !mine) helloAt = -Infinity;
  listed = !!mine; full = !listed && m.list.length >= P.MAX_PLAYERS;
  if (mine) {
    unlistedAt = null;
    const url = link.active.url, isPublic = !P.isRelay(url);
    link.confirm(isPublic);
    if (!typing && isPublic && preferred !== url) { preferred = url; store('sr_broker', url); }
    if (Date.now() - me.at > 60000) save();
    if (typing) {
      lastTypingState = seenAt; keyboard.receive(m,mine); netText(); return;
    }
    const t = $('team'); t.textContent = m.teams > 1 ? TEAM_NAMES[mine.team] : '개인전';
    t.style.background = P.TEAM_COLORS[mine.team];
    if (m.teams > 1) {
      const totals = new Map();
      for (const p of m.list) totals.set(p.team, (totals.get(p.team) || 0) + p.raw + (p.stars ?? 0));
      const total = totals.get(team), scores = [...totals.values()];
      const rank = 1 + scores.filter(n => n > total).length;
      const tie = scores.filter(n => n === total).length > 1;
      if (!math) $('ownLabel').textContent = `내 기여 ${mine.raw}회 · 실제 흔든 횟수 ↓`;
      $('teamTotal').textContent = math ? `우리 팀 ${total}점` : `우리 팀 합계 ${total}회`;
      $('rank').textContent = `우리 팀 ${tie ? '공동 ' : ''}${rank}등 / ${totals.size}팀`;
    } else {
      $('teamTotal').textContent = '';
      const tie = (math || st === 3) && m.list.some(p => p !== mine && p.rank === mine.rank);
      $('rank').textContent = `${tie ? '공동 ' : ''}${mine.rank}등 / ${m.list.length}명` + (math ? '' : ` · ${(mine.raw * 2.1).toFixed(0)}m`);
    }
  } else {
    if (typing) { lastTypingState = seenAt; keyboard.receive(m,null); netText(); return; }
    unlistedAt ??= seenAt;
    $('team').textContent = $('rank').textContent = $('teamTotal').textContent = '';
  }
  if (math) {
    me.raw = mine?.raw ?? 0;
    if (st < 2) $('rank').textContent = $('teamTotal').textContent = '';
    $('vPlay').classList.remove('finding');
    quiz.receive(m, mine, me, full);
    chase?.receive(m, mine, me.name);
  } else draw();
  netText();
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
      b.querySelector('.e').textContent = d.e; b.querySelector('.n').textContent = d.n; b.querySelector('.d').textContent = me.teams > 1 && d.team || d.d;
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
  if (typing || math !== null || !myItem || st !== 2 || !link || !me) return;
  if (!listed || !validTag(me.tag) || seenAt == null || !link.publish(P.topicUp(me.room), P.use(me.id, me.round, myItem, me.tag))) {
    return toast('연결되면 다시 눌러 주세요.');
  }
  usedItem = myItem; usedAt = performance.now();
  const d = ITEMS[myItem];
  toast(`${d.e} ${d.n} 사용!`, 1200); buzz(40);
  $('bItem').classList.remove('on', 'new'); myItem = 0;
};

function draw() {
  if (math !== null) {
    $('vPlay').classList.add('finding');
    $('msg').textContent = '입장하는 중…';
    return;
  }
  if (!motionOn && !needPerm) listenMotion();
  $('bMotion').hidden = !needPerm;
  drawClock();
  if (st !== 2 && (myItem || myFlags)) gotItems({ round: me.round, on: false, list: [] });
  $('big').textContent = me.raw;
}

function drawClock() {
  const msg = $('msg');
  // 방송 사이의 시간만 보간한다. 경기 종료와 점수는 교사 방송으로 확정한다.
  const elapsed = st === 2 && seenAt != null ? Math.min(1, (performance.now() - seenAt) / 1000) : 0;
  const left = Math.max(0, tleft - elapsed);
  const fever = me.teams === 1 && st === 2 && left <= feverSeconds(duration);
  $('ownLabel').hidden = !(me.teams > 1);
  document.body.classList.toggle('fever', fever);
  if (!listed) msg.textContent = full ? '입장 대기 중' : '입장하는 중…';
  else if (st === 0) msg.textContent = `입장 완료! · ${durationLabel(duration)} 경기`;
  else if (st === 1) msg.textContent = `준비! ${Math.max(1, Math.ceil(tleft - 1))}`;
  else if (st === 2) {
    const time = duration > 60 ? clockText(left) : `${Math.ceil(left)}초`;
    msg.textContent = `${fever ? '🎄 피버 ×2 ·' : '흔들어!'} ${time}`;
  } else msg.textContent = '경기 끝! 선생님 화면을 봐요';
  $('bar').firstChild.style.transform = `scaleX(${st === 2 ? left / duration : st === 3 ? 0 : 1})`;
}

// ---- 전송: 입장 알림(명단에 오를 때까지 1.5초마다, 그 뒤 10초마다) + 누적 횟수(바뀌면 0.5초마다, 아니어도 3초마다)
function tick() {
  if (!link || link.stopped) return;
  const now = performance.now();
  netText();
  if (keyboard) {
    if (now-lastTypingState>30000) return leave('연결 시간이 지나 타자 대결을 종료했어요.');
    keyboard.tick();
  } else if (math) quiz.tick();
  else if (math === null && me && st === 2 && freshState()) drawClock();
  if (!link.active) return;
  // 예비 서버는 교사가 10초마다 학생 수를 조회한 뒤 합류한다. 첫 신호에는 그만큼 여유를 둔다.
  const firstWait = P.isRelay(link.active.url) ? 16000 : 5000;
  const silent = seenAt == null ? now - openedAt > firstWait : now - seenAt > 6000;
  if (silent || (!full && unlistedAt != null && now - unlistedAt > 7000)) return link.rotate();
  if (!me || !freshState() || !validTag(me.tag)) return;
  const up = P.topicUp(me.room);
  // 정원이 찬 타자 경기라도 출발 뒤 새로고침한 학생은 다음 판 대기열에 넣는다.
  if ((!full || (typing && st)) && now - helloAt >= (listed ? 10000 : 1500)) {
    if (link.publish(up, P.hello(me.id, me.team, me.name, me.tag))) helloAt = now;
  }
  if (!typing && math === null && listed && (st >= 2 || me.raw) && ((me.raw !== sentRaw && now - sentAt >= 500) || now - sentAt >= 3000)) {
    if (link.publish(up, P.steps(me.id, me.round, me.raw, me.tag))) { sentRaw = me.raw; sentAt = now; }
  }
}

// ---- 흔들기 감지
const counter = new ShakeCounter();
let motionOn = false, motionTimer, needPerm = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
async function askMotion() {
  if (!me || typing || math !== null || !needPerm || !freshState()) return;
  try { if ((await DeviceMotionEvent.requestPermission()) === 'granted') { needPerm = false; listenMotion(); } } catch {}
  $('bMotion').hidden = !me || !!typing || math !== null || !needPerm;
}
$('bMotion').onclick = askMotion;
// iOS는 새로고침마다 권한을 다시 물어야 하므로, 화면 어디를 눌러도 한 번 요청한다
addEventListener('pointerup', (e) => { if (needPerm && me && !e.target.closest('button')) askMotion(); });
function listenMotion() {
  if (motionOn || !me || typing || math !== null) return;
  motionOn = true;
  addEventListener('devicemotion', onMotion);
  motionTimer = setTimeout(() => { if (!q.has('tap')) $('pWarn').textContent = '이 기기에서는 흔들기 센서를 찾지 못했어요'; }, 3000);
}
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x === null) return;
  if (motionTimer) { clearTimeout(motionTimer); motionTimer = null; $('pWarn').textContent = ''; }
  if (st === 2 && counter.sample(a, e.timeStamp || performance.now())) hit();
}
function stopMotion() {
  if (motionOn) removeEventListener('devicemotion', onMotion);
  motionOn = false;
  clearTimeout(motionTimer);
  $('bMotion').hidden = true; $('pWarn').textContent = '';
}
function hit() {
  if (typing || math !== null || !me || st !== 2 || me.round < 0) return;
  me.raw++; save();
  const big = $('big');
  big.textContent = me.raw;
  big.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], 110);
}
// 시험용: ?tap 이면 화면을 눌러도 한 번
if (q.has('tap')) addEventListener('pointerdown', (e) => { if (!e.target.closest('button,input')) hit(); });

// ---- 화면 꺼짐 방지
let lock = null;
async function wake() {
  if (!me || !link || !navigator.wakeLock || lock || document.visibilityState !== 'visible') return;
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
addEventListener('offline', () => { if (me && math) { quiz.tick(); netText(); } });
addEventListener('pagehide', () => { if (me && typing) leave(); else disconnect(!!me); });
addEventListener('pageshow', () => { if (!link) me ? start() : discover(); });
window.__s = { get me() { return me; }, get link() { return link; }, hit, get item() { return myItem; }, use: () => $('bItem').onclick() };

discover();

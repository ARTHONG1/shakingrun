// 학생 폰: 방 입장 → 흔들기 감지 → 누적 횟수 전송. 순위·상태는 교사 PC 방송을 그대로 보여 준다.
import { Link } from './net/mqtt.js';
import * as P from './net/proto.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const KEY = 'sr_me';
const TEAM_NAMES = ['1팀', '2팀', '3팀', '4팀', '5팀', '6팀', '7팀', '8팀'];

let me = null; // {room,id,name,round,raw,tag}
try { me = JSON.parse(localStorage.getItem(KEY)); } catch {}
if (me && (Date.now() - (me.at || 0) > 3 * 3600e3 || (q.get('r') && q.get('r') !== me.room))) me = null;
const save = () => { me.at = Date.now(); localStorage.setItem(KEY, JSON.stringify(me)); };

let link = null, st = 0, tleft = 0, teams = 4, seenAt = 0, listed = false, sentRaw = -1, sentAt = 0, helloAt = 0, lastRank = 0, myTeam = -1;

// ---- 입장 화면
$('iRoom').value = q.get('r') || me?.room || '';
$('iName').value = me?.name || localStorage.getItem('sr_name') || '';
if (q.get('r')) $('iName').focus();
$('bJoin').onclick = async () => {
  const room = $('iRoom').value.trim(), name = P.cleanName($('iName').value);
  if (!/^\d{4}$/.test(room)) return ($('jWarn').textContent = '방 번호 4자리를 적어 주세요');
  if (!name) return ($('jWarn').textContent = '이름이나 번호를 적어 주세요');
  await askMotion();
  localStorage.setItem('sr_name', name);
  if (!me || me.room !== room) me = { room, id: (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0) || 1, round: -1, raw: 0, tag: -1 };
  me.name = name; save();
  start();
};

function start() {
  $('vJoin').classList.remove('on'); $('vPlay').classList.add('on');
  $('me').textContent = me.name;
  link?.stop();
  link = new Link({
    urls: P.brokerList(), mode: 'one', staged: 2, stageDelay: 4000,
    subs: [P.topicDown(me.room)],
    onMsg: (t, b) => recv(b),
    onState: (on) => { $('dot').className = on.length ? 'ok' : ''; netText(); if (on.length) { helloAt = 0; sentRaw = -1; } },
    maxAge: (u) => (P.isRelay(u) ? 50 * 60e3 : 0), rotateOk: () => st !== 2, // 예비 서버는 경기 중이 아닐 때 미리 갈아탄다
  });
  wake();
  // 새로고침 재입장은 누르기 없이 시작되므로 권한도 한 번 조용히 요청한다(안드로이드 크롬은 바로 허용, iOS는 화면을 누를 때 다시 요청)
  if (!motionOn) needPerm ? askMotion() : listenMotion();
}

function netText() {
  const on = link?.online.length;
  const fresh = performance.now() - seenAt < 4000;
  $('netT').textContent = !on ? '다시 연결하는 중… (흔든 횟수는 그대로 쌓여요)' : !seenAt ? '선생님 화면을 찾는 중…' : fresh ? `방 ${me.room} 연결됨` : '선생님 화면 신호를 기다리는 중…';
}

function recv(b) {
  const m = P.decode(b);
  if (!m) return;
  if (m.t === 11 && m.id === me.id) {
    link.stop(); localStorage.removeItem(KEY);
    $('msg').textContent = m.why ? '선생님이 새 방을 만들었어요' : '선생님이 명단에서 뺐어요';
    setTimeout(() => location.replace(location.pathname + (m.why ? '' : '?r=' + me.room)), 2500);
    return;
  }
  if (m.t !== 10) return;
  const mine = m.list.find((p) => p.id === me.id);
  // 같은 방 번호를 다른 교사가 쓰면 내 이름이 있는 화면만 따른다
  if (me.tag !== m.tag) { if (me.tag >= 0 && !mine && performance.now() - seenAt < 5000) return; me.tag = m.tag; save(); }
  seenAt = performance.now();
  if (m.round !== me.round) { me.round = m.round; me.raw = 0; sentRaw = -1; save(); }
  st = m.st; tleft = m.tleft; teams = m.teams; listed = !!mine;
  if (st === 0 && me.raw) { me.raw = 0; sentRaw = -1; save(); } // 대기 화면: 다음 판 준비(판 번호는 출발 때 오른다)
  if (mine) {
    if (mine.team !== myTeam) { myTeam = mine.team; const t = $('team'); t.textContent = teams > 1 ? TEAM_NAMES[mine.team] : '개인전'; t.style.background = P.TEAM_COLORS[mine.team]; t.style.color = '#1b1022'; }
    if (mine.rank !== lastRank) { lastRank = mine.rank; }
    $('rank').textContent = `${mine.rank}등 / ${m.list.length}명 · ${(mine.raw * 2.1).toFixed(0)}m`;
  }
  draw();
}

function draw() {
  const msg = $('msg');
  document.body.classList.toggle('fever', st === 2 && tleft <= 10);
  if (st === 0) msg.textContent = listed ? '입장 완료! 선생님이 출발하기를 기다려요' : '입장하는 중…';
  else if (st === 1) msg.textContent = `준비! ${Math.max(1, Math.ceil(tleft - 1))}`;
  else if (st === 2) msg.textContent = tleft <= 10 ? `🎄 피버 ×2 · ${tleft.toFixed(0)}초` : `흔들어! ${tleft.toFixed(0)}초`;
  else msg.textContent = '경기 끝! 선생님 화면을 봐요';
  $('big').textContent = me.raw;
  $('bar').firstChild.style.transform = `scaleX(${st === 2 ? tleft / 60 : st === 3 ? 0 : 1})`;
}

// ---- 전송: 입장 알림(명단에 오를 때까지 1.5초마다, 그 뒤 10초마다) + 누적 횟수(바뀌면 0.5초마다, 아니어도 3초마다)
setInterval(() => {
  if (!link || !me) return;
  const now = performance.now();
  netText();
  if (!link.online.length) return;
  if (now - helloAt > (listed ? 10000 : 1500)) { helloAt = now; link.publish(P.topicUp(me.room), P.hello(me.id, 0, me.name)); }
  if (me.round >= 0 && (st >= 2 || me.raw) && ((me.raw !== sentRaw && now - sentAt >= 500) || now - sentAt > 3000)) {
    if (link.publish(P.topicUp(me.room), P.steps(me.id, me.round, me.raw))) { sentRaw = me.raw; sentAt = now; }
  }
  // 선생님 신호가 8초 넘게 없으면 다른 중계 서버로 옮긴다
  if (seenAt && now - seenAt > 8000 && link.active && now - (link.rotAt || 0) > 8000) { link.rotAt = now; link.rotate(); }
  else if (!seenAt && link.active && now - link.active.born > 9000 && now - (link.rotAt || 0) > 9000) { link.rotAt = now; link.rotate(); }
}, 250);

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
addEventListener('pointerup', () => { if (needPerm && me?.name && $('vPlay').classList.contains('on')) askMotion(); });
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
  if (st !== 2 || me.round < 0) return;
  me.raw++; save();
  document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
  $('big').textContent = me.raw;
}
// 시험용: ?tap 이면 화면을 눌러도 한 번
if (q.has('tap')) addEventListener('pointerdown', (e) => { if (!e.target.closest('button,input')) hit(); });

// ---- 화면 꺼짐 방지
let lock = null;
async function wake() { try { if ('wakeLock' in navigator && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => (lock = null); } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); helloAt = 0; sentRaw = -1; } });
addEventListener('pagehide', () => link?.publish(P.topicUp(me?.room), P.bye(me?.id || 0)));
window.__s = { get me() { return me; }, get link() { return link; }, hit };

if (me && me.name) start(); // 새로고침: 같은 선수로 바로 다시 입장 (모든 선언 뒤에 실행)

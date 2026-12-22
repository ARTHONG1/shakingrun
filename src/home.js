import './home.css';
import { savedRoom } from './net/room.js';
import { reserve } from './net/reserve.js';
import { cleanRoom } from './net/proto.js';

const $ = id => document.getElementById(id);
function setupDialog(button) {
  const dialog = $(button.getAttribute('aria-controls'));
  button.onclick = () => {
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    for (const section of dialog.querySelectorAll('details')) section.open = false;
  });
}

export function home({ demo, params, open, audio }) {
  const brand = $('piBrand'); // 로고 없는 판에는 없다
  if (brand) setupDialog(brand);
  setupDialog($('lbGuide'));
  const form = $('createForm'), resume = $('resumeRoom'), status = $('homeStatus');
  if (demo) {
    form.hidden = true;
    $('demoRun').hidden = false;
    $('demoRun').onclick = () => open(null);
    return;
  }
  const code = params.get('room');
  const saved = savedRoom();
  const canRestore = saved && (!code || code === saved.code);
  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  function launch(session) {
    history.replaceState({ host: session.tag, code: session.code }, '');
    open(session);
  }
  // 같은 탭의 새로고침만 자동 복구한다. 일반 방문으로는 방을 열지 않는다.
  if (canRestore && reload && history.state?.host === saved.tag && history.state?.code === saved.code) {
    launch({ ...saved, resume: true, silent: true });
    return;
  }
  if (canRestore) {
    resume.hidden = false;
    resume.textContent = `이어하기 · ${saved.name || '방'} ${saved.code}`;
    resume.onclick = () => {
      const latest = savedRoom();
      if (latest?.tag !== saved.tag || latest.code !== saved.code) {
        status.textContent = '저장된 방이 바뀌었거나 만료됐어요. 새로고침해 주세요.';
        return;
      }
      start(latest);
    };
  }
  form.onsubmit = e => {
    e.preventDefault();
    if (canRestore && !confirm('흔들기나 수학을 선택하면 이전 방의 저장 기록이 바뀌어요. 타자 대결은 저장하지 않아요. 계속할까요?')) return;
    start(null);
  };
  let busy = false;
  $('createRoom').disabled = false;
  // 이 탭에서 직접 번호 변경을 요청한 경우에만 한 번 자동 생성한다.
  const change = history.state?.changeRoom;
  if (reload && typeof change === 'string' && !canRestore) {
    history.replaceState(null, '');
    $('roomName').value = change;
    start(null);
  }
  async function start(previous) {
    if (busy) return;
    busy = true;
    if (brand) brand.disabled = true;
    audio();
    for (const el of form.elements) el.disabled = true;
    try {
      const ticket = await reserve(previous?.code || code, text => status.textContent = text, !!previous);
      launch(previous ? { ...previous, resume: true, link: ticket.link } : { ...ticket, name: cleanRoom($('roomName').value) });
    } catch (error) {
      status.textContent = error.message;
      for (const el of form.elements) el.disabled = false;
      if (brand) brand.disabled = false;
      busy = false;
    }
  }
}

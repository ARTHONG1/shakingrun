import { Link } from './mqtt.js';
import * as P from './proto.js';

// 같은 번호를 동시에 확인하는 경우 작은 표식이 우선. 이미 열린 방은 무조건 우선한다.
// MQTT 연결이 실제로 열린 뒤부터 센다. 승인한 소켓을 그대로 Room에 넘겨 공백을 줄인다.
function probe(code, tag) {
  return new Promise((resolve, reject) => {
    const topic = P.topicDown(code), urls = P.brokerList();
    let observing, repeat, done = false;
    const backup = setTimeout(() => { if (!link.online.length) link.add(urls.at(-1)); }, 3000);
    const limit = setTimeout(() => finish('offline'), 12000);
    const link = new Link({
      urls: urls.length === 1 ? urls : urls.filter(u => !P.isRelay(u)), mode: 'all', subs: [topic],
      onMsg(t, b) {
        if (t !== topic) return;
        const m = P.decode(b);
        if (m?.t === 10 || (m?.t === 16 && m.tag < tag)) finish('busy');
      },
      onState(online) {
        if (done) return;
        if (!online.length) {
          clearTimeout(observing); clearInterval(repeat); observing = null;
        } else if (!observing) {
          observing = setTimeout(() => finish('ok'), 2200);
          const announce = () => link.publish(topic, P.claim(tag));
          repeat = setInterval(announce, 650);
          announce();
        }
      },
    });
    function finish(result) {
      if (done) return;
      done = true;
      clearTimeout(limit); clearTimeout(backup); clearTimeout(observing); clearInterval(repeat);
      if (result === 'ok') return resolve(link);
      link.stop();
      if (result === 'offline') reject(new Error('중계에 연결되지 않았어요. 인터넷을 확인하고 다시 시도해 주세요.'));
      else resolve(null);
    }
  });
}

export async function reserve(preferred, progress = () => {}, resume = false) {
  const tried = new Set();
  for (let i = 0; i < 5; i++) {
    let code = !i && /^\d{4}$/.test(preferred) ? preferred : String(1000 + Math.floor(Math.random() * 9000));
    while (tried.has(code)) code = String(1000 + ((+code - 999) % 9000));
    tried.add(code);
    const tag = crypto.getRandomValues(new Uint16Array(1))[0];
    progress(i ? '이미 사용 중인 번호예요. 다른 번호를 찾고 있어요…' : '방 번호를 확인하고 있어요…');
    const link = await probe(code, tag);
    if (link) return { code, tag, link };
    if (resume) throw new Error('이미 열려 있는 방 번호예요. 기존 교사 화면을 확인해 주세요.');
  }
  throw new Error('빈 방 번호를 찾지 못했어요. 다시 시도해 주세요.');
}

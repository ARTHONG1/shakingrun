// 교사 PC ↔ 학생 폰 메시지(바이너리, 리틀엔디언). 방 = 주제 두 개.
//  학생→교사  <방>/u : HELLO [1,id32,team,nameLen,name…] · STEPS [2,id32,round,raw16] · BYE [3,id32]
//  교사→학생  <방>/d : STATE [10,round,state,tleft16(0.1초),teams,tag16,n, n×(id32,rank,team,raw16)] · KICK [11,id32,why]
//  tag = 교사 화면마다 다른 임의 값. 같은 방 번호를 다른 교사가 쓰고 있는지 알아본다.
export const PREFIX = 'arthong1/sr1/';
export const topicUp = (room) => PREFIX + room + '/u';
export const topicDown = (room) => PREFIX + room + '/d';
export const ST = ['lobby', 'countdown', 'race', 'finish'];
export const MAX_PLAYERS = 40;

// 접속 순서: 공개 중계 두 곳을 먼저, 안 되면 우리 예비 서버(Cloud Run).
export const RELAY = 'wss://shakingrun-relay-1018805026593.asia-northeast3.run.app/mqtt';
export const PUBLIC = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export function brokerList() {
  const q = new URLSearchParams(location.search);
  const relay = q.get('relay') || RELAY;
  if (q.has('relayOnly')) return [relay];
  return [...PUBLIC, relay];
}
export const isRelay = (url) => !PUBLIC.includes(url);
export const relayHttp = (url) => url.replace(/^ws/, 'http').replace(/\/mqtt$/, '');

const te = new TextEncoder(), td = new TextDecoder();
export const cleanName = (s) => [...String(s).replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim()].slice(0, 8).join('');

export function hello(id, team, name) {
  const n = te.encode(cleanName(name)).slice(0, 24);
  const b = new Uint8Array(7 + n.length), v = new DataView(b.buffer);
  b[0] = 1; v.setUint32(1, id, true); b[5] = team; b[6] = n.length; b.set(n, 7);
  return b;
}
export function steps(id, round, raw) {
  const b = new Uint8Array(8), v = new DataView(b.buffer);
  b[0] = 2; v.setUint32(1, id, true); b[5] = round; v.setUint16(6, Math.min(65535, raw), true);
  return b;
}
export function bye(id) { const b = new Uint8Array(5); b[0] = 3; new DataView(b.buffer).setUint32(1, id, true); return b; }

export function state(round, st, tleft, teams, tag, list) {
  const n = Math.min(list.length, MAX_PLAYERS);
  const b = new Uint8Array(9 + n * 8), v = new DataView(b.buffer);
  b[0] = 10; b[1] = round; b[2] = st; v.setUint16(3, Math.max(0, Math.round(tleft * 10)), true); b[5] = teams; v.setUint16(6, tag, true); b[8] = n;
  for (let i = 0; i < n; i++) {
    const p = list[i], o = 9 + i * 8;
    v.setUint32(o, p.id, true); b[o + 4] = p.rank; b[o + 5] = p.team; v.setUint16(o + 6, Math.min(65535, p.raw), true);
  }
  return b;
}
export function kick(id, why = 0) { const b = new Uint8Array(6); b[0] = 11; new DataView(b.buffer).setUint32(1, id, true); b[5] = why; return b; }

/** 어떤 메시지든 객체로. 형식이 틀리면 null */
export function decode(b) {
  if (!b || b.length < 5) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), t = b[0];
  if (t === 1 && b.length >= 7 && b.length === 7 + b[6]) return { t, id: v.getUint32(1, true), team: b[5], name: cleanName(td.decode(b.subarray(7))) };
  if (t === 2 && b.length === 8) return { t, id: v.getUint32(1, true), round: b[5], raw: v.getUint16(6, true) };
  if (t === 3 && b.length === 5) return { t, id: v.getUint32(1, true) };
  if (t === 10 && b.length >= 9 && b.length === 9 + b[8] * 8) {
    const list = [];
    for (let i = 0; i < b[8]; i++) { const o = 9 + i * 8; list.push({ id: v.getUint32(o, true), rank: b[o + 4], team: b[o + 5], raw: v.getUint16(o + 6, true) }); }
    return { t, round: b[1], st: b[2], tleft: v.getUint16(3, true) / 10, teams: b[5], tag: v.getUint16(6, true), list };
  }
  if (t === 11 && b.length === 6) return { t, id: v.getUint32(1, true), why: b[5] };
  return null;
}

export const TEAM_COLORS = ['#3d8bff', '#ff4b5c', '#2fd27a', '#ffd23f', '#b06cff', '#ff8a2a', '#ff6fcf', '#c9d3e0'];

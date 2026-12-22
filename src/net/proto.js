// 교사 PC ↔ 학생 폰 메시지(바이너리, 리틀엔디언). 방 = 주제 두 개.
//  학생→교사  <방>/u : HELLO [1,id32,team,nameLen,name…] · STEPS [2,id32,round,raw16] · BYE [3,id32] · USE [4,id32,round,item]
//                     ANSWER [5,id32,round,seq16,choice] · TYPING [6,id32,round,seq16,raw16,streak16,best16]
//  교사→학생  <방>/d : STATE [10,round,state,tleft16(0.1초),teams,tag16,n, n×(id32,rank,team,raw16)] · KICK [11,id32,why]
//                     ITEMS [12,round,on,n, n×(id32,item,flags)] · EVENT [13,round,kind,item,n, n×id32]
//  tag = 교사 화면마다 다른 임의 값. 같은 방 번호를 다른 교사가 쓰고 있는지 알아본다.
import { DEFAULT_TIME, SHAKE_TIMES } from '../timing.js';
import { TOPICS } from '../math.js';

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
const cleanNameLong = s => String(s ?? "").replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim();
export const cleanName = s => [...cleanNameLong(s)].slice(0, 8).join('');

// 방 번호가 같아도 다른 교실의 점수·아이템은 받지 않는다. tag는 인증 수단은 아니다.
const tagged = (b, tag) => tag == null ? b : new Uint8Array([0x80 | b[0], tag & 255, tag >> 8, ...b.subarray(1)]);
export const cleanRoom = s => [...cleanNameLong(s)].slice(0, 16).join('');
export function label(tag, name) { return new Uint8Array([14, tag & 255, tag >> 8, ...te.encode(cleanRoom(name))]); }
export function claim(tag) { return new Uint8Array([16, tag & 255, tag >> 8, 0]); }
export function hello(id, team, name, tag) {
  const n = te.encode(cleanName(name));
  const b = new Uint8Array(7 + n.length), v = new DataView(b.buffer);
  b[0] = 1; v.setUint32(1, id, true); b[5] = team; b[6] = n.length; b.set(n, 7);
  return tagged(b, tag);
}
export function steps(id, round, raw, tag) {
  const b = new Uint8Array(8), v = new DataView(b.buffer);
  b[0] = 2; v.setUint32(1, id, true); b[5] = round; v.setUint16(6, Math.min(65535, raw), true);
  return tagged(b, tag);
}
export function bye(id, tag) { const b = new Uint8Array(5); b[0] = 3; new DataView(b.buffer).setUint32(1, id, true); return tagged(b, tag); }
// 한 판 최대 19회 지급. 상위 5비트는 선물 차수(구형 0), 하위 3비트는 종류.
export function use(id, round, item, tag, gift = 0) {
  const b = new Uint8Array(7);
  b[0] = 4; new DataView(b.buffer).setUint32(1, id, true);
  b[5] = round; b[6] = (gift << 3) | item;
  return tagged(b, tag);
}

/** 아이템 상태: 들고 있는 아이템과 걸린 효과(비트: 1 썰매, 2 느림, 4 방패, 8 별) */
export function items(round, on, list, tag) {
  const n = Math.min(list.length, MAX_PLAYERS);
  const b = new Uint8Array(4 + n * 6), v = new DataView(b.buffer);
  b[0] = 12; b[1] = round; b[2] = on ? 1 : 0; b[3] = n;
  for (let i = 0; i < n; i++) { const o = 4 + i * 6; v.setUint32(o, list[i].id, true); b[o + 4] = (list[i].gift << 3) | list[i].item; b[o + 5] = list[i].flags; }
  return tagged(b, tag);
}
/** 순간 소식. kind: 1 산타 등장, 2 맞음, 3 방패로 막음, 4 별로 튕김 */
export const EV = { santa: 1, hit: 2, shield: 3, star: 4 };
export function event(round, kind, item, ids = [], tag) {
  const n = Math.min(ids.length, MAX_PLAYERS);
  const b = new Uint8Array(5 + n * 4), v = new DataView(b.buffer);
  b[0] = 13; b[1] = round; b[2] = kind; b[3] = item; b[4] = n;
  for (let i = 0; i < n; i++) v.setUint32(5 + i * 4, ids[i], true);
  return tagged(b, tag);
}

// 문제 전문 대신 출제 조건과 학생별 시드만 공유한다. 보기 번호 0~3은 교사가 채점한다.
export function validMath(c) {
  return !!c && [60,180,300].includes(c.duration) && [0,1,2].includes(c.level) &&
    Array.isArray(c.topics) && c.topics.length > 0 && c.topics.length <= TOPICS.length &&
    new Set(c.topics).size === c.topics.length && c.topics.every(id => TOPICS.some(t => t.id === id && t.grade === c.grade)) &&
    // 비트 마스크에서 복원한 단 순서와 출제 순서가 같아야 같은 시드에서 같은 문제가 나온다.
    Array.isArray(c.tables) && c.tables.length > 0 && c.tables.length <= 8 &&
    c.tables.every((d,i) => Number.isInteger(d) && d >= 2 && d <= 9 && (!i || d > c.tables[i-1]));
}
export function answer(id, round, seq, choice, tag) {
  const b = new Uint8Array(9), v = new DataView(b.buffer);
  b[0] = 5; v.setUint32(1,id,true); b[5] = round; v.setUint16(6,seq,true); b[8] = choice;
  return tagged(b,tag);
}

export function validTyping(c) {
  return !!c && Number.isInteger(c.grade) && c.grade >= 1 && c.grade <= 9 && [30,60,120,180].includes(c.duration);
}

// 원문·키 입력 없이 누적 점수만 보낸다. 지우면 점수는 줄어도 갱신 번호는 항상 증가한다.
export function typingProgress(id, round, seq, score, streak, best, tag) {
  const b = new Uint8Array(14), v = new DataView(b.buffer);
  b[0] = 6; v.setUint32(1,id,true); b[5] = round;
  v.setUint16(6,seq,true); v.setUint16(8,score,true);
  v.setUint16(10,streak,true); v.setUint16(12,best,true);
  return tagged(b,tag);
}

export function state(round, st, tleft, teams, tag, list, math = null, duration = DEFAULT_TIME, typing = null, choosing = false) {
  const n = Math.min(list.length, MAX_PLAYERS);
  const base = 9 + n * 8;
  // 1분은 기존 형식. 다른 흔들기 경기는 끝에 전체 시간(초)을 1바이트로 넣어 도중 재접속도 지원한다.
  const extra = math ? 5 + math.topics.length + 11*n : typing ? 6 + 6*n : Number(duration !== DEFAULT_TIME);
  // 팀 수의 0x10 비트: 학습 원점수와 별도로 경기 기여도(16비트)를 뒤에 붙인다.
  // 예전 방은 기존 형식을 그대로 읽는다. 40명일 때도 80바이트만 추가한다.
  const scored = (math || typing) && list.some(p => p.score != null);
  const b = new Uint8Array(base + extra + (scored ? 2*n : 0)), v = new DataView(b.buffer);
  if (!math && !typing && extra) b[base] = duration;
  b[0] = 10; b[1] = round; b[2] = st; v.setUint16(3, Math.max(0, Math.round(tleft * 10)), true); b[5] = teams; v.setUint16(6, tag, true); b[8] = n;
  for (let i = 0; i < n; i++) {
    const p = list[i], o = 9 + i * 8;
    v.setUint32(o, p.id, true); b[o + 4] = p.rank; b[o + 5] = p.team; v.setUint16(o + 6, Math.min(65535, p.raw), true);
  }
  if (scored) {
    b[5] |= 16;
    for (let i = 0; i < n; i++) {
      const p = list[i], score = p.score ?? p.raw + (p.stars ?? 0);
      v.setUint16(base + extra + 2*i, score*2 + (p.half ? 1 : 0), true);
    }
  }
  if (choosing) b[5] |= 32; // 방 번호는 사용 중이지만 모드 확정 전에는 입장하지 않는다.
  if (math) {
    b[5] |= 128; // 수학 STATE 표시
    const mask = math.tables.reduce((bits,d) => bits | (1 << (d-2)),0);
    b.set([math.grade, math.level, (math.duration/60) | 128, mask, math.topics.length, ...math.topics],base);
    let o = base + 5 + math.topics.length;
    for (let i=0; i<n; i++,o+=11) {
      const p = list[i];
      // 최대 5분, 정답 간격 400ms: 황금별은 최대 250개. 실제 정답 수(raw)는 보존한다.
      b[o+10] = p.stars ?? 0;
      v.setUint16(o,p.seq,true); v.setUint32(o+2,p.seed,true); v.setUint16(o+6,p.streak,true);
      v.setUint16(o+8,Math.min(2000,Math.max(0,Math.ceil(p.wait))) | (p.review ? 32768 : 0),true);
    }
  } else if (typing) {
    b[5] |= 64; // 타자 STATE: 급수·시간·공통 시드 + 학생별 갱신 번호와 연속 성공
    b[base] = typing.grade; b[base+1] = typing.duration;
    v.setUint32(base+2,typing.seed,true);
    for (let i=0, o=base+6; i<n; i++,o+=6) {
      const p = list[i];
      v.setUint16(o,p.seq,true); v.setUint16(o+2,p.streak,true); v.setUint16(o+4,p.best,true);
    }
  }
  return b;
}
export function kick(id, why = 0, tag) { const b = new Uint8Array(6); b[0] = 11; new DataView(b.buffer).setUint32(1, id, true); b[5] = why; return tagged(b, tag); }

/** 어떤 메시지든 객체로. 형식이 틀리면 null */
export function decode(b) {
  if (!b || b.length < 4) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), t = b[0];
  if (t & 128) {
    const type = t & 127;
    if (![1,2,3,4,5,6,11,12,13].includes(type) || b.length > 6 + MAX_PLAYERS * 6) return null;
    const msg = decode(new Uint8Array([type, ...b.subarray(3)]));
    return msg && { ...msg, tag: v.getUint16(1, true) };
  }
  if (t === 16 && b.length === 4) return { t, tag: v.getUint16(1, true) };
  if (t === 14 && b.length <= 67) return { t, tag: v.getUint16(1, true), name: cleanRoom(td.decode(b.subarray(3))) };
  if (t === 12 && b[2] <= 1 && b[3] <= MAX_PLAYERS && b.length === 4 + b[3] * 6) {
    const list = [];
    for (let i = 0; i < b[3]; i++) {
      const o = 4 + i * 6, item = b[o + 4] & 7, gift = b[o + 4] >> 3;
      if (item > 6 || gift > 19 || b[o + 5] > 15) return null;
      list.push({ id: v.getUint32(o, true), item, gift, flags: b[o + 5] });
    }
    return { t, round: b[1], on: !!b[2], list };
  }
  if (b.length < 5) return null;
  if (t === 6 && b.length === 14) {
    const seq = v.getUint16(6,true), raw = v.getUint16(8,true), streak = v.getUint16(10,true), best = v.getUint16(12,true);
    if (!seq || streak > best || best > raw) return null;
    return { t, id:v.getUint32(1,true), round:b[5], seq, raw, streak, best };
  }
  if (t === 5 && b.length === 9 && b[8] < 4) return { t, id:v.getUint32(1,true), round:b[5], seq:v.getUint16(6,true), choice:b[8] };
  if (t === 4 && b.length === 7) {
    const item = b[6] & 7, gift = b[6] >> 3;
    if (item < 1 || item > 6 || gift > 19) return null;
    return { t, id: v.getUint32(1, true), round: b[5], item, gift };
  }
  if (t === 13 && b[2] >= 1 && b[2] <= 4 && b[3] <= 6 && b[4] <= MAX_PLAYERS && b.length === 5 + b[4] * 4) {
    const ids = [];
    for (let i = 0; i < b[4]; i++) ids.push(v.getUint32(5 + i * 4, true));
    return { t, round: b[1], kind: b[2], item: b[3], ids };
  }
  if (t === 1 && b[5] < 8 && b[6] <= 32 && b.length > 7 && b.length === 7 + b[6]) return { t, id: v.getUint32(1, true), team: b[5], name: cleanName(td.decode(b.subarray(7))) };
  if (t === 2 && b.length === 8) return { t, id: v.getUint32(1, true), round: b[5], raw: v.getUint16(6, true) };
  if (t === 3 && b.length === 5) return { t, id: v.getUint32(1, true) };
  if (t === 10 && b.length >= 9 && b[2] <= 3 && b[8] <= MAX_PLAYERS) {
    const teams = b[5] & 15, scored = !!(b[5] & 16), choosing = !!(b[5] & 32), n = b[8], base = 9 + n*8, list = [];
    if (teams < 1 || teams > 8 || b[5] >= 192 || b.length < base || (choosing && (b[2] || n))) return null;
    if (scored && (!(b[5] & 192) || !n)) return null;
    const end = b.length - (scored ? 2*n : 0);
    let math = null, typing = null, q = base, stride = 10;
    if (b[5] & 128) {
      q += 5 + b[base+4];
      // 수학 시간의 상위 비트가 0인 이전 방은 황금별 없이 읽는다.
      if (b[base+2] & 128) stride = 11;
      if (end !== q + n*stride) return null;
      const tables = [2,3,4,5,6,7,8,9].filter(d => b[base+3] & (1 << (d-2)));
      math = { grade:b[base], level:b[base+1], duration:(b[base+2] & 127)*60, tables, topics:[...b.subarray(base+5,q)] };
      if (!validMath(math)) return null;
    } else if (b[5] & 64) {
      q += 6; stride = 6;
      if (end !== q + n*stride) return null;
      typing = { grade:b[base], duration:b[base+1], seed:v.getUint32(base+2,true) };
      if (!validTyping(typing)) return null;
    } else if (b.length !== base && (b.length !== base + 1 || !SHAKE_TIMES.includes(b[base]))) return null;
    const duration = math?.duration ?? typing?.duration ?? b[base] ?? DEFAULT_TIME;
    for (let i=0; i<n; i++, q+=stride) {
      const o = 9 + i*8;
      if (!b[o+4] || b[o+4] > n || b[o+5] >= teams) return null;
      const p = { id:v.getUint32(o,true), rank:b[o+4], team:b[o+5], raw:v.getUint16(o+6,true) };
      if (math) {
        const flags = v.getUint16(q+8,true);
        Object.assign(p,{ seq:v.getUint16(q,true), seed:v.getUint32(q+2,true), streak:v.getUint16(q+6,true), wait:flags & 32767, review:!!(flags & 32768) });
        p.stars = stride === 11 ? b[q+10] : 0;
        if (p.stars * 3 > p.raw || p.wait > 2000 || p.streak > p.raw || p.raw > p.seq) return null;
      } else if (typing) {
        Object.assign(p,{ seq:v.getUint16(q,true), streak:v.getUint16(q+2,true), best:v.getUint16(q+4,true) });
        if (p.streak > p.best || p.best > p.raw || (!p.seq && p.raw)) return null;
      }
      if (scored) {
        const units = v.getUint16(end + 2*i, true);
        p.score = units >> 1;
        if (units & 1) p.half = true;
      }
      list.push(p);
    }
    return { t, round:b[1], st:b[2], tleft:v.getUint16(3,true)/10, teams, tag:v.getUint16(6,true), list, math, typing, duration, choosing };
  }
  if (t === 11 && b.length === 6) return { t, id: v.getUint32(1, true), why: b[5] };
  return null;
}

export const TEAM_COLORS = ['#3d8bff', '#ff4b5c', '#2fd27a', '#ffd23f', '#b06cff', '#ff8a2a', '#ff6fcf', '#c9d3e0'];

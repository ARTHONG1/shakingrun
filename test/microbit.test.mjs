import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFrames, openBoard } from '../src/microbit/serial.js';
import { ShakeCounter } from '../src/motion.js';
const bytes = line => new TextEncoder().encode(line);

test('USB 조각, 여러 줄, 잘못된 값과 과도한 길이 처리', () => {
  const samples = [];
  const feed = decodeFrames((...args) => samples.push(args));
  feed(bytes('startup\nSR1,1,0,0,-10'));
  feed(bytes('00,1,0\r\nSR1,26,2000,0,0,0,1\n' + 'a'.repeat(9000)));
  feed(bytes('SR1,32,0,0,1000,0,0\nSR1,33,9000,0,0,0,0\nSR1,34,0,0,0,0,2\n'));
  assert.deepEqual(samples, [[1,{x:0,y:0,z:-9.80665},1,0],[26,{x:19.6133,y:0,z:0},0,1]]);
});

test('기기 시계로 연속 흔들기 판정: 합쳐진 USB 패킷도 5회', () => {
  const counter = new ShakeCounter(); let hits = 0;
  const feed = decodeFrames((t,a) => { if (counter.sample(a,t)) hits++; });
  let batch = '';
  for(let i=0;i<40;i++) batch += `SR1,${i*25},0,0,${i%8===3 ? 2100 : 1000},0,0\n`;
  feed(bytes(batch)); assert.equal(hits,5);
});

test('실제 신호 확인 전에는 미연결, 중복 제거, 취소와 포트 잠금 해제', async () => {
  let controller; const log=[];
  const readable = new ReadableStream({start(c){controller=c;},cancel(){log.push('cancel');}});
  const port={readable,async open({baudRate}){log.push(baudRate);},async close(){assert.ok(!readable.locked); log.push('close');}};
  const session=openBoard({requestPort: async()=>port}, s=>log.push(s), t=>log.push(t));
  controller.enqueue(bytes('not a sensor\n'));
  await new Promise(setImmediate); assert.deepEqual(log,[115200,'waiting']);
  controller.enqueue(bytes('SR1,100,0,0,1000,0,0\n'.repeat(2)));
  await new Promise(setImmediate); session.stop(); await session.done;
  assert.deepEqual(log,[115200,'waiting','ready',100,'cancel','close','closed']);
});

test('기기 선택 취소와 권한 거부를 구분',async()=>{
  for (const [name, pattern] of [['NotFoundError',/취소/],['SecurityError',/권한/]]) {
    let msg;
    await openBoard({requestPort:async()=>{throw new DOMException('',name);}},(_,m)=>{msg=m;}).done;
    assert.match(msg,pattern);
  }
});

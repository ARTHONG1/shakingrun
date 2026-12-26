// 한 패킷: SR1,기기시간(ms),x,y,z(mg),A,B. USB 읽기 경계와 줄 경계는 무관하다.
const frame = /^SR1,(\d{1,10}),(-?\d{1,5}),(-?\d{1,5}),(-?\d{1,5}),([01]),([01])\r?$/;
const unit = 9.80665 / 1000;
export function decodeFrames(onSample) {
  const decoder = new TextDecoder();
  let tail = '', overflow = false;
  return bytes => {
    const lines = (tail + decoder.decode(bytes, { stream: true })).split('\n');
    tail = lines.pop();
    for (const line of lines) {
      if (overflow) { overflow = false; continue; }
      const match = line.length <= 64 && frame.exec(line);
      if (!match) continue;
      const [, t, x, y, z, a, b] = match.map(Number);
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 8192) continue;
      onSample(t, { x: x * unit, y: y * unit, z: z * unit }, a, b);
    }
    if (tail.length > 64) { tail = ''; overflow = true; }
  };
}

// 포트를 연 것만으로 연결 성공으로 보지 않는다. 전용 프로그램의 유효한 신호를 기다린다.
export function openBoard(serial, status, sample) {
  let reader, timer, stopping = false, ready = false, last = -1;
  let reason = '연결이 끊겼어요. USB를 확인하고 다시 연결하세요.';
  function stop(message = '') {
    if (stopping) return;
    stopping = true;
    reason = message;
    clearTimeout(timer);
    reader?.cancel().catch(() => {});
  }
  const decode = decodeFrames((time, ...data) => {
    if (stopping || time === last) return;
    if (!ready) { ready = true; status('ready'); }
    clearTimeout(timer);
    timer = setTimeout(() => stop('센서 신호가 멈췄어요. 다시 연결하세요.'), 3000);
    sample(time, ...data);
    last = time;
  });
  async function run() {
    let port, opened = false;
    try {
      port = await serial.requestPort({ filters: [{ usbVendorId: 0x0d28 }] });
      if (stopping) return;
      await port.open({ baudRate: 115200 });
      opened = true;
      if (stopping) return;
      status('waiting');
      reader = port.readable.getReader();
      timer = setTimeout(() => stop('센서 신호가 없어요. 설치 방법을 보고 전용 프로그램을 넣어 주세요.'), 6000);
      while (!stopping) {
        const { value, done } = await reader.read();
        if (done) break;
        decode(value);
      }
    } catch (e) {
      if (!stopping && !opened) {
        reason = e.name === 'NotFoundError' ? '선택을 취소했어요. 목록이 비었다면 데이터 케이블을 확인하세요.'
          : e.name === 'SecurityError' ? 'USB 접근이 차단됐어요. 학교 컴퓨터의 권한을 확인하세요.'
          : 'USB를 열 수 없어요. 다른 탭이나 편집기의 연결을 닫고 다시 시도하세요.';
      }
    } finally {
      clearTimeout(timer);
      reader?.releaseLock();
      reader = null;
      if (opened) await port.close().catch(() => {});
      status('closed', reason);
    }
  }
  const done = run();
  return { stop, done };
}

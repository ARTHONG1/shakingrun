// QR 생성기 검증: 여러 길이의 주소를 만들어 jsQR(개발용)로 다시 읽어 본다.
import { qr } from '../src/net/qr.js';
import jsQR from 'jsqr';

let fail = 0;
const base = 'https://arthong1.github.io/shakingrun/s.html?r=';
const cases = ['A', base + '1234', base + '9876&k=65535', 'x'.repeat(60), 'https://example.com/' + 'y'.repeat(120), '한글주소?r=4321'];
for (const t of cases) {
  const m = qr(t), q = 4, n = m.length + q * 2, s = 4, W = n * s;
  const px = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (m[y][x])
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const o = (((y + q) * s + dy) * W + (x + q) * s + dx) * 4; px[o] = px[o + 1] = px[o + 2] = 0; }
  const r = jsQR(px, W, W);
  const ok = r && r.data === t;
  if (!ok) fail++;
  console.log(ok ? 'ok ' : 'FAIL', `v${(m.length - 17) / 4}`, t.length, r?.data?.slice(0, 40));
}
process.exit(fail ? 1 : 0);

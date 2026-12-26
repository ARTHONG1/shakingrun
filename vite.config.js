import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 교사는 단일 파일, 학생은 대화면에서만 3D 모듈을 지연 로드한다.
const page = process.env.PAGE || 'index';
// 로고 없는 판(class/). 같은 코드에서 협업 로고와 소개 창만 뺀다.
const microbit = !!process.env.MICROBIT;
const plain = microbit || !!process.env.PLAIN;
function boardPage(html) {
  const fragment = name => readFileSync(`src/microbit/${name}.html`, 'utf8');
  const student = html.includes('id="vJoin"');
  html = html.replace('</title>', ' · 마이크로비트 시험판</title>')
    .replace('</body>', `${fragment('guide')}<script type="module" src="/src/microbit/guide.js"></script></body>`);
  return student ? html.replace('CHRISTMAS SNOW RACE', '마이크로비트 시험판')
    .replace('</section>', `${fragment('panel')}</section>`)
    : html.replace('흔들기 · 수학 · 한글 타자로 달리는 우리 반 설원 레이스', '마이크로비트 시험판 · 스마트폰과 함께 달려요')
      .replace('</form>', '<button type="button" class="mbHelp" aria-haspopup="dialog" aria-controls="mbGuide">마이크로비트 설치 안내 · 다운로드</button></form>');
}
const FILM = { brand: '_Thb8HppruA', plain: '3cnVknlHdtU' }; // 유튜브 시연 영상(로고 있음, 없음)
const BRAND = /<!-- brand -->[\s\S]*?<!-- \/brand -->\n?/g;

const edition = {
  name: 'edition',
  enforce: 'pre',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      if (!plain) return html.replace(/<!-- \/?brand -->\n?/g, '');
      const out = html.replace(BRAND, '').replaceAll(FILM.brand, FILM.plain);
      if (page === 'index' && !out.includes(FILM.plain)) throw Error('로고 없는 판의 시연 영상을 바꾸지 못했습니다.');
      if (/연구회|애플파이|eduplay|piBrand|piMenu/i.test(out)) throw Error('로고 없는 판에 로고가 남았습니다.');
      return microbit ? boardPage(out) : out;
    },
  },
  // 각 판은 주소가 같아 저장소를 함께 쓴다. 방과 참가 기록이 섞이지 않게 이름을 나눈다.
  transform(code, id) {
    if (/\/src\/student\.js$/.test(id)) {
      // 일반판에는 USB 코드와 모듈 의존성을 남기지 않는다.
      code = code.replace(/\/\* mb \*\/([\s\S]*?)\/\* endmb \*\/\n?/g, microbit ? '$1\n' : '');
      if (!plain) return { code, map:null };
    }
    const key = plain && (/\/src\/net\/room\.js$/.test(id) ? 'sr_teacher' : /\/src\/student\.js$/.test(id) ? 'sr_me' : null);
    if (!key) return;
    const line = `const KEY = '${key}';`;
    if (!code.includes(line)) throw Error(`${id}: 저장 이름을 나누지 못했습니다.`);
    return { code: code.replace(line, `const KEY = '${key}_${microbit ? 'microbit' : 'class'}';`), map: null };
  },
};

export default defineConfig({
  base: './',
  plugins: [edition, ...(page === 'index' ? [viteSingleFile()] : [])],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    outDir: microbit ? 'dist/microbit' : plain ? 'dist/class' : 'dist',
    emptyOutDir: page === 'index',
    rollupOptions: { input: page + '.html' },
  },
  server: { host: true, port: 5180 },
});

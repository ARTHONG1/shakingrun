import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 교사는 단일 파일, 학생은 대화면에서만 3D 모듈을 지연 로드한다.
const page = process.env.PAGE || 'index';
// 로고 없는 판(class/). 같은 코드에서 협업 로고와 소개 창만 뺀다.
const plain = !!process.env.PLAIN;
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
      return out;
    },
  },
  // 두 판은 주소가 같아 저장소를 함께 쓴다. 방과 참가 기록이 섞이지 않게 이름을 나눈다.
  transform(code, id) {
    const key = plain && (/\/src\/net\/room\.js$/.test(id) ? 'sr_teacher' : /\/src\/student\.js$/.test(id) ? 'sr_me' : null);
    if (!key) return;
    const line = `const KEY = '${key}';`;
    if (!code.includes(line)) throw Error(`${id}: 저장 이름을 나누지 못했습니다.`);
    return { code: code.replace(line, `const KEY = '${key}_class';`), map: null };
  },
};

export default defineConfig({
  base: './',
  plugins: [edition, ...(page === 'index' ? [viteSingleFile()] : [])],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    outDir: plain ? 'dist/class' : 'dist',
    emptyOutDir: page === 'index',
    rollupOptions: { input: page + '.html' },
  },
  server: { host: true, port: 5180 },
});

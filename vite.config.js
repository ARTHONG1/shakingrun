import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 교사는 단일 파일, 학생은 수학 대화면에서만 3D 모듈을 지연 로드한다.
const page = process.env.PAGE || 'index';
export default defineConfig({
  base: './',
  plugins: page === 'index' ? [viteSingleFile()] : [],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    emptyOutDir: page === 'index',
    rollupOptions: { input: page + '.html' },
  },
  server: { host: true, port: 5180 },
});

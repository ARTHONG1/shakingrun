import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// npm run build → 교사 화면 dist/index.html, npm run build:s → 학생 폰 dist/s.html (각각 한 파일, 외부 자원 없음)
const page = process.env.PAGE || 'index';
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    emptyOutDir: page === 'index',
    rollupOptions: { input: page + '.html' },
  },
  server: { host: true, port: 5180 },
});

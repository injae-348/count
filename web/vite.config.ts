import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 메시지 타입은 서버와 같은 파일(src/types)을 그대로 쓴다.
const shared = fileURLToPath(new URL('../src/types', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': shared } },
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
});

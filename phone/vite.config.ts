import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const phone = `http://127.0.0.1:${process.env.CLIPY_PHONE_PORT || 8878}`;

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5278,
    strictPort: true,
    proxy: { '/api': phone, '/p': phone, '/ws': { target: phone.replace('http', 'ws'), ws: true } },
    fs: { allow: ['..'] },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});

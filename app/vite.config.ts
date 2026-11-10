import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = `http://127.0.0.1:${process.env.CLIPY_PORT || 8877}`;

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5277,
    strictPort: true,
    proxy: { '/api': api, '/mcp': api, '/ws': { target: api.replace('http', 'ws'), ws: true } },
    fs: { allow: ['..'] },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});

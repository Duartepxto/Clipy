import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5280, strictPort: true, fs: { allow: ['..'] } },
  build: {
    outDir: 'dist', emptyOutDir: true,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), trailer: resolve(import.meta.dirname, 'trailer.html'), android: resolve(import.meta.dirname, 'android/index.html') } },
  },
});

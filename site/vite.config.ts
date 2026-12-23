import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5280, strictPort: true, fs: { allow: ['..'] } },
  build: {
    outDir: 'dist', emptyOutDir: true,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), android: resolve(import.meta.dirname, 'android/index.html'), connect: resolve(import.meta.dirname, 'connect/index.html'), identity: resolve(import.meta.dirname, 'identity/index.html') } },
  },
});

import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { fill } from './partials';

const page = (p: string) => resolve(import.meta.dirname, p, 'index.html');

export default defineConfig({
  base: './',
  plugins: [{ name: 'clipy-partials', transformIndexHtml: { order: 'pre', handler: (html, ctx) => fill(html, ctx.path) } }],
  server: { host: '127.0.0.1', port: 5280, strictPort: true, fs: { allow: ['..'] } },
  build: {
    outDir: 'dist', emptyOutDir: true,
    rollupOptions: { input: { main: page('.'), project: page('project'), identity: page('identity'), phone: page('phone'), download: page('download'), android: page('android'), connect: page('connect') } },
  },
});

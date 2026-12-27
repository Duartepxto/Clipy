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
    // em desenvolvimento o pedido chega pelo proxy: tira-se a Origin do Vite (o servidor só aceita a sua)
    proxy: Object.fromEntries(['/api', '/p'].map((k) => [k, { target: phone, configure: (p: { on: (e: 'proxyReq', f: (r: { removeHeader: (h: string) => void }) => void) => void }) => p.on('proxyReq', (r) => r.removeHeader('origin')) }]).concat([['/ws', { target: phone.replace('http', 'ws'), ws: true }]] as never)),
    fs: { allow: ['..'] },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});

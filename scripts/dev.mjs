// Desenvolvimento: servidor (com --watch) + Vite, num só terminal.
import { spawn } from 'node:child_process';

const procs = [
  spawn(process.execPath, ['--watch', 'server/src/index.ts'], { stdio: 'inherit', env: process.env }),
  spawn('pnpm', ['--filter', '@clipy/app', 'dev'], { stdio: 'inherit', shell: true, env: process.env }),
];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) stop(); });

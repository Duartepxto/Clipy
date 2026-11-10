// Grava GIFs curtos da app real (Electron) com agentes a trabalhar de verdade.
// Uso: CLIPY_HOME=<dados de teste> CLIPY_WORKSPACE=<pastas> node scripts/record-demo.mjs [cena...]
// As tarefas são enviadas aos agentes durante a gravação; os modelos vêm de DEMO_MODEL.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8878;
const API = `http://127.0.0.1:${PORT}`;
const MODEL = process.env.DEMO_MODEL || 'opencode/big-pickle';
const H = { 'Content-Type': 'application/json', 'X-Clipy': '1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = (m, p, b) => fetch(API + p, { method: m, headers: H, body: b && JSON.stringify(b) }).then((r) => r.json());

const SCENES = {
  intro: { fresh: true, open: ' ', frames: 80, interval: 60, delay: 250 },
  team: {
    open: '#notour', frames: 70, interval: 80, delay: 2600,
    actions: [
      [0, 'Nova', 'Pesquisa em 3 frases o que é o protocolo MCP. Atualiza o teu estado com clipy_status enquanto trabalhas.'],
      [700, 'Iris', 'Lista os ficheiros da tua pasta e diz quantos são.'],
      [1400, 'Max', 'Lê o dashboard.html e resume-o numa frase.'],
    ],
  },
  systems: {
    open: '#notour&agent=@Max', frames: 60, interval: 80, delay: 3000,
    actions: [[0, 'Max', 'Lista os ficheiros da tua pasta, lê o dashboard.html e diz-me o que tem em 2 frases.']],
  },
  panel: {
    open: '#notour&agent=@Max&panel=approvals', frames: 26, interval: 90, delay: 3600,
  },
  handoff: {
    open: '#notour', frames: 80, interval: 90, delay: 2400,
    actions: [[0, 'Clipy', 'Usa clipy_ask_agent para perguntar à Nova qual é a capital da Austrália e depois diz-me a resposta numa frase.']],
  },
};

const electron = join('desktop', 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');

async function scene(name, s) {
  const dir = join(tmpdir(), 'clipy-gif', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const home = s.fresh ? join(tmpdir(), 'clipy-gif-fresh') : process.env.CLIPY_HOME;
  if (s.fresh) rmSync(home, { recursive: true, force: true });
  const env = {
    ...process.env, CLIPY_HOME: home, CLIPY_PORT: String(PORT), CLIPY_OPEN: s.open,
    CLIPY_CAPTURE: join(dir, 'f%03d.png'), CLIPY_CAPTURE_FRAMES: String(s.frames), CLIPY_CAPTURE_INTERVAL: String(s.interval),
    CLIPY_CAPTURE_DELAY: String(s.delay), CLIPY_CAPTURE_QUIT: '1',
  };
  // os ids dos agentes só se conhecem com o servidor ligado: lê-os do estado em disco
  if (s.open.includes('@')) {
    const { readFileSync } = await import('node:fs');
    const st = JSON.parse(readFileSync(join(home, 'state.json'), 'utf8'));
    env.CLIPY_OPEN = s.open.replace(/@(\w+)/, (_, n) => st.agents.find((a) => a.name === n)?.id || '');
  }
  const p = spawn(electron, ['desktop'], { env, stdio: 'ignore', shell: process.platform === 'win32' });
  const done = new Promise((r) => p.on('exit', r));
  if (s.actions || name === 'panel') {
    for (let i = 0; i < 60; i++) { if (await fetch(API + '/api/snapshot').then(() => true).catch(() => false)) break; await sleep(250); }
    const snap = await j('GET', '/api/snapshot');
    await j('PATCH', '/api/settings', { theme: process.env.DEMO_THEME || 'noite' });
    for (const a of snap.agents) if (a.engine !== 'opencode' || a.model !== MODEL) await j('PATCH', `/api/agents/${a.id}`, { engine: 'opencode', model: MODEL });
    // a gravação começa ~1 s depois do servidor + o atraso da cena
    const t0 = Date.now() + s.delay + 900;
    for (const [at, who, text] of s.actions || []) {
      await sleep(Math.max(0, t0 + at - Date.now()));
      const a = snap.agents.find((x) => x.name === who);
      if (a) await j('POST', '/api/send', { agentId: a.id, text });
    }
  }
  await done;
  execFileSync('python', [join('scripts', 'frames-to-gif.py'), dir, join('docs', 'media', `${name}.gif`), '960'], { stdio: 'inherit' });
}

const want = process.argv.slice(2);
for (const [name, s] of Object.entries(SCENES)) if (!want.length || want.includes(name)) await scene(name, s);

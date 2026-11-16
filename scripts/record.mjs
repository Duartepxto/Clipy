// Grava a app real (Electron) com agentes a trabalhar de verdade, para o README, o site e o trailer.
// Cada cena grava fotogramas (CLIPY_RECORD) e depois sai em MP4 (site/trailer) e GIF (README).
//
//   node scripts/record.mjs prep            # prepara uma equipa de demonstração (dados à parte)
//   node scripts/record.mjs map revolver …  # grava cenas (sem nomes: todas)
//
// Precisa de `pnpm build` antes (a janela usa desktop/dist) e do OpenCode instalado.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HOME = process.env.DEMO_HOME || join(tmpdir(), 'clipy-demo-home');
const WS = process.env.DEMO_WS || join(tmpdir(), 'clipy-demo-ws');
const PORT = 8879, PHONE = 8880;
const API = `http://127.0.0.1:${PORT}`;
const MODEL = process.env.DEMO_MODEL || 'opencode/deepseek-v4.1-flash-free';
const OUT_MEDIA = join(ROOT, 'docs', 'media');
const OUT_SITE = join(ROOT, 'site', 'public', 'media');
const H = { 'Content-Type': 'application/json', 'X-Clipy': '1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = (m, p, b, base = API, extra = {}) => fetch(base + p, { method: m, headers: { ...H, ...extra }, body: b && JSON.stringify(b) }).then((r) => r.json());
// um painel pequeno que o Max lê e mostra
const DASHBOARD = `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Lançamento · painel</title>
<style>body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#0b1020;color:#e8ecff;padding:40px}h1{font-size:28px;margin:0 0 6px}p{color:#9aa6d6;margin:0 0 28px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.c{background:#121a36;border:1px solid #23305e;border-radius:16px;padding:20px}.c b{display:block;font-size:34px;margin-top:6px}
.c span{color:#9aa6d6;font-size:13px}.up{color:#7cf0c8}.bar{height:120px;display:flex;align-items:flex-end;gap:10px;margin-top:22px}.bar i{flex:1;background:linear-gradient(#7db4ff,#4a63d9);border-radius:6px 6px 0 0}</style></head>
<body><h1>Lançamento — semana 3</h1><p>Atualizado pelo Max a partir dos dados da equipa.</p>
<div class="g"><div class="c"><span>Inscrições</span><b>2 418</b><span class="up">+18% esta semana</span></div><div class="c"><span>Ativos hoje</span><b>612</b><span class="up">+7%</span></div><div class="c"><span>Builds verdes</span><b>118/118</b><span class="up">sem falhas</span></div></div>
<div class="c" style="margin-top:16px"><span>Inscrições por dia</span><div class="bar"><i style="height:30%"></i><i style="height:42%"></i><i style="height:38%"></i><i style="height:55%"></i><i style="height:61%"></i><i style="height:74%"></i><i style="height:92%"></i></div></div></body></html>`;

const electron = join(ROOT, 'desktop', 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const env0 = { ...process.env, CLIPY_HOME: HOME, CLIPY_WORKSPACE: WS, CLIPY_PORT: String(PORT), CLIPY_PHONE_PORT: String(PHONE) };

async function waitApi(base = API) {
  for (let i = 0; i < 120; i++) { if (await fetch(base + '/api/snapshot').then((r) => r.ok).catch(() => false)) return; await sleep(250); }
  throw new Error('o servidor não arrancou');
}
const agentsByName = async () => Object.fromEntries((await j('GET', '/api/snapshot')).agents.map((a) => [a.name, a]));

// ── preparar a equipa de demonstração ──
async function prep() {
  rmSync(HOME, { recursive: true, force: true });
  rmSync(WS, { recursive: true, force: true });
  const srv = spawn(process.execPath, [join(ROOT, 'server', 'src', 'index.ts')], { env: env0, stdio: 'ignore' });
  try {
    await waitApi();
    await j('POST', '/api/onboard', { name: 'Ana', engine: 'opencode', template: 'starter' });
    const A = await agentsByName();
    for (const a of Object.values(A)) await j('PATCH', `/api/agents/${a.id}`, { engine: 'opencode', model: MODEL, approvals: 'auto' });
    await j('PATCH', '/api/settings', { theme: 'brasa' });
    await j('POST', '/api/channels', { name: 'lançamento', memberIds: [A.Max.id, A.Nova.id, A.Iris.id], rule: 'everyone' });
    // ficheiros que os agentes vão usar
    writeFileSync(join(A.Max.cwd, 'dashboard.html'), DASHBOARD);
    writeFileSync(join(A.Nova.cwd, 'fontes.md'), '# Fontes\n\n- Relatório de mercado 2026\n- Entrevistas com 12 clientes\n- Notas da equipa de produto\n');
    // um telemóvel emparelhado para a cena do telemóvel
    await j('POST', '/api/phone-access', { enabled: true });
    const pair = await j('POST', '/api/phone-access/pair');
    const claim = await fetch(`http://127.0.0.1:${PHONE}/p/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pair.code, name: 'iPhone' }) }).then((r) => r.json());
    writeFileSync(join(HOME, 'demo-phone-token.txt'), claim.token);
    console.log('equipa pronta em', HOME);
  } finally { srv.kill(); await sleep(800); }
}

// ── cenas ──
const click = (text) => `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (b) b.click(); return !!b; })()`;
const clickWhen = (text, ms = 400) => `(() => { const t = setInterval(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled); if (b) { b.click(); clearInterval(t); } }, ${ms}); setTimeout(() => clearInterval(t), 40000); })()`;
// aprova o primeiro pedido pendente quando aparecer (cartão do chat no computador)
const approveWhen = () => `(() => { const seen = new WeakSet(); const t = setInterval(() => { const b = document.querySelector('.card.approval.pending .btn.primary'); if (b && !seen.has(b)) { seen.add(b); b.scrollIntoView({ block: 'center' }); setTimeout(() => b.click(), 900); } }, 300); setTimeout(() => clearInterval(t), 60000); })()`;
// escreve na caixa do chat e envia com Enter, como uma pessoa
const sendUi = (text) => `(() => { const ta = document.querySelector('.composer textarea'); if (!ta) return; ta.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 700); })()`;
const key = (k) => `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`;
const typeIn = (sel, value) => `(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`;
const aria = (label) => `(() => { const b = document.querySelector('[aria-label=${JSON.stringify(label)}]'); if (b) b.click(); })()`;

const SCENES = {
  intro: {
    fresh: true, ms: 13000, delay: 300,
    script: [[3600, typeIn('.wel-field input', 'A')], [3800, typeIn('.wel-field input', 'An')], [4000, typeIn('.wel-field input', 'Ana')], [5200, click('Começar')]],
  },
  map: {
    open: '#notour&noopen', ms: 14000,
    send: [[200, 'Nova', 'Pesquisa em 3 frases o que é o protocolo MCP. Usa clipy_status para mostrares o que estás a fazer.'], [900, 'Iris', 'Lista os ficheiros da tua pasta e diz quantos são.'], [1600, 'Max', 'Lê o dashboard.html e resume-o numa frase.']],
  },
  revolver: {
    open: '#notour&noopen&agent=@Max', ms: 11000, delay: 3200,
    script: [[1200, key('ArrowRight')], [2600, key('ArrowRight')], [4000, key('ArrowRight')], [5400, key('ArrowRight')], [6800, key('ArrowRight')], [8400, key('ArrowLeft')]],
  },
  chat: {
    open: '#notour&noopen&agent=@Max', ms: 30000, ask: 'Max',
    script: [[700, sendUi('Cria já o ficheiro ideias.md com 3 ideias curtas para o lançamento. Não penses muito.')], [1500, approveWhen()]],
  },
  show: {
    open: '#notour&noopen&agent=@Max', ms: 16000,
    script: [[700, sendUi('Mostra-me o dashboard.html com a ferramenta clipy_show (title "Dashboard", look true).')]],
  },
  handoff: {
    open: '#notour&noopen', ms: 18000,
    send: [[300, 'Clipy', 'Usa clipy_ask_agent para perguntar à Nova qual é a capital da Austrália e depois diz-me a resposta numa frase.']],
  },
  settings: {
    open: '#notour&noopen&settings=telemovel', ms: 12000, delay: 3200,
    script: [[1400, key('ArrowRight')], [2900, key('ArrowRight')], [4400, key('ArrowRight')], [5900, key('ArrowRight')], [7400, key('ArrowRight')], [9000, key('ArrowRight')]],
  },
  tools: {
    open: '#notour&noopen&agent=@Max', ms: 12000, delay: 3200,
    script: [[1000, aria('Explorador de ficheiros')], [2600, `(() => { const e = [...document.querySelectorAll('.entry')].find((x) => x.textContent.includes('dashboard')); e && e.click(); })()`], [5200, aria('Comandos que correu')], [7200, aria('Páginas que abriu')], [9600, key('Escape')]],
  },
  themes: {
    open: '#notour&noopen', ms: 9000,
    themes: [[600, 'noite'], [2300, 'por-do-sol'], [4000, 'aurora'], [5700, 'oceano'], [7400, 'brasa']],
  },
  composer: {
    open: '#notour&noopen&agent=@Max', ms: 9000,
    script: [[600, aria('Adicionar')], [2000, key('Escape')], [2500, click('Edições') + ' || ' + click('Auto') + ' || ' + click('Manual')], [3900, key('Escape')], [4400, aria('Contexto e uso')], [6200, key('Escape')], [6700, click('Médio')]],
  },
  phone: {
    phone: true, size: '430x900', ms: 22000, delay: 2500, ask: 'Max',
    send: [[3500, 'Max', 'Cria o ficheiro tarefas.md com 3 tarefas para hoje.']],
    script: [[800, `(() => { const r = [...document.querySelectorAll('.h-row')].find((x) => x.textContent.includes('Max')); r && r.click(); })()`], [1500, `(() => { const t = setInterval(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Permitir'); if (b) { setTimeout(() => b.click(), 1200); clearInterval(t); } }, 300); setTimeout(() => clearInterval(t), 30000); })()`]],
  },
};

async function scene(name, s) {
  const frames = join(tmpdir(), 'clipy-rec', name);
  rmSync(frames, { recursive: true, force: true });
  const home = s.fresh ? join(tmpdir(), 'clipy-rec-fresh') : HOME;
  if (s.fresh) rmSync(home, { recursive: true, force: true });
  const st = existsSync(join(home, 'state.json')) ? JSON.parse(readFileSync(join(home, 'state.json'), 'utf8')) : { agents: [] };
  const idOf = (n) => st.agents.find((a) => a.name === n)?.id || '';
  let script = s.script || [];
  if (s.phone) {
    const token = readFileSync(join(HOME, 'demo-phone-token.txt'), 'utf8').trim();
    script = [[0, `localStorage.setItem('clipy.phone.token', ${JSON.stringify(token)}); location.reload()`], ...script];
  }
  const scriptFile = join(tmpdir(), `clipy-rec-${name}.json`);
  writeFileSync(scriptFile, JSON.stringify(script));
  const env = {
    ...env0, CLIPY_HOME: home, CLIPY_SIZE: s.size || '1440x900', CLIPY_OPEN: (s.open || ' ').replace(/@(\w+)/, (_, n) => idOf(n)),
    CLIPY_RECORD: frames, CLIPY_RECORD_MS: String(s.ms), CLIPY_RECORD_DELAY: String(s.delay ?? 3000), CLIPY_SCRIPT: scriptFile, CLIPY_CAPTURE_QUIT: '1',
    ...(s.phone ? { CLIPY_LOAD: `http://127.0.0.1:${PHONE}/` } : {}),
  };
  const p = spawn(electron, ['desktop'], { cwd: ROOT, env, stdio: 'ignore', shell: process.platform === 'win32' });
  const done = new Promise((r) => p.on('exit', r));
  if (!s.fresh) {
    await waitApi();
    const A = await agentsByName();
    if (s.ask) await j('PATCH', `/api/agents/${A[s.ask].id}`, { approvals: 'ask' });
    const t0 = Date.now() + (s.delay ?? 3000) + 600;
    const jobs = [];
    for (const [at, who, text] of s.send || []) jobs.push(sleep(Math.max(0, t0 + at - Date.now())).then(() => j('POST', '/api/send', { agentId: A[who].id, text })).catch(() => undefined));
    for (const [at, theme] of s.themes || []) jobs.push(sleep(Math.max(0, t0 + at - Date.now())).then(() => j('PATCH', '/api/settings', { theme })).catch(() => undefined));
    await Promise.all(jobs);
    await done;
    // volta a deixar a equipa como estava para a cena seguinte
    if (s.ask) {
      const srv = spawn(process.execPath, [join(ROOT, 'server', 'src', 'index.ts')], { env: env0, stdio: 'ignore' });
      await waitApi(); await j('PATCH', `/api/agents/${A[s.ask].id}`, { approvals: 'auto' }); srv.kill(); await sleep(600);
    }
  } else await done;
  mkdirSync(OUT_MEDIA, { recursive: true });
  mkdirSync(OUT_SITE, { recursive: true });
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'encode.mjs'), frames, join(OUT_SITE, name), '--mp4', '--width=1600'], { stdio: 'inherit' });
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'encode.mjs'), frames, join(OUT_MEDIA, name), '--gif', `--gif-width=${s.phone ? 380 : 800}`], { stdio: 'inherit' });
}

const want = process.argv.slice(2);
if (want[0] === 'prep') await prep();
else for (const [name, s] of Object.entries(SCENES)) if (!want.length || want.includes(name)) { console.log('·', name); await scene(name, s); }


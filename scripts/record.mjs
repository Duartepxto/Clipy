// Records the real app (Electron) with agents doing real work, for the README.
// Each scene captures frames (CLIPY_RECORD) and is encoded to a GIF (docs/media).
//
//   node scripts/record.mjs prep            # prepara uma equipa de demonstração (dados à parte)
//   node scripts/record.mjs map orbit …     # grava cenas (sem nomes: todas)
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
const H = { 'Content-Type': 'application/json', 'X-Clipy': '1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = (m, p, b, base = API, extra = {}) => fetch(base + p, { method: m, headers: { ...H, ...extra }, body: b && JSON.stringify(b) }).then((r) => r.json());
// um painel pequeno que o Max lê e mostra
const DASHBOARD = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Launch · dashboard</title>
<style>body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#0b1020;color:#e8ecff;padding:40px}h1{font-size:28px;margin:0 0 6px}p{color:#9aa6d6;margin:0 0 28px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.c{background:#121a36;border:1px solid #23305e;border-radius:16px;padding:20px}.c b{display:block;font-size:34px;margin-top:6px}
.c span{color:#9aa6d6;font-size:13px}.up{color:#7cf0c8}.bar{height:120px;display:flex;align-items:flex-end;gap:10px;margin-top:22px}.bar i{flex:1;background:linear-gradient(#7db4ff,#4a63d9);border-radius:6px 6px 0 0}</style></head>
<body><h1>Launch — week 3</h1><p>Updated by Max from the team’s data.</p>
<div class="g"><div class="c"><span>Signups</span><b>2,418</b><span class="up">+18% this week</span></div><div class="c"><span>Active today</span><b>612</b><span class="up">+7%</span></div><div class="c"><span>Green builds</span><b>118/118</b><span class="up">no failures</span></div></div>
<div class="c" style="margin-top:16px"><span>Signups per day</span><div class="bar"><i style="height:30%"></i><i style="height:42%"></i><i style="height:38%"></i><i style="height:55%"></i><i style="height:61%"></i><i style="height:74%"></i><i style="height:92%"></i></div></div></body></html>`;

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
    await j('POST', '/api/channels', { name: 'launch', memberIds: [A.Max.id, A.Nova.id, A.Iris.id], rule: 'everyone' });
    // ficheiros que os agentes vão usar
    writeFileSync(join(A.Max.cwd, 'dashboard.html'), DASHBOARD);
    writeFileSync(join(A.Nova.cwd, 'sources.md'), '# Sources\n\n- Market report 2026\n- Interviews with 12 customers\n- Product team notes\n');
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
// carrega num círculo da órbita à volta do agente (ou do Clipy nas definições)
const orb = (label) => `(() => { const b = [...document.querySelectorAll('.orb-it')].find((x) => x.querySelector('b')?.textContent.trim() === ${JSON.stringify(label)}); if (b) b.click(); })()`;
// escreve um endereço na barra do browser do agente e carrega Enter (espera que o browser abra)
const browseTo = (url) => `(() => { const t = setInterval(() => { const i = document.querySelector('[aria-label="Address or search"]'); if (!i || i.disabled) return; clearInterval(t); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(url)}); i.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => i.form ? i.form.requestSubmit() : i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 500); }, 300); setTimeout(() => clearInterval(t), 5000); })()`;
const aria = (label) => `(() => { const b = document.querySelector('[aria-label=${JSON.stringify(label)}]'); if (b) b.click(); })()`;

const SCENES = {
  intro: {
    fresh: true, ms: 13000, delay: 300,
    script: [[3600, typeIn('.wel-field input', 'A')], [3800, typeIn('.wel-field input', 'An')], [4000, typeIn('.wel-field input', 'Ana')], [5000, click('Continue')], [8200, click('Start')]],
  },
  map: {
    open: '#notour&noopen', ms: 14000,
    send: [[200, 'Nova', 'Research in 3 sentences what the MCP protocol is. Use clipy_status to show what you are doing.'], [900, 'Iris', 'List the files in your folder and say how many there are.'], [1600, 'Max', 'Read dashboard.html and sum it up in one sentence.']],
  },
  orbit: {
    open: '#notour&noopen&agent=@Max', ms: 11000, delay: 3200,
    script: [[1200, orb('Profile')], [2600, orb('Engine')], [4000, orb('Computer')], [5400, orb('Apps')], [6800, orb('Memory')], [8400, orb('Chat')]],
  },
  apps: {
    open: '#notour&noopen&agent=@Max', ms: 10000, delay: 3200,
    script: [[900, orb('Apps')], [2400, click('Add app') + ' || ' + click('Add')], [4600, `(() => { const b = [...document.querySelectorAll('.cat-card')].find((x) => x.textContent.includes('Email')); b && b.click(); })()`], [6200, typeIn('.cat-form input', 'ana@example.com')], [8200, orb('Chat')]],
  },
  chat: {
    open: '#notour&noopen&agent=@Max', ms: 30000, ask: 'Max',
    script: [[700, sendUi('Create the file ideas.md right now with 3 short ideas for the launch. Don’t overthink it.')], [1500, approveWhen()]],
  },
  show: {
    open: '#notour&noopen&agent=@Max', ms: 16000,
    script: [[700, sendUi('Show me dashboard.html with the clipy_show tool (title "Dashboard", look true).')]],
  },
  handoff: {
    open: '#notour&noopen', ms: 18000,
    send: [[300, 'Clipy', 'Use clipy_ask_agent to ask Nova what the capital of Australia is, then tell me the answer in one sentence.']],
  },
  settings: {
    open: '#notour&noopen&settings=telemovel', ms: 12000, delay: 3200,
    script: [[1400, orb('Engines')], [2900, orb('Keys')], [4400, orb('Appearance')], [5900, orb('Usage')], [7400, orb('Agents')], [9000, orb('Routines')]],
  },
  tools: {
    open: '#notour&noopen&agent=@Max', ms: 16000, delay: 3200,
    script: [[1000, aria('File explorer')], [2600, `(() => { const e = [...document.querySelectorAll('.entry')].find((x) => x.textContent.includes('dashboard')); e && e.click(); })()`], [4800, aria('Commands it ran')], [6400, aria('Open the agent’s browser')], [9600, clickWhen('Take control')], [10200, browseTo('en.wikipedia.org/wiki/Paper_clip')], [15200, key('Escape')]],
  },
  themes: {
    open: '#notour&noopen', ms: 9000,
    themes: [[600, 'noite'], [2300, 'por-do-sol'], [4000, 'aurora'], [5700, 'oceano'], [7400, 'brasa']],
  },
  composer: {
    open: '#notour&noopen&agent=@Max', ms: 9000,
    script: [[600, aria('Add')], [2000, key('Escape')], [2500, click('Edits') + ' || ' + click('Auto') + ' || ' + click('Manual')], [3900, key('Escape')], [4400, aria('Context and usage')], [6200, key('Escape')], [6700, click('Medium')]],
  },
  phone: {
    // abre a app (a animação do clipe) e, a seguir, a app a funcionar: abre o Max, pede um ficheiro e aprova
    phone: true, size: '430x932', ms: 40000, delay: 2500, ask: 'Max',
    send: [[1700, 'Max', 'Create the file tasks.md with 3 tasks for today.']],
    script: [[5600, `(() => { const r = [...document.querySelectorAll('.h-row')].find((x) => x.textContent.includes('Max')); r && r.click(); })()`], [6500, `(() => { const seen = new WeakSet(); const t = setInterval(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Allow' && !x.disabled && !seen.has(x)); if (b) { seen.add(b); setTimeout(() => b.click(), 1400); } }, 300); setTimeout(() => clearInterval(t), 60000); })()`]],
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
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'encode.mjs'), frames, join(OUT_MEDIA, name), '--gif', `--gif-width=${s.phone ? 380 : 800}`], { stdio: 'inherit' });
}

const want = process.argv.slice(2);
if (want[0] === 'prep') await prep();
else for (const [name, s] of Object.entries(SCENES)) if (!want.length || want.includes(name)) { console.log('·', name); await scene(name, s); }


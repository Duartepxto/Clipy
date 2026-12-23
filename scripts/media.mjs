// Fotografias e GIFs do README, tirados da app verdadeira com uma equipa de demonstração.
//   pnpm build && node scripts/bundle-server.mjs
//   node scripts/media.mjs            # tudo → docs/media/
//   node scripts/media.mjs map work   # só estas cenas
// Usa pastas temporárias e portas próprias: nunca toca nos teus dados nem gasta os teus planos.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './media/seed.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'docs', 'media');
const electron = createRequire(join(ROOT, 'desktop', 'package.json'))('electron');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const DEMO = readFileSync(join(ROOT, 'scripts', 'media', 'demo.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let PORT = 8300 + (process.pid % 400), PHONE = PORT + 700, DEBUG = PORT + 1400;

const btn = (t) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(t)})`;
const click = (sel) => `(${sel})?.click();`;
const q = (s) => `document.querySelector(${JSON.stringify(s)})`;
const orb = (n) => click(`[...document.querySelectorAll('.orb-it')].find((x) => x.querySelector('b')?.textContent.trim() === ${JSON.stringify(n)})`);
const nav = (i) => `document.querySelectorAll('.tb-nav button')[${i}].click();`;
const node = (n) => `(() => { const e = [...document.querySelectorAll('.node-hit')].find((x) => x.parentElement.textContent.includes(${JSON.stringify(n)})); e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })();`;
const type = (sel, v) => `(() => { const i = ${q(sel)}; if (!i) return; i.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })();`;
const typing = (at, sel, text, step = 45) => [...text].map((_, i) => [at + i * step, type(sel, text.slice(0, i + 1))]);
const key = (k) => `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }));`;
const theme = (t) => `M.snap.settings = { ...M.snap.settings, theme: ${JSON.stringify(t)} }; M.emit({ type: 'settings', settings: M.snap.settings });`;

/** --site: além do GIF do README, grava o MP4 e a capa para o site */
const SITE = process.argv.includes('--site');
const plan = { kind: 'approval', id: 'ap2', reqId: 'r2', title: 'Publish the launch page', detail: 'npm run deploy', status: 'pending', tool: 'Bash' };
/** pre: antes de gravar · ms: duração do GIF · script: [ms, js] · still: fotografia */
const SCENES = {
  intro: { fresh: true, w: 800, ms: 17000, script: [...typing(7600, '.wel-field input', 'Ana', 200), [9200, click(btn('Continue'))], [12200, click(btn('Start'))]] },
  map: { ms: 11000, script: [
    [700, `M.live('Clipy', { state: 'work', label: 'Passing it on' }); M.pass('Clipy', 'Max', 'Is the page ready?')`], [2100, `M.live('Clipy'); M.live('Max', { state: 'work', label: 'Reading the page' })`],
    [3600, `M.pass('Max', 'Iris', 'Test the prices')`], [5600, `M.pass('Nova', 'Memo', 'Save the sources')`], [6900, `M.live('Memo', { state: 'work', label: 'Writing it down' })`],
    [8000, `M.pass('Iris', 'Max', 'All good')`], [9400, `M.live('Iris', { state: 'happy' }); M.live('Max', { state: 'happy' })`]] },
  orbit: { pre: node('Max'), wait: 2200, ms: 9500, script: [[500, orb('Profile')], [2000, orb('Engine')], [3500, orb('Approvals')], [5000, orb('Routines')], [6500, orb('Memory')], [8000, orb('Chat')]] },
  chat: { pre: 'M.quiet();' + node('Max'), wait: 2200, ms: 11500, script: [
    [300, `M.live('Max', { state: 'work', label: 'Getting it ready' })`], [1700, `M.item('Max', ${JSON.stringify(plan)}); M.live('Max', { state: 'ask', label: 'needs your ok', pending: 1 }); M.onApprove = () => { M.item('Max', { ...${JSON.stringify(plan)}, status: 'allowed' }); M.live('Max', { state: 'work', label: 'Publishing' }); }`],
    [4600, click(`[...document.querySelectorAll('.approval button, .card button')].find((b) => /^(Allow|Approve)/.test(b.textContent.trim()))`)],
    [6900, `M.item('Max', { kind: 'tool', id: 'tl9', toolId: 'tl9', name: 'Bash', title: 'Ran npm run deploy', status: 'ok', category: 'run', input: 'npm run deploy', output: 'Published' })`],
    [7900, `M.item('Max', { kind: 'text', id: 'tx9', text: 'It’s live. The pricing table is on the page, on phone and desktop.' }); M.live('Max', { state: 'happy' })`]] },
  apps: { pre: node('Max'), wait: 2200, ms: 9500, script: [[500, orb('Apps')], [2000, click(btn('Add app'))], [4000, click(`[...document.querySelectorAll('.cat-card')].find((b) => b.textContent.includes('Email'))`)], ...typing(5400, '.cat-form input', 'ana@example.com', 90)] },
  tools: { pre: node('Max'), wait: 2200, ms: 9000, script: [[500, click(q('.ch-bar [aria-label="File explorer"], .ch-bar [title="File explorer"]'))], [1900, click(`[...document.querySelectorAll('.entry')].find((x) => x.textContent.includes('dashboard'))`)], [4100, click(q('.ch-bar [aria-label^="What changed"], .ch-bar [title^="What changed"]'))], [6300, click(q('.ch-bar [aria-label^="Commands"], .ch-bar [title^="Commands"]'))]] },
  themes: { w: 800, ms: 9500, script: [[1500, theme('noite')], [3100, theme('por-do-sol')], [4700, theme('aurora')], [6300, theme('oceano')], [7900, theme('brasa')]] },
  settings: { pre: click(q('[title="Settings"]')), wait: 1800, ms: 8000, script: [[400, orb('Engines')], [1900, orb('Appearance')], [3400, orb('Agents')], [4900, orb('Chat & alerts')], [6400, orb('Usage')]] },
  composer: { pre: `M.live('Max', { context: { threadId: M.lt('Max'), used: 48200, size: 200000, costUsd: 0.21 } });` + node('Max'), wait: 2200, ms: 9500, script: [[500, click(q('.composer [aria-label="Add"]'))], [2100, key('Escape')], [2600, click(`[...document.querySelectorAll('.composer button')].find((b) => /^(Manual|Edits|Auto)/.test(b.textContent.trim()))`)], [4200, key('Escape')], [4700, click(q('.model-trigger'))], [6300, key('Escape')], [6800, click(q('[aria-label="Context and usage"]'))]] },
  work: { pre: nav(1), wait: 1500, still: true },
  week: { pre: nav(2), wait: 1500, still: true },
  team: { pre: click(q('.team-open')), wait: 1800, still: true },
  channel: { pre: click(`[...document.querySelectorAll('.chan-core')][0]`), wait: 1800, still: true },
  show: { pre: click(q('.node-art')), wait: 2600, still: true },
  quick: { quick: true, ms: 9500, size: [760, 560], script: [...typing(700, '.quick input', 'What is on Thursday?', 55), [2300, `${q('.quick input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`]] },
  phone: { phone: true, ms: 14600, size: [402, 874], script: [[5600, click(q('.tabbar button:nth-of-type(4)'))], [7600, click(btn('Allow'))], [9200, click(q('.tabbar button:nth-of-type(1)'))], [10600, click(`[...document.querySelectorAll('.h-row')].find((x) => x.querySelector('b')?.textContent.startsWith('Max'))`)]] },
};

async function connect(match) {
  let t;
  for (let i = 0; i < 100 && !t; i++) { await sleep(200); try { t = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((x) => x.type === 'page' && match(x.url)); } catch { /* a arrancar */ } }
  if (!t) throw new Error('a janela não abriu');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const wait = {}, on = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait[m.id](m.result || {}); else on[m.method]?.(m.params); };
  const send = (method, params = {}) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (js) => { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) console.log('  !', r.exceptionDetails.exception?.description?.slice(0, 200)); return r.result?.value; };
  await send('Page.enable'); await send('Runtime.enable');
  return { send, run, on };
}

async function scene(name, s) {
  PORT++; PHONE++; DEBUG++;
  const tmp = mkdtempSync(join(tmpdir(), 'clipy-media-')), home = join(tmp, 'home'), ws = join(tmp, 'ws'), frames = join(tmp, 'frames');
  mkdirSync(frames); mkdirSync(home);
  if (!s.fresh) seed(home, ws);
  const env = { ...process.env, CLIPY_HOME: home, CLIPY_WORKSPACE: ws, CLIPY_PORT: String(PORT), CLIPY_PHONE_PORT: String(PHONE), CLIPY_OPEN: s.fresh ? '' : '#noopen&notour' };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(electron, [join(ROOT, 'desktop'), `--user-data-dir=${join(tmp, 'profile')}`, `--remote-debugging-port=${DEBUG}`, '--force-device-scale-factor=1', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'], { env, stdio: 'ignore' });
  try {
    const p = await connect((u) => !u.includes('#quick'));
    const [w, h] = s.size || [1280, 800];
    let url;
    const api = async (path, body, port = PORT) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'X-Clipy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    if (s.phone) {
      await sleep(1500); await api('/api/phone-access', { enabled: true });
      const pair = await api('/api/phone-access/pair', {}), claim = await api('/p/claim', { code: pair.code, name: 'Phone' }, PHONE);
      url = `http://127.0.0.1:${PHONE}/`;
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('clipy.phone.token', ${JSON.stringify(claim.token)}) } catch {}` });
    }
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s.still ? 1.5 : s.phone ? 2 : 1, mobile: false });
    if (!s.fresh) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: DEMO });
    const list = []; let t0 = 0, k = 0;
    p.on['Page.screencastFrame'] = (f) => { void p.send('Page.screencastFrameAck', { sessionId: f.sessionId }); if (t0) { const ms = Math.max(0, Math.round(f.metadata.timestamp * 1000 - t0)); const file = `${String(ms).padStart(6, '0')}-${String(k++).padStart(5, '0')}.jpg`; writeFileSync(join(frames, file), Buffer.from(f.data, 'base64')); list.push(ms); } };
    if (!s.still) await p.send('Page.startScreencast', { format: 'jpeg', quality: 94, everyNthFrame: 1 });
    if (s.fresh) t0 = Date.now();
    if (s.quick) url = `http://127.0.0.1:${PORT}/#quick`;
    if (url) { await p.send('Page.navigate', { url: 'about:blank' }); await p.send('Page.navigate', { url }); } else await p.send('Page.reload');
    if (!s.fresh) {
      for (let i = 0; i < 80 && !(await p.run(`!!window.M?.snap && !!document.querySelector('.map, .quick, .home')`)); i++) await sleep(100);
      if (s.phone) t0 = Date.now();
      if (s.phone && SITE) await p.run(`document.documentElement.style.setProperty('--sat', '62px')`); // no site aparece dentro de um iPhone: espaço para a ilha
      await p.run('M.start()');
      if (!s.phone) await sleep(2600);
    }
    for (const x of [s.pre, s.pre2, s.pre3]) if (x) { await p.run(x); await sleep(s.wait || 1200); }
    if (s.quick) await p.run(`document.body.style.background = '#1b1811'; M.onSend = (b) => { M.item('Clipy', { kind: 'user', id: 'q0', text: b.text }); M.live('Clipy', { state: 'work', label: 'Reading the calendar' }); setTimeout(() => { M.item('Clipy', { kind: 'text', id: 'q1', text: 'You have **two meetings** on Thursday:\\n\\n- 10:30 with the print shop\\n- 15:00 launch review' }); M.live('Clipy', { state: 'happy' }); }, 1900); }`);
    mkdirSync(OUT, { recursive: true });
    if (s.still) {
      const r = await p.send('Page.captureScreenshot', { format: 'png' }), png = join(tmp, 'x.png'); writeFileSync(png, Buffer.from(r.data, 'base64'));
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', png, '-quality', '90', join(OUT, `${name}.webp`)]);
      console.log('→', `${name}.webp`);
    } else {
      if (!t0) t0 = Date.now();
      const from = Date.now();
      for (const [at, js] of s.script) { await sleep(Math.max(0, from + at - Date.now())); await p.run(js); }
      await sleep(Math.max(0, from + s.ms - Date.now()));
      await p.send('Page.stopScreencast');
      execFileSync(process.execPath, [join(ROOT, 'scripts', 'encode.mjs'), frames, join(OUT, name), '--gif', `--gif-width=${s.phone ? 320 : s.quick ? 640 : s.w || 960}`, `--gif-fps=${s.phone ? 12 : 14}`], { stdio: 'inherit' });
      if (SITE) {
        const dir = join(ROOT, 'site', 'public', 'media'), to = join(dir, name);
        execFileSync(process.execPath, [join(ROOT, 'scripts', 'encode.mjs'), frames, to, '--mp4', `--width=${s.phone ? 804 : 1360}`, '--crf=23'], { stdio: 'inherit' });
        if (s.phone) for (const [at, still] of [[5.2, 'home'], [7.2, 'approvals'], [13.6, 'chat']]) execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(at), '-i', `${to}.mp4`, '-frames:v', '1', '-quality', '92', join(dir, `ph-${still}.webp`)]);
        execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-sseof', '-0.3', '-i', `${to}.mp4`, '-frames:v', '1', '-q:v', '4', `${to}-poster.jpg`]);
      }
      console.log('  ', list.length, 'fotogramas');
    }
  } finally {
    app.kill(); await sleep(900);
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 }); } catch { /* o Windows ainda tem um ficheiro aberto */ }
  }
}

const want = process.argv.slice(2).filter((a) => a !== '--site');
for (const [name, s] of Object.entries(SCENES)) if (!want.length || want.includes(name)) { console.log('·', name); await scene(name, s).catch((e) => { console.error('✗', name, e.message); process.exitCode = 1; }); }
process.exit();

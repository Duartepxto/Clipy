import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import WebSocket from 'ws';
import { existsSync, mkdirSync } from 'node:fs';
import { connectBrowserTools } from './browser-tools.ts';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join } from 'node:path';
import type { McpServer } from '../../shared/types.ts';
import { findAgent, HOME } from './store.ts';
import { which } from './util.ts';

export function agentBrowser(agentId: string): Extract<McpServer, { type: 'stdio' }> | null {
  const bundled = process.env.CLIPY_BROWSER_EXECUTABLE;
  const launcher = bundled && isAbsolute(bundled) && existsSync(bundled) ? bundled : which('agent-browser');
  if (!launcher) return null;
  let command = launcher;
  if (process.platform === 'win32' && /\.(bat|cmd)$/i.test(launcher)) {
    const modules = join(dirname(launcher), 'node_modules');
    const native = join('@agent-browser', `cli-win32-${process.arch}-msvc`, 'bin', 'agent-browser.exe');
    const candidates = [
      join(modules, native),
      join(modules, 'agent-browser', 'node_modules', native),
      join(modules, 'agent-browser', 'bin', `agent-browser-win32-${process.arch}.exe`),
    ];
    const installed = candidates.find(existsSync);
    if (!installed) return null;
    command = installed;
  }
  const session = browserSession(agentId);
  const env: Record<string, string> = {
    AGENT_BROWSER_SESSION: session,
    AGENT_BROWSER_PROFILE: join(HOME, 'browsers', session),
    AGENT_BROWSER_DOWNLOAD_PATH: browserDownloads(agentId),
    AGENT_BROWSER_HEADED: '0',
    AGENT_BROWSER_STREAM_MAX_WIDTH: '1280',
    AGENT_BROWSER_STREAM_MAX_HEIGHT: '800',
    AGENT_BROWSER_NO_WEBMCP: '1',
  };
  if (process.platform === 'win32') {
    const installRoots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter((path): path is string => !!path);
    const executable = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
      .flatMap((relative) => installRoots.map((root) => join(root, relative))).find(existsSync);
    if (executable) env.AGENT_BROWSER_EXECUTABLE_PATH = executable;
  }
  return { type: 'stdio', name: 'clipy_browser', command, args: ['mcp', '--tools', 'core', '--no-webmcp'], env };
}

function browserSession(agentId: string) {
  return 'clipy-panel-' + createHash('sha256').update(agentId).digest('hex').slice(0, 24);
}

function browserDownloads(agentId: string) {
  return join(HOME, 'browser-downloads', browserSession(agentId));
}

type BrowserToolClient = ReturnType<typeof connectBrowserTools>;
interface Viewport { width: number; height: number }
interface BrowserSession {
  client?: BrowserToolClient;
  viewers: Set<(message: object) => void>;
  holder?: WebSocket;
  viewersState: Map<WebSocket, (control: string) => void>;
  viewports: Map<WebSocket, Viewport>;
  active: number;
  frame?: Viewport;
  requestedViewport?: Viewport;
  resizing?: Promise<void>;
  /** o Clipy está a escrever uma sessão guardada: o agente espera */
  signing?: boolean;
  idle?: NodeJS.Timeout;
}
const sessions = new Map<string, BrowserSession>();
const run = promisify(execFile);
const MAX_FRAME = 4 * 1024 * 1024;

async function browserCommand(browser: NonNullable<ReturnType<typeof agentBrowser>>, args: string[], timeout = 30_000) {
  const { stdout } = await run(browser.command, ['--json', '--headed', 'false', ...args], {
    env: { ...process.env, ...browser.env }, timeout, windowsHide: true,
  });
  const result = JSON.parse(stdout);
  if (!result.success) throw new Error('Browser command failed');
  return result.data;
}

interface BrowserInvocation { name?: string; arguments?: { selector?: unknown; session?: unknown; all?: unknown; extraArgs?: unknown } }
const POINTER_ACTION = /^agent_browser_(click|dblclick|hover|check|uncheck|select)$/;

async function publishPointer(session: BrowserSession, browser: NonNullable<ReturnType<typeof agentBrowser>>, invocation: BrowserInvocation) {
  const selector = invocation.arguments?.selector;
  const frame = session.frame;
  const action = POINTER_ACTION.exec(invocation.name || '')?.[1];
  if (!session.viewers.size || !frame || !action || typeof selector !== 'string' || selector.length > 1024 || selector.startsWith('-')) return;
  try {
    const box = await browserCommand(browser, ['get', 'box', selector], 750);
    const x = (box.x + box.width / 2) / frame.width;
    const y = (box.y + box.height / 2) / frame.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      for (const notify of session.viewers) notify({ type: 'pointer', x, y, click: action !== 'hover' });
    }
  } catch { /* Pointer feedback must never block the browser action. */ }
}

function sessionFor(agentId: string) {
  const existing = sessions.get(agentId);
  if (existing) return existing;
  const session: BrowserSession = { active: 0, viewers: new Set(), viewersState: new Map(), viewports: new Map() };
  sessions.set(agentId, session);
  return session;
}

function controlChanged(session: BrowserSession) {
  for (const [viewer, update] of session.viewersState) {
    update(!session.holder ? 'agent' : session.holder !== viewer ? 'other' : session.active ? 'waiting' : 'user');
  }
}

function fitBrowser(session: BrowserSession, browser: NonNullable<ReturnType<typeof agentBrowser>>) {
  if (session.active || session.resizing || !session.frame) return;
  // The person driving the page sets its size. Otherwise use the first viewer.
  const target = (session.holder && session.viewports.get(session.holder)) || session.viewports.values().next().value;
  if (!target || (session.requestedViewport?.width === target.width && session.requestedViewport.height === target.height)) return;
  session.requestedViewport = target;
  if (session.frame.width === target.width && session.frame.height === target.height) return;
  session.resizing = browserCommand(browser, ['set', 'viewport', String(target.width), String(target.height)], 5000)
    .catch(() => { /* Keep the current page size if the engine refuses the resize. */ })
    .finally(() => {
      session.resizing = undefined;
      fitBrowser(session, browser);
    });
}

export function closeBrowserTools() {
  for (const session of sessions.values()) {
    clearTimeout(session.idle);
    session.client?.close();
  }
  sessions.clear();
}

export async function browserToolCall(agentId: string, method: 'tools/list' | 'tools/call', params: unknown) {
  const agent = findAgent(agentId);
  const browser = agent && agent.web !== false ? agentBrowser(agentId) : null;
  if (!browser) throw new Error('This agent’s browser is unavailable.');
  const session = sessionFor(agentId);
  const action = method === 'tools/call';
  if (action && session.holder) throw new Error('The user has taken control of this browser. Wait until they return control.');
  if (action && session.signing) throw new Error('Clipy is signing you in. Wait for clipy_sign_in to finish.');
  const invocation = (params || {}) as BrowserInvocation;
  const args = invocation.arguments;
  if (action && (args?.session != null || args?.all === true || (Array.isArray(args?.extraArgs) && args.extraArgs.some(
    (arg) => typeof arg === 'string' && /^--(?:session|headed|headless|all)(?:=|$)/.test(arg),
  )))) throw new Error('Use the browser session assigned to this agent.');
  if (session.active >= 16) throw new Error('Too many browser actions are pending.');
  clearTimeout(session.idle);
  mkdirSync(browserDownloads(agentId), { recursive: true });
  if (!session.client || session.client.closed) session.client = connectBrowserTools(browser);
  if (action) session.active++;
  try {
    if (action) {
      await session.resizing;
      await publishPointer(session, browser, invocation);
    }
    return await session.client.call(method, params);
  } finally {
    if (action) session.active--;
    if (!session.active) {
      controlChanged(session);
      fitBrowser(session, browser);
      session.idle = setTimeout(() => session.client?.close(), 60_000);
      session.idle.unref();
    }
  }
}

function displayBrowserUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 8192) return '';
  const url = URL.parse(value);
  if (!url || (!['http:', 'https:'].includes(url.protocol) && url.href !== 'about:blank')) return '';
  url.username = '';
  url.password = '';
  return url.href;
}

function browserTabs(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 80).flatMap((tab) => {
    if (!tab || typeof tab.tabId !== 'string' || !/^t[1-9]\d{0,8}$/.test(tab.tabId)) return [];
    return [{ id: tab.tabId, title: typeof tab.title === 'string' ? tab.title.slice(0, 256) : '', url: displayBrowserUrl(tab.url), active: tab.active === true }];
  });
}

export function attachBrowser(agentId: string, viewer: WebSocket, localFiles = true) {
  const agent = findAgent(agentId);
  const browser = agent?.web !== false && agent ? agentBrowser(agentId) : null;
  const send = (message: object) => {
    if (viewer.readyState === WebSocket.OPEN && viewer.bufferedAmount < MAX_FRAME) viewer.send(JSON.stringify(message));
  };
  if (!browser) {
    send({ type: 'error', message: process.platform === 'win32'
      ? 'Install the Browser tools component in Clipy Setup, then reopen Clipy.'
      : 'Install agent-browser 0.43 or newer on this computer, then reopen Clipy.' });
    viewer.close();
    return;
  }

  const command = (args: string[]) => browserCommand(browser, args);

  const session = sessionFor(agentId);
  const fit = () => fitBrowser(session, browser);
  const sendControl = (control: string) => send({ type: 'control', control });
  session.viewers.add(send);
  session.viewersState.set(viewer, sendControl);
  controlChanged(session);
  mkdirSync(browserDownloads(agentId), { recursive: true });

  let stream: WebSocket | undefined;
  let navigation = Promise.resolve();
  let pendingNavigation = 0;
  let releasing = false;
  let streamPort: number;
  let inputQueue = Promise.resolve();
  let pendingInputs = 0;
  function relay(input: object, transient = false) {
    if (pendingInputs >= 32 || (transient && pendingInputs > 0)) return;
    pendingInputs++;
    inputQueue = inputQueue.then(async () => {
      await session.resizing;
      const current = findAgent(agentId);
      if (session.holder !== viewer || !current || current.web === false) return;
      const origin = `http://127.0.0.1:${streamPort}`;
      const response = await fetch(origin + '/api/command', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(input),
      });
      if (!response.ok) { await response.body?.cancel(); throw new Error('Browser input failed'); }
      const result = await response.json();
      if (!result.success) throw new Error('Browser input failed');
    }).catch(() => send({ type: 'notice', message: 'The browser did not accept that input.' }))
      .finally(() => { pendingInputs--; });
  }
  /** Um comando pelo servidor do stream já ligado (~100 ms); se falhar, pelo programa (~400 ms a arrancar). */
  async function daemon(action: Record<string, unknown>, fallback: string[]) {
    if (streamPort) {
      try {
        const origin = `http://127.0.0.1:${streamPort}`;
        const response = await fetch(origin + '/api/command', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
          headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(action),
        });
        if (response.ok) {
          const result = await response.json();
          if (result.success) return result.data;
        } else await response.body?.cancel();
      } catch { /* cai para o programa */ }
    }
    return command(fallback);
  }
  function releaseControl() {
    if (session.holder !== viewer || releasing) return;
    releasing = true;
    // Keep the agent paused until the last click, key or navigation finishes.
    void Promise.all([inputQueue, navigation]).finally(() => {
      if (session.holder === viewer) { session.holder = undefined; controlChanged(session); fit(); }
    });
  }
  viewer.once('close', () => {
    releaseControl();
    session.viewers.delete(send);
    session.viewersState.delete(viewer);
    session.viewports.delete(viewer);
    if (!session.viewers.size) {
      session.frame = undefined;
      session.requestedViewport = undefined;
    }
    fit();
    stream?.terminate();
  });
  viewer.on('error', () => stream?.terminate());
  viewer.on('message', async (raw) => {
    if (!findAgent(agentId) || findAgent(agentId)?.web === false) return;
    let input;
    try { input = JSON.parse(String(raw)); } catch { return; }
    if (!input || typeof input !== 'object') return;
    if (input.type === 'viewport') {
      const { width, height } = input;
      if (Number.isInteger(width) && width >= 200 && width <= 4096 &&
          Number.isInteger(height) && height >= 160 && height <= 2400) {
        session.viewports.set(viewer, { width, height });
        fit();
      }
      return;
    }
    if (stream?.readyState !== WebSocket.OPEN) return;
    if (input.type === 'take-control') {
      if (!session.holder) { releasing = false; session.holder = viewer; controlChanged(session); fit(); }
      return;
    }
    if (input.type === 'return-control') {
      releaseControl();
      return;
    }
    if (releasing || session.holder !== viewer || session.active) return;
    const tabId = typeof input.id === 'string' && /^t[1-9]\d{0,8}$/.test(input.id) ? input.id : null;
    let args: string[] | undefined;
    let action: Record<string, unknown> | undefined;
    switch (input.type) {
      case 'navigate': {
        const url = displayBrowserUrl(input.url);
        if (url && /^https?:/.test(url)) { args = ['open', url]; action = { action: 'navigate', url }; }
        break;
      }
      case 'back': case 'forward': case 'reload': args = [input.type]; action = { action: input.type }; break;
      case 'new-tab': args = ['tab', 'new']; action = { action: 'tab_new' }; break;
      case 'select-tab': if (tabId) { args = ['tab', tabId]; action = { action: 'tab_switch', tabId }; } break;
      case 'close-tab': if (tabId) { args = ['tab', 'close', tabId]; action = { action: 'tab_close', tabId }; } break;
      case 'downloads': {
        if (!localFiles) return;
        send({ type: 'downloads', path: browserDownloads(agentId) });
        return;
      }
      case 'copy': {
        // Only the user's selection. Exclude password inputs.
        const script = '(() => { const e = document.activeElement; if (e?.type === "password") return ""; if (e && typeof e.value === "string" && e.selectionStart !== null) return e.value.slice(e.selectionStart, e.selectionEnd).slice(0, 4096); return String(window.getSelection()).slice(0, 4096); })()';
        args = ['eval', script];
        action = { action: 'evaluate', script };
        break;
      }
      case 'upload': {
        if (!localFiles) return;
        if (Array.isArray(input.files) && input.files.length > 0 && input.files.length <= 12 &&
          input.files.every((path: unknown) => typeof path === 'string' && path.length <= 1024 && isAbsolute(path))) {
          args = ['upload', 'input[type=file]:not([disabled])', ...input.files];
        }
        break;
      }
    }
    if (args) {
      if (pendingNavigation >= 8) return;
      pendingNavigation++;
      const operation = args;
      const fast = action;
      navigation = navigation.then(async () => {
        await session.resizing;
        const current = findAgent(agentId);
        if (!current || current.web === false) return;
        try {
          const result = fast ? await daemon(fast, operation) : await command(operation);
          if (input.type === 'copy') {
            if (typeof result.result === 'string') send({ type: 'clipboard', text: result.result.slice(0, 4096) });
          } else if (input.type === 'upload') {
            send({ type: 'notice', message: 'Files attached to this page.' });
          } else await refreshTabs();
        } catch {
          send({ type: 'notice', message: input.type === 'upload' ? 'This page did not accept the selected files.' : 'The browser could not complete that action.' });
        }
      }).finally(() => { pendingNavigation--; });
      return;
    }
    if (input.type === 'input_mouse' && ['mouseMoved', 'mousePressed', 'mouseReleased', 'mouseWheel'].includes(input.eventType) &&
        [input.x, input.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 8192)) {
      if (input.eventType !== 'mouseReleased' && (session.resizing ||
          (input.viewportWidth !== undefined && (input.viewportWidth !== session.frame?.width || input.viewportHeight !== session.frame?.height)))) return;
      const { x, y, eventType, button, buttons, clickCount, deltaX, deltaY } = input;
      relay({ action: 'input_mouse', type: eventType, x, y,
        button: ['left', 'right', 'middle'].includes(button) ? button : 'none',
        buttons: Number.isInteger(buttons) && buttons >= 0 && buttons <= 31 ? buttons : 0,
        clickCount: clickCount === 2 ? 2 : clickCount === 1 ? 1 : 0,
        deltaX: Number.isFinite(deltaX) ? Math.max(-2000, Math.min(2000, deltaX)) : 0,
        deltaY: Number.isFinite(deltaY) ? Math.max(-2000, Math.min(2000, deltaY)) : 0 }, eventType === 'mouseMoved');
    }
    if (input.type === 'input_keyboard') {
      if (input.eventType === 'char' && typeof input.text === 'string' && input.text.length <= 4096) {
        relay({ action: 'keyboard', subaction: 'insertText', text: input.text });
      } else if (input.eventType === 'keyDown' && typeof input.key === 'string' &&
                 (/^(?:Backspace|Enter|Tab|Escape|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/.test(input.key) ||
                   (input.control === true && /^[a-z]$/i.test(input.key)))) {
        const modifiers = [input.control === true ? 'Control' : '', input.shift === true ? 'Shift' : ''].filter(Boolean);
        relay({ action: 'press', key: [...modifiers, input.key].join('+') });
      }
    }
  });

  async function refreshTabs() {
    const { tabs } = await daemon({ action: 'tab_list' }, ['tab', 'list']);
    const update = { type: 'tabs', tabs: browserTabs(tabs) };
    for (const notify of session.viewers) notify(update);
  }

  void (async () => {
    try {
      let status = await command(['stream', 'status']);
      if (!status.enabled) {
        try { status = await command(['stream', 'enable']); }
        catch { status = await command(['stream', 'status']); }
      }
      if (!Number.isInteger(status.port) || status.port < 1024 || status.port > 65535) throw new Error('Invalid stream port');
      if (viewer.readyState !== WebSocket.OPEN) return;
      streamPort = status.port;
      stream = new WebSocket(`ws://127.0.0.1:${streamPort}/?maxFps=${localFiles ? 30 : 12}`, { maxPayload: MAX_FRAME, handshakeTimeout: 10_000 });
      stream.on('message', (raw) => {
        if (findAgent(agentId)?.web === false || !findAgent(agentId)) { viewer.close(); return; }
        let msg;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg.type === 'frame' && typeof msg.data === 'string' && /^(?:\/9j\/|iVBORw0KGgo)/.test(msg.data)) {
          const { deviceWidth: width, deviceHeight: height } = msg.metadata || {};
          if ([width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 8192)) {
            session.frame = { width, height };
            send({ type: 'frame', data: msg.data, width, height });
            fit();
          }
        }
        if (msg.type === 'url') {
          const url = displayBrowserUrl(msg.url);
          if (url) send({ type: 'url', url });
        }
        if (msg.type === 'tabs') send({ type: 'tabs', tabs: browserTabs(msg.tabs) });
      });
      stream.on('error', () => { send({ type: 'error', message: 'Browser stream disconnected.' }); viewer.close(); });
      stream.on('close', () => viewer.close());
      if (!status.connected) await command(['open']);
      if (viewer.readyState === WebSocket.OPEN) await refreshTabs();
    } catch {
      send({ type: 'error', message: 'The browser could not start. Check agent-browser and try again.' });
      viewer.close();
    }
  })();
}

// ── Entrar com uma sessão guardada ───────────────────────────────────────
/** O site tem de ser o que guardaste, ou um subdomínio dele. */
export function sameSite(page: string, saved: string): boolean {
  const p = URL.parse(page), s = URL.parse(saved);
  if (!p || !s || p.protocol !== s.protocol) return false;
  const base = s.hostname.replace(/^www\./, '');
  return p.host === s.host || (!s.port && !p.port && (p.hostname === base || p.hostname.endsWith(`.${base}`)));
}

/** Marca os campos visíveis com uma chave desta vez: se a página mudar, a marca desaparece com ela. */
const findFields = (mark: string) => `(() => {
  const seen = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 4 && r.height > 4 && c.visibility !== 'hidden' && c.display !== 'none' && !e.disabled && !e.readOnly; };
  const all = [...document.querySelectorAll('input')].filter(seen);
  const text = all.filter((e) => ['text', 'email', 'tel', ''].includes((e.getAttribute('type') || '').toLowerCase()));
  const pass = all.find((e) => e.type === 'password');
  const code = all.find((e) => e.autocomplete === 'one-time-code' || /otp|totp|2fa|mfa|verification/i.test(e.name + ' ' + e.id));
  const hint = (e) => /user|e-?mail|login|account|identifier/i.test([e.name, e.id, e.autocomplete, e.placeholder, e.type].join(' ')) && e !== code;
  const user = text.find((e) => /username|email/.test(e.autocomplete)) || text.find(hint) || (pass && text.filter((e) => e !== code && pass.compareDocumentPosition(e) & 2).pop());
  if (user) user.setAttribute('data-clipy-user', '${mark}');
  if (pass) pass.setAttribute('data-clipy-pass', '${mark}');
  return { url: location.href, user: !!user, pass: !!pass, code: !!code };
})()`;
const CLEAR = `(() => { for (const e of document.querySelectorAll('input[type=password], [data-clipy-pass]')) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ''); e.dispatchEvent(new Event('input', { bubbles: true })); } return true; })()`;
interface Fields { url: string; user: boolean; pass: boolean; code: boolean }

export async function signIn(agentId: string, login: { name: string; url: string; username: string }, password: string): Promise<string> {
  const agent = findAgent(agentId);
  const browser = agent && agent.web !== false ? agentBrowser(agentId) : null;
  if (!browser) throw new Error('Your browser is unavailable.');
  const session = sessionFor(agentId);
  if (session.holder) throw new Error('The user has taken control of this browser. Wait until they return control.');
  if (session.signing || session.active) throw new Error('Wait for your other browser actions to finish first.');
  session.signing = true;
  const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  try {
    // página acabada de abrir: nada do que o agente lá tenha posto antes fica para ver a palavra-passe
    await browserCommand(browser, ['open', login.url]);
    let status = await browserCommand(browser, ['stream', 'status']);
    if (!status.enabled) status = await browserCommand(browser, ['stream', 'enable']).catch(() => browserCommand(browser, ['stream', 'status']));
    const origin = `http://127.0.0.1:${status.port}`;
    // pelo servidor local do browser e não pela linha de comandos, que outros programas podem ver
    const act = async (action: Record<string, unknown>) => {
      const r = await fetch(`${origin}/api/command`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(action) });
      const result = r.ok ? await r.json() : null;
      if (!result?.success) throw new Error('the page did not accept it');
      return result.data;
    };
    const mark = createHash('sha256').update(`${Math.random()}${Date.now()}`).digest('hex').slice(0, 16);
    const look = async (): Promise<Fields | null> => { try { return (await act({ action: 'evaluate', script: findFields(mark) })).result; } catch { return null; } };
    const until = async (ok: (f: Fields) => boolean, ms: number) => { const end = Date.now() + ms; let f = await look(); while (!(f && ok(f)) && Date.now() < end) { await pause(300); f = await look(); } return f; };
    const wrongPlace = (f: Fields) => `The sign-in page for ${login.name} went to ${new URL(f.url).host}, which is not the address the user saved. Nothing was typed. Ask them to save that address in Apps → Sign-ins if it is right.`;

    let f = await until((x) => x.user || x.pass, 10_000);
    if (!f) return `The page for ${login.name} didn’t load.`;
    if (!f.user && !f.pass) return `There is no sign-in form at ${displayBrowserUrl(f.url)}. You may already be signed in: check the page.`;
    if (!sameSite(f.url, login.url)) return wrongPlace(f);
    if (f.user && login.username) await act({ action: 'fill', selector: `[data-clipy-user="${mark}"]`, value: login.username });
    if (!f.pass) {
      await act({ action: 'press', key: 'Enter' });
      f = await until((x) => x.pass, 10_000);
      if (!f?.pass) return `Typed the user name for ${login.name}, but no password field appeared. Look at the page to see what it asks for.`;
      if (!sameSite(f.url, login.url)) return wrongPlace(f);
    }
    const before = f.url;
    try {
      await act({ action: 'fill', selector: `[data-clipy-pass="${mark}"]`, value: password });
      await act({ action: 'press', key: 'Enter' });
      f = await until((x) => !x.pass || x.url !== before, 8000);
    } finally { await act({ action: 'evaluate', script: CLEAR }).catch(() => undefined); }
    if (f?.code) return `${login.name} accepted the password and now asks for a code. Ask the user to take control of your browser and type it.`;
    if (f?.pass) return `Typed the user name and password for ${login.name}, but the form is still there. It may have refused them: look at the page for a message. Don’t try more than once; tell the user.`;
    return `Signed in to ${login.name}. The page is now ${f ? displayBrowserUrl(f.url) : 'loading'}. Check it before going on.`;
  } finally {
    session.signing = false;
  }
}

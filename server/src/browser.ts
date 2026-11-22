import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import WebSocket from 'ws';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { McpServer } from '../../shared/types.ts';
import { findAgent, HOME } from './store.ts';
import { which } from './util.ts';

export function agentBrowser(agentId: string): Extract<McpServer, { type: 'stdio' }> | null {
  const launcher = which('agent-browser');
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
  const session = 'clipy-panel-' + createHash('sha256').update(agentId).digest('hex').slice(0, 24);
  const env: Record<string, string> = {
    AGENT_BROWSER_SESSION: session,
    AGENT_BROWSER_PROFILE: join(HOME, 'browsers', session),
    AGENT_BROWSER_HEADED: '0',
    AGENT_BROWSER_STREAM_MAX_WIDTH: '1280',
    AGENT_BROWSER_STREAM_MAX_HEIGHT: '800',
    AGENT_BROWSER_NO_WEBMCP: '1',
  };
  if (process.platform === 'win32') {
    const chrome = join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
    if (existsSync(chrome)) env.AGENT_BROWSER_EXECUTABLE_PATH = chrome;
  }
  return { type: 'stdio', name: 'clipy_browser', command, args: ['mcp', '--tools', 'core', '--no-webmcp'], env };
}

const run = promisify(execFile);
const MAX_FRAME = 4 * 1024 * 1024;

export function attachBrowser(agentId: string, viewer: WebSocket) {
  const agent = findAgent(agentId);
  const browser = agent?.web !== false && agent ? agentBrowser(agentId) : null;
  const send = (message: object) => {
    if (viewer.readyState === WebSocket.OPEN && viewer.bufferedAmount < MAX_FRAME) viewer.send(JSON.stringify(message));
  };
  if (!browser) {
    send({ type: 'error', message: 'Enable web access and install agent-browser 0.43 or newer on this computer.' });
    viewer.close();
    return;
  }

  async function command(args: string[]) {
    const { stdout } = await run(browser!.command, ['--json', '--headed', 'false', ...args], {
      env: { ...process.env, ...browser!.env }, timeout: 30_000, windowsHide: true,
    });
    const result = JSON.parse(stdout);
    if (!result.success) throw new Error('Browser command failed');
    return result.data;
  }

  let stream: WebSocket | undefined;
  let navigating = false;
  let streamPort: number;
  let inputQueue = Promise.resolve();
  let pendingInputs = 0;
  function relay(input: object, transient = false) {
    if (pendingInputs >= 32 || (transient && pendingInputs > 0)) return;
    pendingInputs++;
    inputQueue = inputQueue.then(async () => {
      if (viewer.readyState !== WebSocket.OPEN || findAgent(agentId)?.web === false) return;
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
  viewer.once('close', () => stream?.terminate());
  viewer.on('error', () => stream?.terminate());
  viewer.on('message', async (raw) => {
    if (stream?.readyState !== WebSocket.OPEN || !findAgent(agentId) || findAgent(agentId)?.web === false) return;
    let input;
    try { input = JSON.parse(String(raw)); } catch { return; }
    if (!input || typeof input !== 'object') return;
    if (input.type === 'navigate' || ['back', 'forward', 'reload'].includes(input.type)) {
      if (navigating) return;
      let args = [input.type];
      if (input.type === 'navigate') {
        if (typeof input.url !== 'string' || input.url.length > 2048) return;
        const url = URL.parse(input.url);
        if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
        args = ['open', url.href];
      }
      navigating = true;
      try { await command(args); } catch { send({ type: 'notice', message: 'Could not load that page.' }); }
      finally { navigating = false; }
      return;
    }
    if (input.type === 'input_mouse' && ['mouseMoved', 'mousePressed', 'mouseReleased', 'mouseWheel'].includes(input.eventType) &&
        [input.x, input.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 8192)) {
      const { x, y, eventType, button, clickCount, deltaX, deltaY } = input;
      relay({ action: 'input_mouse', type: eventType, x, y,
        button: ['left', 'right', 'middle'].includes(button) ? button : 'none',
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
      stream = new WebSocket(`ws://127.0.0.1:${streamPort}/?maxFps=12`, { maxPayload: MAX_FRAME, handshakeTimeout: 10_000 });
      stream.on('message', (raw) => {
        if (findAgent(agentId)?.web === false || !findAgent(agentId)) { viewer.close(); return; }
        let msg;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg.type === 'frame' && typeof msg.data === 'string' && /^(?:\/9j\/|iVBORw0KGgo)/.test(msg.data)) {
          const { deviceWidth: width, deviceHeight: height } = msg.metadata || {};
          if ([width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 8192)) send({ type: 'frame', data: msg.data, width, height });
        }
        if (msg.type === 'url' && typeof msg.url === 'string' && msg.url.length <= 8192) {
          const url = URL.parse(msg.url);
          if (url && ['http:', 'https:', 'about:'].includes(url.protocol)) {
            url.username = ''; url.password = '';
            send({ type: 'url', url: url.href });
          }
        }
      });
      stream.on('error', () => { send({ type: 'error', message: 'Browser stream disconnected.' }); viewer.close(); });
      stream.on('close', () => viewer.close());
      if (!status.connected) await command(['open']);
    } catch {
      send({ type: 'error', message: 'The browser could not start. Check agent-browser and try again.' });
      viewer.close();
    }
  })();
}

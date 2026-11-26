import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { McpServer } from '../../shared/types.ts';

type NativeBrowser = Extract<McpServer, { type: 'stdio' }>;
const MAX_OUTPUT = 8 * 1024 * 1024;

export function connectBrowserTools(browser: NativeBrowser) {
  const child = spawn(browser.command, browser.args, {
    stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    env: { ...process.env, ...browser.env },
  });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timeout: NodeJS.Timeout }>();
  let id = 0;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    lines.close();
    child.kill();
    for (const entry of pending.values()) {
      clearTimeout(entry.timeout);
      entry.reject(new Error('The browser tool connection ended.'));
    }
    pending.clear();
  }

  child.once('error', close);
  child.once('exit', close);
  child.stdout.on('error', close);
  child.stdin.on('error', close);
  lines.on('line', (line) => {
    if (Buffer.byteLength(line) > MAX_OUTPUT) { close(); return; }
    let response;
    try { response = JSON.parse(line); } catch { return; }
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    clearTimeout(entry.timeout);
    if (response.error) entry.reject(new Error('The browser tool rejected the request.'));
    else entry.resolve(response.result);
  });

  function request(method: string, params: unknown): Promise<unknown> {
    if (closed) return Promise.reject(new Error('The browser tool connection ended.'));
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(close, 130_000);
      timeout.unref();
      pending.set(requestId, { resolve, reject, timeout });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
    });
  }
  const ready = request('initialize', {
    protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'Clipy', version: '1' },
  }).then(() => { child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); });

  return {
    close,
    get closed() { return closed; },
    async call(method: string, params: unknown) { await ready; return request(method, params); },
  };
}

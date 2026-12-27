// Driver do OpenCode pelo Agent Client Protocol (JSON-RPC em stdio).
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ToolCategory } from '../../../shared/types.ts';
import { onLines, spawnCli } from '../util.ts';
import { toolTitle, type EngineOptions, type EngineSession } from './types.ts';

const KIND: Record<string, ToolCategory> = {
  read: 'read', edit: 'edit', delete: 'edit', move: 'edit', search: 'search', execute: 'run', fetch: 'web', think: 'other', other: 'other',
};
const IMAGE: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

type Rpc = { id?: number | string; method?: string; params?: any; result?: any; error?: { code: number; message: string; data?: any } };

export function startOpenCode(o: EngineOptions): EngineSession {
  let proc: ChildProcess | null = null;
  let alive = false;
  let sessionId: string | null = null;
  let ready: Promise<void> | null = null;
  let replaying = false;
  let firstPrompt = !o.resume;
  let nextId = 1;
  const waiting = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
  const perms = new Map<string, { rpcId: number | string; options: { optionId: string; kind: string }[] }>();
  const acc = new Map<string, { kind: 'text' | 'thinking'; text: string }>();
  const toolMeta = new Map<string, { started: boolean }>();
  let stderr = '';

  const send = (obj: Rpc) => proc?.stdin?.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n');
  const call = (method: string, params: unknown) => new Promise<any>((ok, fail) => {
    const i = nextId++;
    waiting.set(i, { ok, fail });
    send({ id: i, method, params });
  });

  function flushText() {
    for (const [key, a] of acc) o.emit({ t: a.kind, key, text: a.text, done: true });
    acc.clear();
  }

  function onUpdate(u: any) {
    if (replaying) return;
    switch (u.sessionUpdate) {
      case 'agent_message_chunk':
      case 'agent_thought_chunk': {
        const kind = u.sessionUpdate === 'agent_message_chunk' ? 'text' : 'thinking';
        const key = `${kind}:${u.messageId || 'm'}`;
        // uma mensagem nova fecha as anteriores do mesmo tipo
        for (const [k, a] of acc) if (k !== key && a.kind === kind) { o.emit({ t: kind, key: k, text: a.text, done: true }); acc.delete(k); }
        const a = acc.get(key) || { kind, text: '' };
        if (u.content?.type === 'text') a.text += u.content.text;
        acc.set(key, a);
        o.emit({ t: kind, key, text: a.text, done: false });
        break;
      }
      case 'tool_call':
      case 'tool_call_update': {
        const tid = u.toolCallId;
        const meta = toolMeta.get(tid) || { started: false };
        const input = u.rawInput && Object.keys(u.rawInput).length ? JSON.stringify(u.rawInput, null, 2) : undefined;
        const paths = (u.locations || []).map((l: { path: string }) => l.path);
        if (!meta.started && (u.sessionUpdate === 'tool_call' || u.status === 'in_progress')) {
          meta.started = true;
          toolMeta.set(tid, meta);
          flushText();
          o.emit({ t: 'tool', toolId: tid, name: u.name || u.title || 'tool', title: prettyTitle(u), input, category: KIND[u.kind] || 'other', paths });
        } else if (meta.started && u.status === 'in_progress' && (input || paths.length)) {
          o.emit({ t: 'tool', toolId: tid, name: u.name || u.title || 'tool', title: prettyTitle(u), input, category: KIND[u.kind] || 'other', paths });
        }
        if (u.status === 'completed' || u.status === 'failed') {
          const out = (u.content || []).map((c: any) => (c.type === 'content' && c.content?.type === 'text' ? c.content.text : c.type === 'diff' ? `diff ${c.path}` : '')).join('\n');
          o.emit({ t: 'tool_done', toolId: tid, ok: u.status === 'completed', output: out.slice(0, 20000) });
        }
        break;
      }
      case 'usage_update':
        o.emit({ t: 'usage', used: u.used || 0, size: u.size || 0, costUsd: u.cost?.amount });
        break;
    }
  }

  function prettyTitle(u: any): string {
    const base = (p: string) => p.split(/[\\/]/).pop() || p;
    // o OpenCode corre ferramentas MCP dentro de um bloco de código; lemos
    // só os nomes e argumentos simples por regex (nunca executamos o código)
    const code = typeof u.rawInput?.code === 'string' ? u.rawInput.code : '';
    if (code) {
      const calls = [...code.matchAll(/tools\.(\w+)\.(\w+)\(([^)]*)\)/g)];
      if (!calls.length) return 'Ran code';
      return calls.map(([, server, tool, args]) => {
        const a: Record<string, string> = {};
        for (const [, k, v] of args.matchAll(/(\w+)\s*:\s*["'`]([^"'`]*)["'`]/g)) a[k] = v;
        return server === 'clipy' ? toolTitle(tool, a) : `${server} · ${tool}`;
      }).join(' · ');
    }
    const p = u.locations?.[0]?.path || u.rawInput?.filePath || u.rawInput?.path;
    switch (u.kind) {
      case 'read': return p ? `Read ${base(p)}` : u.title;
      case 'edit': return p ? `Edited ${base(p)}` : u.title;
      case 'execute': return u.rawInput?.description || (u.rawInput?.command ? `Ran \`${String(u.rawInput.command).slice(0, 60)}\`` : u.title);
      case 'search': return u.rawInput?.pattern ? `Searched “${String(u.rawInput.pattern).slice(0, 40)}”` : u.title;
      case 'fetch': return u.rawInput?.url ? `Abriu ${String(u.rawInput.url).replace(/^https?:\/\//, '').slice(0, 50)}` : u.title;
      default: return String(u.title || u.name || 'ferramenta').replace(/^clipy_/, '');
    }
  }

  function handle(line: string) {
    let m: Rpc;
    try { m = JSON.parse(line); } catch { return; }
    if (m.method && m.id !== undefined) {
      // pedido do agente para nós
      if (m.method === 'session/request_permission') {
        const p = m.params;
        const reqId = String(m.id);
        perms.set(reqId, { rpcId: m.id, options: p.options || [] });
        const kind = p.toolCall?.kind;
        if (o.approvals !== 'ask' && kind === 'edit') return answer(reqId, 'allow');
        const raw = p.toolCall?.rawInput || {};
        o.emit({
          t: 'permission', reqId, tool: p.toolCall?.title || kind || 'action', title: prettyTitle(p.toolCall || {}),
          detail: raw.command || JSON.stringify(raw, null, 2).slice(0, 4000), input: raw, kind: raw.command ? 'command' : undefined,
        });
      } else {
        send({ id: m.id, error: { code: -32601, message: 'method not supported by Clipy' } });
      }
      return;
    }
    if (m.method === 'session/update') return onUpdate(m.params?.update || {});
    if (m.id !== undefined && waiting.has(Number(m.id))) {
      const w = waiting.get(Number(m.id))!;
      waiting.delete(Number(m.id));
      if (m.error) w.fail(Object.assign(new Error(m.error.message), { data: m.error.data }));
      else w.ok(m.result);
    }
  }

  function answer(reqId: string, decision: 'allow' | 'deny' | 'always' | 'cancel') {
    const p = perms.get(reqId);
    if (!p) return;
    perms.delete(reqId);
    if (decision === 'cancel') return void send({ id: p.rpcId, result: { outcome: { outcome: 'cancelled' } } });
    const want = decision === 'deny' ? ['reject_once', 'reject_always'] : decision === 'always' ? ['allow_always', 'allow_once'] : ['allow_once', 'allow_always'];
    const opt = want.map((k) => p.options.find((x) => x.kind === k)).find(Boolean) || p.options[0];
    send({ id: p.rpcId, result: { outcome: { outcome: 'selected', optionId: opt?.optionId } } });
  }

  async function boot() {
    // o OpenCode só pergunta se a configuração dele mandar; o nível do agente decide o que fica "ask"
    const permission: Record<string, string> = o.approvals === 'auto' ? { edit: 'allow', bash: 'ask', webfetch: 'allow' } // os comandos passam pelo travão do Clipy
      : o.approvals === 'edits' ? { edit: 'allow', bash: 'ask', webfetch: 'ask' }
      : { edit: 'ask', bash: 'ask', webfetch: 'ask' };
    // "Use the web" desligado: o OpenCode recusa buscar páginas, como o Claude e o Codex já faziam
    if (o.web === false) permission.webfetch = 'deny';
    proc = spawnCli('opencode', ['acp'], { cwd: o.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...o.env, OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission }) } });
    alive = true;
    proc.on('error', (e) => { alive = false; o.emit({ t: 'error', message: `Couldn’t start OpenCode (${e.message}). Is it installed?` }); });
    proc.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    proc.on('close', () => {
      alive = false;
      for (const w of waiting.values()) w.fail(new Error(stderr.trim().split('\n').pop() || 'o OpenCode terminou'));
      waiting.clear();
      o.emit({ t: 'exit' });
    });
    onLines(proc.stdout, handle);
    await call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
    const mcpServers = [
      { type: 'http', name: 'clipy', url: o.mcp.url, headers: [{ name: 'Authorization', value: `Bearer ${o.mcp.token}` }] },
      ...o.mcpServers.map((s) => s.type === 'http'
        ? { type: 'http', name: s.name, url: s.url, headers: Object.entries(s.headers || {}).map(([name, value]) => ({ name, value })) }
        : { name: s.name, command: s.command, args: s.args, env: Object.entries(s.env || {}).map(([name, value]) => ({ name, value })) }),
    ];
    if (o.resume) {
      try {
        replaying = true;
        await call('session/load', { sessionId: o.resume, cwd: o.cwd, mcpServers });
        sessionId = o.resume;
      } catch {
        sessionId = null;
        firstPrompt = true;
      } finally { replaying = false; }
    }
    if (!sessionId) {
      const r = await call('session/new', { cwd: o.cwd, mcpServers });
      sessionId = r.sessionId;
      o.emit({ t: 'session', sessionId: r.sessionId });
    }
    if (o.model && o.model !== 'default') {
      await call('session/set_config_option', { sessionId, configId: 'model', value: o.model }).catch(() => undefined);
    }
    if (o.effort && o.effort !== 'medium') {
      const value = o.effort === 'max' ? 'high' : o.effort;
      await call('session/set_config_option', { sessionId, configId: 'effort', value }).catch(() => undefined);
    }
  }

  async function prompt(text: string, files: string[]) {
    try {
      if (!ready || !alive) ready = boot();
      await ready;
      const blocks: unknown[] = [];
      const body = firstPrompt ? `<clipy-context>\n${o.systemPrompt}\n</clipy-context>\n\n${text}` : text;
      firstPrompt = false;
      blocks.push({ type: 'text', text: body });
      for (const f of files) {
        const mime = IMAGE[extname(f).toLowerCase()];
        if (mime) {
          try { blocks.push({ type: 'image', mimeType: mime, data: readFileSync(f).toString('base64') }); continue; } catch { /* cai para link */ }
        }
        blocks.push({ type: 'resource_link', uri: pathToFileURL(f).href, name: f.split(/[\\/]/).pop() });
      }
      const r = await call('session/prompt', { sessionId, prompt: blocks });
      flushText();
      o.emit({ t: 'turn_end', stop: r?.stopReason || 'end_turn' });
    } catch (e) {
      flushText();
      const msg = (e as Error).message || String(e);
      if (/auth|login|api key|credential|unauthori/i.test(msg)) o.emit({ t: 'error', message: msg, auth: true });
      o.emit({ t: 'turn_end', stop: 'error', error: msg });
    }
  }

  return {
    get alive() { return alive; },
    send(text, files = []) { void prompt(text, files); },
    interrupt() {
      for (const reqId of [...perms.keys()]) answer(reqId, 'cancel');
      if (sessionId) send({ method: 'session/cancel', params: { sessionId } });
    },
    answer(reqId, decision) { answer(reqId, decision); },
    close() {
      alive = false;
      try { proc?.stdin?.end(); proc?.kill(); } catch { /* já terminou */ }
    },
  };
}

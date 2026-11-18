// Driver do Claude Code: `claude -p` em modo stream-json, com pedidos de
// permissão encaminhados para o Clipy pelo protocolo de controlo em stdio.
import type { ChildProcess } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { ModelUsage } from '../../../shared/types.ts';
import { estimateCostUsd } from '../pricing.ts';
import { id, onLines, spawnCli, writeAtomic } from '../util.ts';
import { categorize, toolTitle, type EngineOptions, type EngineSession } from './types.ts';

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

/**
 * Uso por modelo de um `result`. O `modelUsage` traz o id real de cada modelo
 * (o agente pode estar em "default", e os subagentes usam outros); sem ele,
 * usa-se o `usage` do turno com o modelo do agente.
 */
function modelsOf(m: Record<string, any>, agentModel: string): ModelUsage[] {
  const out: ModelUsage[] = [];
  for (const [model, u] of Object.entries((m.modelUsage || {}) as Record<string, Record<string, number>>)) {
    const t = { input: u.inputTokens || 0, output: u.outputTokens || 0, cacheRead: u.cacheReadInputTokens || 0, cacheWrite: u.cacheCreationInputTokens || 0 };
    out.push({ model, ...t, costUsd: u.costUSD || estimateCostUsd(model, t) });
  }
  if (!out.length && m.usage) {
    const u = m.usage;
    const t = { input: u.input_tokens || 0, output: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0 };
    out.push({ model: agentModel, ...t, costUsd: estimateCostUsd(agentModel, t) });
  }
  return out;
}

function stringifyResult(c: unknown): string {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((b) => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : '')).join('\n');
  return c == null ? '' : JSON.stringify(c);
}

export function startClaude(o: EngineOptions): EngineSession {
  const tmp = join(tmpdir(), 'clipy', id());
  const mcpFile = join(tmp, 'mcp.json');
  const promptFile = join(tmp, 'system.md');
  const extra = Object.fromEntries(o.mcpServers.map((s) => [s.name, s.type === 'http'
    ? { type: 'http', url: s.url, headers: s.headers || {} }
    : { type: 'stdio', command: s.command, args: s.args, env: s.env || {} }]));
  writeAtomic(mcpFile, JSON.stringify({ mcpServers: { ...extra, clipy: { type: 'http', url: o.mcp.url, headers: { Authorization: `Bearer ${o.mcp.token}` } } } }));
  writeAtomic(promptFile, o.systemPrompt);

  const args = [
    '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--mcp-config', mcpFile, '--append-system-prompt-file', promptFile,
    '--allowedTools', 'mcp__clipy',
  ];
  if (o.model && o.model !== 'default') args.push('--model', o.model);
  if (o.effort) args.push('--effort', o.effort === 'max' ? 'max' : o.effort);
  if (o.approvals === 'auto') args.push('--dangerously-skip-permissions');
  else args.push('--permission-prompt-tool', 'stdio', '--permission-mode', o.approvals === 'edits' ? 'acceptEdits' : 'default');
  if (!o.web) args.push('--disallowedTools', 'WebFetch', 'WebSearch');
  // só UUIDs do Claude Code: uma sessão de outra engine (ex.: `ses_…` do OpenCode,
  // de quando o agente mudou de engine) faz o `--resume` falhar em todas as mensagens
  const resume = o.resume && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.resume) ? o.resume : null;
  if (resume) args.push('--resume', resume);

  let proc: ChildProcess | null = null;
  let alive = false;
  let sessionId: string | null = resume;
  let turnOpen = false;
  let stderr = '';
  const streamed = new Set<string>(); // ids de mensagens com texto em streaming
  const acc = new Map<string, { kind: 'text' | 'thinking'; text: string }>();
  const blockKind = new Map<string, 'text' | 'thinking' | 'tool'>();
  const seenTools = new Set<string>();
  const pendingPerm = new Map<string, { input: unknown; suggestions: unknown }>();
  let currentMsg = '';

  const write = (obj: unknown) => { proc?.stdin?.write(JSON.stringify(obj) + '\n'); };

  function boot() {
    proc = spawnCli('claude', args, { cwd: o.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...o.env, CLAUDE_CODE_ENTRYPOINT: 'clipy', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } });
    alive = true;
    proc.on('error', (e) => {
      alive = false;
      o.emit({ t: 'error', message: `Couldn’t start Claude Code (${e.message}). Is it installed?` });
      if (turnOpen) { turnOpen = false; o.emit({ t: 'turn_end', stop: 'error', error: e.message }); }
    });
    proc.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    proc.on('close', (code) => {
      alive = false;
      if (turnOpen) {
        turnOpen = false;
        const msg = stderr.trim().split('\n').slice(-3).join(' ') || `the process exited (code ${code})`;
        o.emit({ t: 'turn_end', stop: 'error', error: msg });
      }
      o.emit({ t: 'exit' });
    });
    if (o.approvals !== 'auto') write({ type: 'control_request', request_id: id('init_'), request: { subtype: 'initialize' } });
    onLines(proc.stdout, handle);
  }

  function handle(line: string) {
    let m: Record<string, any>;
    try { m = JSON.parse(line); } catch { return; }
    switch (m.type) {
      case 'system':
        if (m.subtype === 'init' && m.session_id && m.session_id !== sessionId) {
          sessionId = m.session_id;
          o.emit({ t: 'session', sessionId: m.session_id });
        }
        break;
      case 'stream_event': {
        const ev = m.event || {};
        if (ev.type === 'message_start') currentMsg = ev.message?.id || id();
        else if (ev.type === 'content_block_start') {
          const key = `${currentMsg}:${ev.index}`;
          const k = ev.content_block?.type;
          blockKind.set(key, k === 'thinking' ? 'thinking' : k === 'text' ? 'text' : 'tool');
          if (k === 'text' || k === 'thinking') { acc.set(key, { kind: k, text: '' }); streamed.add(currentMsg); }
        } else if (ev.type === 'content_block_delta') {
          const key = `${currentMsg}:${ev.index}`;
          const a = acc.get(key);
          if (!a) break;
          if (ev.delta?.type === 'text_delta') a.text += ev.delta.text;
          else if (ev.delta?.type === 'thinking_delta') a.text += ev.delta.thinking;
          else break;
          o.emit({ t: a.kind, key, text: a.text, done: false });
        } else if (ev.type === 'content_block_stop') {
          const key = `${currentMsg}:${ev.index}`;
          const a = acc.get(key);
          if (a) { o.emit({ t: a.kind, key, text: a.text, done: true }); acc.delete(key); }
        }
        break;
      }
      case 'assistant': {
        const msg = m.message || {};
        const mid: string = msg.id || id();
        (msg.content || []).forEach((b: Record<string, any>, i: number) => {
          if (b.type === 'tool_use' && !seenTools.has(b.id)) {
            seenTools.add(b.id);
            const input = b.input || {};
            const paths = ['file_path', 'path', 'notebook_path'].map((k) => input[k]).filter((v) => typeof v === 'string');
            o.emit({ t: 'tool', toolId: b.id, name: b.name, title: toolTitle(b.name, input), input: JSON.stringify(input, null, 2), category: categorize(b.name), paths });
          } else if (!streamed.has(mid) && (b.type === 'text' || b.type === 'thinking')) {
            // sem mensagens parciais: emite o bloco inteiro de uma vez
            o.emit({ t: b.type, key: `${mid}:${i}`, text: b.type === 'text' ? b.text : b.thinking, done: true });
          }
        });
        if (m.error === 'authentication_failed') o.emit({ t: 'error', message: stringifyResult(msg.content), auth: true });
        break;
      }
      case 'user': {
        for (const b of m.message?.content || []) {
          if (b?.type === 'tool_result') o.emit({ t: 'tool_done', toolId: b.tool_use_id, ok: !b.is_error, output: stringifyResult(b.content).slice(0, 20000) });
        }
        break;
      }
      case 'control_request': {
        const r = m.request || {};
        if (r.subtype === 'can_use_tool') {
          pendingPerm.set(m.request_id, { input: r.input, suggestions: r.permission_suggestions });
          const input = r.input || {};
          o.emit({
            t: 'permission', reqId: m.request_id, tool: r.tool_name, title: toolTitle(r.tool_name, input),
            detail: typeof input.command === 'string' ? input.command : JSON.stringify(input, null, 2).slice(0, 4000),
          });
        }
        break;
      }
      case 'rate_limit_event': {
        const r = m.rate_limit_info || {};
        if (r.rateLimitType && r.status) o.emit({ t: 'rate_limit', type: String(r.rateLimitType), status: String(r.status), resetsAt: Number(r.resetsAt) || undefined });
        break;
      }
      case 'result': {
        turnOpen = false;
        const u = m.usage || {};
        const used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
        // numa subscrição (Pro/Max) total_cost_usd pode vir 0: estima-se pelos preços de cada modelo
        const models = modelsOf(m, o.model);
        const estimated = !m.total_cost_usd;
        const costUsd = m.total_cost_usd || models.reduce((s, x) => s + x.costUsd, 0);
        const window = Object.values((m.modelUsage || {}) as Record<string, { contextWindow?: number }>)[0]?.contextWindow;
        if (used) o.emit({ t: 'usage', used, size: window || (/\[1m\]/.test(o.model) ? 1_000_000 : 200_000), costUsd });
        const errors = Array.isArray(m.errors) ? m.errors.map(String).join(' ') : '';
        const err = m.is_error ? String(m.result || errors || `Claude Code stopped (${m.subtype || 'error'})`) : undefined;
        if (err && /log ?in|logged in|authenticat/i.test(err)) o.emit({ t: 'error', message: err, auth: true });
        o.emit({ t: 'turn_end', stop: m.subtype || 'end', costUsd, estimated, models, error: err });
        break;
      }
    }
  }

  return {
    get alive() { return alive; },
    send(text, files = []) {
      if (!alive) boot();
      turnOpen = true;
      const content: unknown[] = [];
      const others: string[] = [];
      for (const f of files) {
        const ext = extname(f).toLowerCase();
        if (IMAGE.has(ext)) {
          try {
            content.push({ type: 'image', source: { type: 'base64', media_type: `image/${ext === '.jpg' ? 'jpeg' : ext.slice(1)}`, data: readFileSync(f).toString('base64') } });
          } catch { others.push(f); }
        } else others.push(f);
      }
      content.push({ type: 'text', text: others.length ? `${text}\n\nFicheiros anexados:\n${others.map((f) => `- ${f}`).join('\n')}` : text });
      write({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: sessionId || '' });
    },
    interrupt() {
      if (alive) write({ type: 'control_request', request_id: id('int_'), request: { subtype: 'interrupt' } });
    },
    answer(reqId, decision) {
      const p = pendingPerm.get(reqId);
      if (!p) return;
      pendingPerm.delete(reqId);
      const response = decision === 'deny'
        ? { behavior: 'deny', message: 'The user denied this action.' }
        : { behavior: 'allow', updatedInput: p.input, ...(decision === 'always' && p.suggestions ? { updatedPermissions: p.suggestions } : {}) };
      write({ type: 'control_response', response: { subtype: 'success', request_id: reqId, response } });
    },
    close() {
      alive = false;
      try { proc?.stdin?.end(); proc?.kill(); } catch { /* já terminou */ }
      try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignora */ }
    },
  };
}

// Driver do Claude Code: `claude -p` em modo stream-json, com pedidos de
// permissão encaminhados para o Clipy pelo protocolo de controlo em stdio.
import type { ChildProcess } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { ModelUsage } from '../../../shared/types.ts';
import { estimateCostUsd } from '../pricing.ts';
import { id, onLines, spawnCli, writeAtomic } from '../util.ts';
import { MIN_CLAUDE, atLeast, categorize, toolTitle, type BackgroundTask, type EngineOptions, type EngineSession } from './types.ts';

/** Ao resumir uma conversa longa, isto fica tal como está. */
const COMPACT_NOTE = 'Quote the user’s requests and corrections word for word. Keep exactly: file paths read, changed or created; failing commands with their error lines; branch names and commit hashes; decisions made; and the plan, with what is done and what is left. Shorten only explanations and output that passed.';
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

type Totals = { usd: number; models: Map<string, ModelUsage> };

/**
 * O `result` traz os totais do processo desde que arrancou, não os do turno: o turno é a
 * diferença para o `result` anterior. Se um total desceu, o processo recomeçou a conta.
 */
export function turnSpend(now: { usd: number; models: ModelUsage[] }, before: Totals | null): { usd: number; models: ModelUsage[] } {
  if (!before) return now;
  const minus = (a: number, b: number) => (a >= b ? a - b : a);
  return {
    usd: minus(now.usd, before.usd),
    models: now.models.map((m) => {
      const b = before.models.get(m.model);
      return b ? { ...m, input: minus(m.input, b.input), output: minus(m.output, b.output), cacheRead: minus(m.cacheRead, b.cacheRead), cacheWrite: minus(m.cacheWrite, b.cacheWrite), costUsd: minus(m.costUsd, b.costUsd) } : m;
    }).filter((m) => m.input || m.output || m.cacheRead || m.cacheWrite),
  };
}

/** Ferramentas que o Clipy tem à sua maneira (rotinas, ramos, avisos): fora, para não haver duas e pesar menos. */
const REPLACED = ['CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup', 'RemoteTrigger', 'PushNotification', 'EnterWorktree', 'ExitWorktree', 'EnterPlanMode', 'ExitPlanMode', 'NotebookEdit', 'DesignSync', 'Workflow'];
/** Resultados de apps acima disto ficam num ficheiro que o agente pode ler aos poucos. */
const MCP_OUTPUT_TOKENS = '10000';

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
  if (o.side) {
    // cópia da conversa para responder já: só lê, não fica gravada e nunca pede nada (sem quem
    // responda, o Claude recusa sozinho). As ferramentas ficam as mesmas para aproveitar a cache.
    args.push('--permission-mode', 'default', '--fork-session', '--no-session-persistence');
    args[args.indexOf('mcp__clipy')] = 'Read,Grep,Glob';
  } else {
    // em Auto também se pergunta: quem responde é o Clipy (guard.ts), que só trava o que é perigoso
    args.push('--permission-prompt-tool', 'stdio', '--permission-mode', o.approvals === 'ask' ? 'default' : 'acceptEdits');
  }
  args.push('--disallowedTools', [...REPLACED, ...(o.web ? [] : ['WebFetch', 'WebSearch']), ...(o.offTools || [])].join(','));
  if (o.ownSetup === false) args.push('--strict-mcp-config', '--setting-sources', 'project');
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
  let totals: Totals | null = null;
  /** o que a última chamada ao modelo leu: é o tamanho real da conversa (o `result` soma todas as chamadas) */
  let contextUsed = 0;
  let cacheMs = 0;
  let compacting = false;
  const tasks = new Map<string, BackgroundTask>();
  const noteTasks = () => o.emit({ t: 'background', tasks: [...tasks.values()] });
  /** o Claude Code voltou ao trabalho sozinho (acabou um comando ou um subagente em segundo plano) */
  const woke = () => { if (!turnOpen && !compacting) { turnOpen = true; o.emit({ t: 'turn_start' }); } };

  const write = (obj: unknown) => { proc?.stdin?.write(JSON.stringify(obj) + '\n'); };

  function boot() {
    proc = spawnCli('claude', args, { cwd: o.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...o.env, CLAUDE_CODE_ENTRYPOINT: 'clipy', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_CRON: '1', MAX_MCP_OUTPUT_TOKENS: MCP_OUTPUT_TOKENS,
      // versões antigas matam o comando ao fim do tempo; as novas passam-no para segundo plano
      ...(o.version && !atLeast(o.version, MIN_CLAUDE) ? { BASH_DEFAULT_TIMEOUT_MS: '600000' } : {}) } });
    alive = true;
    totals = null;
    tasks.clear();
    compacting = false;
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
      if (tasks.size) { tasks.clear(); noteTasks(); }
      o.emit({ t: 'exit' });
    });
    if (!o.side) write({ type: 'control_request', request_id: id('init_'), request: { subtype: 'initialize' } });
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
        if (m.subtype === 'init' && Array.isArray(m.tools)) o.emit({ t: 'tools', names: m.tools.map(String) });
        if (m.subtype === 'status') { if (m.status === 'compacting') compacting ||= !turnOpen; else if (m.status === 'requesting') woke(); }
        if (m.subtype === 'compact_boundary') {
          contextUsed = Number(m.compact_metadata?.post_tokens) || 0;
          o.emit({ t: 'compacted', from: Number(m.compact_metadata?.pre_tokens) || 0, to: contextUsed });
        }
        if (m.subtype === 'task_started' && m.task_id) {
          tasks.set(String(m.task_id), { id: String(m.task_id), title: String(m.description || 'Background work').slice(0, 120), kind: m.task_type === 'local_agent' ? 'agent' : 'command', startedAt: Date.now() });
          noteTasks();
        }
        if ((m.subtype === 'task_notification' || (m.subtype === 'task_updated' && /^(completed|failed|killed|stopped|cancelled)$/.test(m.patch?.status || ''))) && tasks.delete(String(m.task_id))) noteTasks();
        break;
      case 'stream_event': {
        if (m.parent_tool_use_id) break; // o que um subagente escreve não é fala do agente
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
        const sub = !!m.parent_tool_use_id;
        if (!sub) {
          woke();
          const u = msg.usage;
          if (u) {
            contextUsed = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0) || contextUsed;
            if (u.cache_creation?.ephemeral_1h_input_tokens) cacheMs = 3_600_000;
            else if (u.cache_creation?.ephemeral_5m_input_tokens) cacheMs = 300_000;
          }
        }
        (msg.content || []).forEach((b: Record<string, any>, i: number) => {
          if (b.type === 'tool_use' && !seenTools.has(b.id)) {
            seenTools.add(b.id);
            const input = b.input || {};
            const paths = ['file_path', 'path', 'notebook_path'].map((k) => input[k]).filter((v) => typeof v === 'string');
            o.emit({ t: 'tool', toolId: b.id, name: b.name, title: toolTitle(b.name, input), input: JSON.stringify(input, null, 2), category: categorize(b.name), paths, sub: sub || undefined });
          } else if (!sub && !streamed.has(mid) && (b.type === 'text' || b.type === 'thinking')) {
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
        if (r.subtype === 'can_use_tool' && r.tool_name === 'AskUserQuestion' && Array.isArray(r.input?.questions)) {
          // permitir sem respostas faz o Claude ler "não respondeu": leva as tuas escolhas
          pendingPerm.set(m.request_id, { input: r.input, suggestions: null });
          o.emit({ t: 'question', reqId: m.request_id, questions: r.input.questions.slice(0, 6).map((q: Record<string, any>) => ({
            question: String(q.question || ''), multi: q.multiSelect === true,
            options: (q.options || []).map((x: Record<string, any>) => ({ label: String(x.label || ''), detail: x.description ? String(x.description) : undefined })).filter((x: { label: string }) => x.label),
          })) });
        } else if (r.subtype === 'can_use_tool') {
          pendingPerm.set(m.request_id, { input: r.input, suggestions: r.permission_suggestions });
          const input = r.input || {};
          o.emit({
            t: 'permission', reqId: m.request_id, tool: r.tool_name, title: toolTitle(r.tool_name, input),
            detail: typeof input.command === 'string' ? input.command : JSON.stringify(input, null, 2).slice(0, 4000), input,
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
        if (compacting) { // fim de um /compact pedido pelo Clipy: o custo entra no turno seguinte
          compacting = false;
          o.emit({ t: 'usage', used: contextUsed, size: windowOf(m) });
          break;
        }
        turnOpen = false;
        // numa subscrição (Pro/Max) total_cost_usd pode vir 0: estima-se pelos preços de cada modelo
        const all = modelsOf(m, o.model);
        const estimated = !m.total_cost_usd;
        const usd = m.total_cost_usd || all.reduce((s, x) => s + x.costUsd, 0);
        const perTurn = !m.modelUsage; // sem totais do processo, o `usage` já é só deste turno
        const { usd: costUsd, models } = perTurn ? { usd, models: all } : turnSpend({ usd, models: all }, totals);
        if (!perTurn) totals = { usd, models: new Map(all.map((x) => [x.model, x])) };
        if (contextUsed) o.emit({ t: 'usage', used: contextUsed, size: windowOf(m), costUsd, cacheMs: cacheMs || undefined });
        const countedTokens = models.reduce((s, x) => s + x.input + x.output + x.cacheWrite, 0) || undefined;
        const errors = Array.isArray(m.errors) ? m.errors.map(String).join(' ') : '';
        const err = m.is_error ? String(m.result || errors || `Claude Code stopped (${m.subtype || 'error'})`) : undefined;
        if (err && /log ?in|logged in|authenticat/i.test(err)) o.emit({ t: 'error', message: err, auth: true });
        o.emit({ t: 'turn_end', stop: m.subtype || 'end', costUsd, estimated, countedTokens, models, error: err });
        break;
      }
    }
  }

  const windowOf = (m: Record<string, any>) => Object.values((m.modelUsage || {}) as Record<string, { contextWindow?: number }>)[0]?.contextWindow || (/\[1m\]/.test(o.model) ? 1_000_000 : 200_000);

  function say(text: string, files: string[]) {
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
      content.push({ type: 'text', text: others.length ? `${text}\n\nAttached files:\n${others.map((f) => `- ${f}`).join('\n')}` : text });
      write({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: sessionId || '' });
  }

  return {
    get alive() { return alive; },
    send(text, files = []) {
      if (!alive) boot();
      turnOpen = true;
      say(text, files);
    },
    steer(text, files = []) {
      if (!alive || !turnOpen) return false;
      say(text, files);
      return true;
    },
    compact() {
      if (!alive || turnOpen || compacting || tasks.size) return false;
      compacting = true;
      say(`/compact ${COMPACT_NOTE}`, []);
      return true;
    },
    reply(reqId, answers) {
      const p = pendingPerm.get(reqId);
      if (!p) return;
      pendingPerm.delete(reqId);
      const response = answers ? { behavior: 'allow', updatedInput: { ...(p.input as object), answers } } : { behavior: 'deny', message: 'The user hasn’t answered. Go ahead with your best judgement and say what you assumed.' };
      write({ type: 'control_response', response: { subtype: 'success', request_id: reqId, response } });
    },
    stopBackground() {
      for (const task of tasks.keys()) write({ type: 'control_request', request_id: id('stop_'), request: { subtype: 'stop_task', task_id: task } });
    },
    interrupt() {
      if (alive) write({ type: 'control_request', request_id: id('int_'), request: { subtype: 'interrupt' } });
    },
    answer(reqId, decision, why) {
      const p = pendingPerm.get(reqId);
      if (!p) return;
      pendingPerm.delete(reqId);
      const response = decision === 'deny'
        ? { behavior: 'deny', message: why || 'The user denied this action.' }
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

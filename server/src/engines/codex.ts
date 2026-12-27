import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { onLines, spawnCli, truncate } from '../util.ts';
import { categorize, toolTitle, type EngineOptions, type EngineSession } from './types.ts';

import { selectedEffort } from '../../../shared/codex.ts';
import type { Effort, ModelUsage, UsageReport } from '../../../shared/types.ts';

type RpcId = number | string;
type Payload = Record<string, any>;
type CatalogModel = { model: string; displayName: string; hidden: boolean; isDefault: boolean; supportedReasoningEfforts?: { reasoningEffort: Effort }[]; defaultReasoningEffort?: Effort };

function connect(cwd?: string, env?: Record<string, string>, notify?: (method: string, params: Payload, id?: RpcId) => void, exited?: (error: Error) => void) {
  const proc: ChildProcess = spawnCli('codex', ['app-server', '--listen', 'stdio://'], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let nextId = 0;
  let alive = true;
  let stderr = '';
  const pending = new Map<number, { resolve: (p: Payload) => void; reject: (error: Error) => void }>();

  function end(error: Error) {
    if (!alive) return;
    alive = false;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    exited?.(error);
  }

  function write(message: object) {
    if (alive && proc.stdin?.writable) proc.stdin.write(JSON.stringify(message) + '\n');
  }

  proc.on('error', end);
  proc.stdin?.on('error', end);
  proc.stderr?.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  proc.on('close', (code) => end(new Error(stderr.trim().split('\n').at(-1) || 'Codex exited (code ' + code + ').')));
  onLines(proc.stdout, (line) => {
    let message: Payload;
    try { message = JSON.parse(line); } catch { return; }
    if (message.method) {
      if (notify) notify(message.method, message.params || {}, message.id);
      else if (message.id !== undefined) write({ id: message.id, error: { code: -32601, message: 'Unsupported request' } });
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result || {});
  });

  function call(method: string, params?: object): Promise<Payload> {
    return new Promise((resolve, reject) => {
      if (!alive) { reject(new Error('Codex App Server is unavailable.')); return; }
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      write({ id, method, params });
    });
  }

  return {
    get alive() { return alive; },
    call,
    write,
    async initialize() {
      await call('initialize', { clientInfo: { name: 'clipy', title: 'Clipy', version: '0.10.0' } });
      write({ method: 'initialized' });
    },
    close() {
      end(new Error('Codex App Server was closed.'));
      proc.stdin?.end();
      proc.kill();
    },
  };
}

async function listModels(rpc: ReturnType<typeof connect>): Promise<CatalogModel[]> {
  const models: CatalogModel[] = [];
  let cursor: string | null = null;
  do {
    const page: Payload = await rpc.call('model/list', { cursor, limit: 50 });
    models.push(...(page.data || []));
    cursor = page.nextCursor;
  } while (cursor);
  return models;
}

function modelInfo(m: CatalogModel) {
  return { id: m.model, name: m.displayName, efforts: m.supportedReasoningEfforts?.map(e => e.reasoningEffort),
    defaultEffort: m.defaultReasoningEffort, isDefault: m.isDefault };
}

export async function codexModels() {
  const rpc = connect();
  const timeout = setTimeout(() => rpc.close(), 8000);
  try {
    await rpc.initialize();
    return (await listModels(rpc)).filter(m => !m.hidden).map(modelInfo);
  } catch { return []; }
  finally { clearTimeout(timeout); rpc.close(); }
}

export async function codexPlan(): Promise<UsageReport['codexPlan']> {
  const rpc = connect();
  const timeout = setTimeout(() => rpc.close(), 8000);
  try {
    await rpc.initialize();
    const { rateLimits } = await rpc.call('account/rateLimits/read', {});
    if (!rateLimits) return null;
    return { plan: rateLimits.planType ?? null, windows: [rateLimits.primary, rateLimits.secondary].filter(Boolean).map(w => ({
      minutes: w.windowDurationMins ?? null, usedPercent: w.usedPercent ?? null,
      resetsAt: Number.isFinite(w.resetsAt) ? w.resetsAt * 1000 : null,
    })) };
  } catch { return null; }
  finally { clearTimeout(timeout); rpc.close(); }
}

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
type Counts = { inputTokens: number; cachedInputTokens: number; outputTokens: number };
export function codexDelta(total: Counts, last: Counts, previous?: Counts) {
  const counts = (['inputTokens', 'cachedInputTokens', 'outputTokens'] as const).map(k =>
    previous ? total?.[k] - previous[k] : last?.[k]);
  const [input, cached, output] = counts;
  if (counts.some(n => !Number.isSafeInteger(n) || n < 0) || cached > input) return null;
  return { input: input - cached, cacheRead: cached, output };
}
const SESSION_PREFIX = 'codex:';

export function startCodex(o: EngineOptions): EngineSession {
  let rpc: ReturnType<typeof connect> | undefined;
  let threadId: string | undefined;
  let turnId: string | undefined;
  let open = false;
  let cancelled = false;
  let closed = false;
  let bootTimeout: ReturnType<typeof setTimeout> | undefined;
  let resolvedModel = 'unknown';
  let effort: Effort | undefined;
  let previous: Counts | undefined;
  let turnModel = 'unknown';
  const byModel = new Map<string, ModelUsage>();
  const streamed = new Map<string, string>();
  const tools = new Map<string, Payload>();
  const approvals = new Map<string, { id: RpcId; method: string; permissions?: object }>();

  function finish(stop: string, error?: string) {
    if (!open) return;
    open = false;
    turnId = undefined;
    streamed.clear();
    tools.clear();
    approvals.clear();
    if (!closed) {
      if (error && /authenticat|unauthori[sz]ed|login|not logged in|invalid api key|\b401\b/i.test(error)) {
        o.emit({ t: 'error', message: error, auth: true });
      }
      const models = [...byModel.values()];
      const countedTokens = models.length ? models.reduce((sum, m) => sum + m.input + m.cacheRead + m.output, 0) : null;
      o.emit({ t: 'turn_end', stop, error, countedTokens, models });
    }
  }

  function tool(item: Payload) {
    const first = !tools.has(item.id);
    const name = item.type === 'mcpToolCall' ? 'mcp__' + item.server + '__' + item.tool : item.type;
    const args = item.arguments || {};
    const paths: string[] = item.changes?.map((change: Payload) => change.path) || [];
    if (first) {
      const title = item.command ? truncate(item.command, 100) : paths.length ? 'Edit ' + paths.map((p) => p.split(/[\\/]/).pop()).join(', ')
        : item.type === 'webSearch' ? 'Searched the web' : toolTitle(name, args);
      const input = item.command || item.changes?.map((change: Payload) => change.diff).join('\n') || (item.arguments ? JSON.stringify(args, null, 2) : item.query);
      tools.set(item.id, item);
      o.emit({ t: 'tool', toolId: item.id, name, title, input: input?.slice(0, 20000), category: item.type === 'fileChange' ? 'edit' : categorize(name), paths });
    }
  }

  function answer(reqId: string, decision: 'allow' | 'deny' | 'always' | 'cancel') {
    const request = approvals.get(reqId);
    if (!request) return;
    approvals.delete(reqId);
    const allowed = decision === 'allow' || decision === 'always';
    const result = request.method === 'item/permissions/requestApproval'
      ? { permissions: allowed ? request.permissions : {}, scope: 'turn' }
      : request.method === 'mcpServer/elicitation/request'
        ? { action: allowed ? 'accept' : decision === 'cancel' ? 'cancel' : 'decline', content: allowed ? {} : null, _meta: null }
        : { decision: allowed ? 'accept' : decision === 'cancel' ? 'cancel' : 'decline' };
    rpc?.write({ id: request.id, result });
  }

  function handleRequest(method: string, p: Payload, id: RpcId) {
    const mcp = method === 'mcpServer/elicitation/request' && p.mode === 'form' && p._meta?.codex_approval_kind === 'mcp_tool_call';
    if (mcp && p.serverName === 'clipy' && open && !cancelled) {
      // Clipy’s own MCP tools handle any approvals and questions inside the app.
      rpc?.write({ id, result: { action: 'accept', content: {}, _meta: null } });
      return;
    }
    const command = method === 'item/commandExecution/requestApproval';
    const file = method === 'item/fileChange/requestApproval';
    const permissions = method === 'item/permissions/requestApproval';
    if (!command && !file && !permissions && !mcp) {
      rpc?.write({ id, error: { code: -32601, message: 'Clipy does not support this Codex request. Use the Clipy MCP tools to ask the user.' } });
      return;
    }
    const reqId = 'codex-' + id;
    approvals.set(reqId, { id, method, permissions: p.permissions });
    if (cancelled || !open) { answer(reqId, 'cancel'); return; }
    const label = command ? 'Run command' : file ? 'Edit files' : mcp ? p.message : 'Grant permissions';
    const changes = file ? tools.get(p.itemId)?.changes : undefined;
    const patch = changes?.map((change: Payload) => change.path + '\n' + change.diff).join('\n');
    const extra = p.permissions || p.additionalPermissions || p.networkApprovalContext || (mcp ? p._meta.tool_params : undefined);
    const detail = [p.command, p.cwd, p.grantRoot, p.reason, patch, extra && JSON.stringify(extra, null, 2)].filter(Boolean).join('\n');
    // Keep Always approvals scoped to this request’s command or patch.
    const scope = detail || p.itemId || reqId;
    const key = createHash('sha256').update(scope).digest('hex');
    o.emit({ t: 'permission', reqId, tool: 'Codex: ' + label + ' (' + key + ')', title: label, detail: truncate(detail, 4000),
      input: command ? { command: String(p.command || '') } : file ? { path: changes?.map((c: Payload) => c.path).find((x: string) => /\.(?:claude|codex|git|clipy)[\\/]|\.mcp\.json/.test(x)) ?? changes?.[0]?.path } : mcp ? { ...(p._meta.tool_params || {}) } : undefined,
      kind: command ? 'command' : file ? 'edit' : mcp ? `mcp__${p.serverName}__${p._meta?.tool_name || p._meta?.tool || ''}` : undefined });
  }

  function notify(method: string, p: Payload, requestId?: RpcId) {
    if (requestId !== undefined) { handleRequest(method, p, requestId); return; }
    if (!open || !threadId || p.threadId !== threadId) return;
    switch (method) {
      case 'turn/started':
        turnId = p.turn.id;
        turnModel = resolvedModel;
        if (cancelled) interruptTurn();
        break;
      case 'item/agentMessage/delta':
      case 'item/reasoning/summaryTextDelta': {
        const thinking = method !== 'item/agentMessage/delta';
        const key = thinking ? p.itemId + ':' + p.summaryIndex : p.itemId;
        const text = (streamed.get(key) || '') + p.delta;
        streamed.set(key, text);
        o.emit({ t: thinking ? 'thinking' : 'text', key, text, done: false });
        break;
      }
      case 'item/started':
      case 'item/completed': {
        const item = p.item;
        const done = method === 'item/completed';
        if (item.type === 'agentMessage' && done) o.emit({ t: 'text', key: item.id, text: item.text, done: true });
        if (item.type === 'reasoning' && done) {
          item.summary?.forEach((text: string, i: number) => o.emit({ t: 'thinking', key: item.id + ':' + i, text, done: true }));
        }
        if (['commandExecution', 'fileChange', 'mcpToolCall', 'webSearch'].includes(item.type)) {
          tool(item);
          if (done) {
            const output = item.aggregatedOutput ?? item.error?.message ?? (item.result ? JSON.stringify(item.result) : undefined);
            o.emit({ t: 'tool_done', toolId: item.id, ok: !item.error && (!item.status || item.status === 'completed'), output: output?.slice(0, 20000) });
          }
        }
        break;
      }
      case 'model/rerouted':
        if (turnId === p.turnId && p.toModel) turnModel = p.toModel;
        break;
      case 'thread/tokenUsage/updated': {
        if (!turnId || p.turnId !== turnId) break;
        const { total, last, modelContextWindow } = p.tokenUsage || {};
        if (Number.isFinite(last?.totalTokens)) o.emit({ t: 'usage', model: turnModel, used: last.totalTokens, size: modelContextWindow || 0 });
        const delta = codexDelta(total, last, previous);
        if (delta && total) {
          const measured = byModel.get(turnModel) ?? { model: turnModel, input: 0, cacheRead: 0, output: 0, cacheWrite: 0, costUsd: 0, codex: true };
          measured.input += delta.input;
          measured.cacheRead += delta.cacheRead;
          measured.output += delta.output;
          byModel.set(turnModel, measured);
          previous = total;
        }
        break;
      }
      case 'turn/completed':
        finish(cancelled ? 'interrupted' : p.turn.status, p.turn.error?.message);
        break;
    }
  }

  async function boot() {
    const tokenVar = 'CLIPY_MCP_TOKEN';
    const mcpServers = Object.fromEntries(o.mcpServers.map((server) => [server.name, server.type === 'http'
      ? server.name === 'clipy_browser' && server.url === o.mcp.url + '/browser'
        ? { url: server.url, bearer_token_env_var: tokenVar }
        : { url: server.url, http_headers: server.headers || {} }
      : { command: server.command, args: server.args || [], env: server.env || {} }]));
    const config = {
      web_search: o.web ? 'live' : 'disabled',
      shell_environment_policy: { exclude: [tokenVar] },
      mcp_servers: { ...mcpServers, clipy: { url: o.mcp.url, bearer_token_env_var: tokenVar } },
    };
    const connection = connect(o.cwd, { ...o.env, [tokenVar]: o.mcp.token }, notify, (error) => {
      if (closed) return;
      o.emit({ t: 'exit' });
      finish(cancelled ? 'interrupted' : 'error', cancelled ? undefined : error.message);
    });
    rpc = connection;
    bootTimeout = setTimeout(() => connection.close(), 30000);
    try {
      await connection.initialize();
      const catalog = await listModels(connection).catch(() => []);
      const selected = catalog.find(m => !m.hidden && (o.model === 'default' ? m.isDefault : m.model === o.model));
      const model = selected?.model ?? (o.model === 'default' ? undefined : o.model);
      effort = selectedEffort(o.effort, selected && modelInfo(selected));
      const options = {
        cwd: o.cwd, model,
        modelProvider: 'openai',
        developerInstructions: o.systemPrompt,
        // em Auto o Codex também pergunta: responde o Clipy (guard.ts)
        approvalPolicy: 'untrusted',
        approvalsReviewer: 'user',
        sandbox: o.approvals === 'auto' ? 'danger-full-access' : o.approvals === 'edits' ? 'workspace-write' : 'read-only',
        config,
      };
      const resume = threadId || (o.resume?.startsWith(SESSION_PREFIX) ? o.resume.slice(SESSION_PREFIX.length) : null);
      let response;
      if (resume) {
        try { response = await connection.call('thread/resume', { ...options, threadId: resume, excludeTurns: true }); }
        catch (error) {
          if (!/not found|no rollout|no session/i.test(String(error))) throw error;
        }
      }
      response ??= await connection.call('thread/start', options);
      resolvedModel = response.model || model || 'unknown';
      previous = undefined;
      threadId = response.thread.id;
      if (threadId !== resume) o.emit({ t: 'session', sessionId: SESSION_PREFIX + threadId });
    } finally { clearTimeout(bootTimeout); }
  }

  /** Entrega uma mensagem no turno que está a correr. */
  function steer(text: string, files: string[] = []) {
    if (closed || !open || cancelled || !turnId || !threadId || !rpc?.alive) return false;
    const images = files.filter((path) => IMAGE.has(extname(path).toLowerCase()));
    const others = files.filter((path) => !images.includes(path));
    const body = others.length ? text + '\n\nAttached files:\n' + others.join('\n') : text;
    void rpc.call('turn/steer', { threadId, expectedTurnId: turnId, input: [{ type: 'text', text: body, text_elements: [] }, ...images.map((path) => ({ type: 'localImage', path }))] })
      .catch(() => { o.emit({ t: 'missed', text, files }); });
    return true;
  }

  function interruptTurn() {
    for (const reqId of approvals.keys()) answer(reqId, 'cancel');
    if (turnId) void rpc?.call('turn/interrupt', { threadId, turnId }).catch(() => undefined);
  }

  async function prompt(text: string, files: string[]) {
    try {
      if (!rpc?.alive) await boot();
      if (closed || cancelled) { finish('interrupted'); return; }
      const images = files.filter((path) => IMAGE.has(extname(path).toLowerCase()));
      const others = files.filter((path) => !images.includes(path));
      const input = [
        { type: 'text', text: others.length ? text + '\n\nAttached files:\n' + others.join('\n') : text, text_elements: [] },
        ...images.map((path) => ({ type: 'localImage', path })),
      ];
      await rpc!.call('turn/start', { threadId, input, effort });
    } catch (error) {
      finish(cancelled ? 'interrupted' : 'error', cancelled ? undefined : (error as Error).message);
      if (!threadId) rpc?.close();
    }
  }

  return {
    get alive() { return !closed && (open || rpc?.alive === true); },
    send(text, files = []) {
      if (closed || open) return;
      byModel.clear();
      open = true;
      cancelled = false;
      void prompt(text, files);
    },
    interrupt() { if (open) { cancelled = true; interruptTurn(); } },
    answer,
    steer,
    close() {
      closed = true;
      clearTimeout(bootTimeout);
      rpc?.close();
    },
  };
}

import type { EngineId, EngineInfo } from '../../../shared/types.ts';
import { runCli, which } from '../util.ts';
import { codexModels, startCodex } from './codex.ts';
import { startClaude } from './claude.ts';
import { startOpenCode } from './opencode.ts';
import type { EngineOptions, EngineSession } from './types.ts';

export function startEngine(engine: EngineId, o: EngineOptions): EngineSession {
  if (engine === 'codex') return startCodex(o);
  return engine === 'opencode' ? startOpenCode(o) : startClaude(o);
}

const CLAUDE_MODELS = [
  { id: 'default', name: 'Default', desc: 'Whatever your Claude plan picks' },
  { id: 'opus', name: 'Opus 5.5', desc: 'Most capable, for hard and long work' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', desc: 'Writing, ideas and design' },
  { id: 'sonnet', name: 'Sonnet 5.5', desc: 'Best for everyday tasks' },
  { id: 'haiku', name: 'Haiku 5.5', desc: 'Fastest, for quick answers' },
  { id: 'opus[1m]', name: 'Opus 5.5 · 1M', desc: 'Opus with a million-token memory' },
]

let cache: EngineInfo[] | null = null;

export function cachedEngines(): EngineInfo[] { return cache ?? []; }

export async function detectEngines(force = false): Promise<EngineInfo[]> {
  if (cache && !force) return cache;
  const [claude, opencode, codex] = await Promise.all([
    which('claude') ? runCli('claude', ['--version']) : null,
    which('opencode') ? runCli('opencode', ['--version']) : null,
    which('codex') ? runCli('codex', ['--version']) : null,
  ]);
  const codexInfo = codex?.code === 0 ? Promise.all([runCli('codex', ['login', 'status']), codexModels()]) : null;
  let claudeSigned: boolean | null = null;
  if (claude?.code === 0) {
    const r = await runCli('claude', ['auth', 'status'], 15000);
    try { claudeSigned = !!JSON.parse(r.out).loggedIn; } catch { claudeSigned = null; }
  }
  let ocModels: { id: string; name: string }[] = [];
  if (opencode?.code === 0) {
    const r = await runCli('opencode', ['models'], 20000);
    ocModels = r.out.split('\n').map((l) => l.trim()).filter((l) => /^[\w.-]+\/\S+$/.test(l)).map((m) => ({ id: m, name: m }));
  }
  const [codexLogin, models] = await (codexInfo || Promise.resolve([null, []] as const));
  cache = [
    {
      id: 'claude', name: 'Claude Code',
      installed: claude?.code === 0, version: claude?.code === 0 ? claude.out.trim().split(' ')[0] : null,
      models: CLAUDE_MODELS, defaultModel: 'default',
      signInHint: 'Abre um terminal, corre `claude` e escreve `/login`.', signedIn: claudeSigned,
    },
    {
      id: 'opencode', name: 'OpenCode',
      installed: opencode?.code === 0, version: opencode?.code === 0 ? opencode.out.trim().replace(/^opencode\s*v?/i, '') : null,
      models: [{ id: 'default', name: 'OpenCode default' }, ...ocModels], defaultModel: 'default',
      signInHint: 'Abre um terminal e corre `opencode auth login`. Os modelos gratuitos funcionam sem conta.', signedIn: opencode?.code === 0 ? true : null,
    },
    {
      id: 'codex', name: 'Codex', installed: codex?.code === 0,
      version: codex?.code === 0 ? codex.out.trim().replace(/^codex-cli\s+/, '') : null,
      models: [{ id: 'default', name: 'Codex default' }, ...models], defaultModel: 'default',
      signInHint: 'Run `codex login` in a terminal and sign in with ChatGPT.',
      signedIn: codexLogin ? codexLogin.code === 0 : null,
    },
  ];
  return cache;
}

export function engineName(id: EngineId): string {
  if (id === 'codex') return 'Codex';
  return id === 'opencode' ? 'OpenCode' : 'Claude Code';
}

export type { EngineEvent, EngineSession } from './types.ts';

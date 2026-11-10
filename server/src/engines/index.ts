import type { EngineId, EngineInfo } from '../../../shared/types.ts';
import { runCli, which } from '../util.ts';
import { startClaude } from './claude.ts';
import { startOpenCode } from './opencode.ts';
import type { EngineOptions, EngineSession } from './types.ts';

export function startEngine(engine: EngineId, o: EngineOptions): EngineSession {
  return engine === 'opencode' ? startOpenCode(o) : startClaude(o);
}

const CLAUDE_MODELS = [
  { id: 'default', name: 'Predefinido da conta' },
  { id: 'opus', name: 'Opus (mais capaz)' },
  { id: 'sonnet', name: 'Sonnet (equilibrado)' },
  { id: 'haiku', name: 'Haiku (rápido)' },
  { id: 'opus[1m]', name: 'Opus · contexto 1M' },
];

let cache: EngineInfo[] | null = null;

export async function detectEngines(force = false): Promise<EngineInfo[]> {
  if (cache && !force) return cache;
  const [claude, opencode] = await Promise.all([
    which('claude') ? runCli('claude', ['--version']) : null,
    which('opencode') ? runCli('opencode', ['--version']) : null,
  ]);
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
      models: [{ id: 'default', name: 'Predefinido do OpenCode' }, ...ocModels], defaultModel: 'default',
      signInHint: 'Abre um terminal e corre `opencode auth login`. Os modelos gratuitos funcionam sem conta.', signedIn: opencode?.code === 0 ? true : null,
    },
  ];
  return cache;
}

export function engineName(id: EngineId): string {
  return id === 'opencode' ? 'OpenCode' : 'Claude Code';
}

export type { EngineEvent, EngineSession } from './types.ts';

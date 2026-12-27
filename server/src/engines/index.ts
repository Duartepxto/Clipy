import type { EngineId, EngineInfo } from '../../../shared/types.ts';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { bus } from '../bus.ts';
import { runCli, spawnCli, which } from '../util.ts';
import { MIN_CLAUDE, atLeast } from './types.ts';
import { codexModels, startCodex } from './codex.ts';
import { startClaude } from './claude.ts';
import { startOpenCode } from './opencode.ts';
import type { EngineOptions, EngineSession } from './types.ts';

export function startEngine(engine: EngineId, o: EngineOptions): EngineSession {
  if (engine === 'codex') return startCodex(o);
  return engine === 'opencode' ? startOpenCode(o) : startClaude({ ...o, version: o.version ?? cache?.find((e) => e.id === 'claude')?.version });
}

const CLAUDE_MODELS = [
  { id: 'default', name: 'Default', desc: 'Whatever your Claude plan picks' },
  { id: 'opus', name: 'Opus', desc: 'Most capable, for hard and long work' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', desc: 'Writing, ideas and design' },
  { id: 'sonnet', name: 'Sonnet', desc: 'Best for everyday tasks' },
  { id: 'haiku', name: 'Haiku', desc: 'Fastest, for quick answers' },
  { id: 'opus[1m]', name: 'Opus · 1M', desc: 'Opus with a million-token memory' },
]

let cache: EngineInfo[] | null = null;

// ── A sessão do Claude vale mesmo? ──
// `claude auth status` diz "ligado" só por haver uma credencial guardada, mesmo já expirada.
const CREDENTIALS = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), '.credentials.json');
const credentialsAt = () => { try { return statSync(CREDENTIALS()).mtimeMs; } catch { return 0; } };
/** Só olha para a data e para haver ou não renovação; nunca guarda nem mostra a credencial. */
export function claudeSessionExpired(at = Date.now()): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_CODE_OAUTH_TOKEN || !existsSync(CREDENTIALS())) return false;
  try {
    const c = JSON.parse(readFileSync(CREDENTIALS(), 'utf8')).claudeAiOauth;
    return !!c && !c.refreshToken && Number(c.expiresAt) > 0 && Number(c.expiresAt) < at;
  } catch { return false; }
}
let refused: { at: number; credentials: number } | null = null;
/** O que um turno mostrou: a conta foi recusada (ou voltou a funcionar). */
export function noteSignIn(engine: EngineId, ok: boolean) {
  if (engine === 'claude') refused = ok ? null : { at: Date.now(), credentials: credentialsAt() };
  const e = cache?.find((x) => x.id === engine);
  if (!e || e.signedIn === ok || (ok && e.signedIn === null)) return;
  e.signedIn = ok;
  bus.emit({ type: 'engines', engines: cache! });
}
const stillRefused = () => !!refused && refused.credentials === credentialsAt() && Date.now() - refused.at < 10 * 60_000;

/** O comando certo para atualizar, conforme a CLI foi instalada. */
function claudeUpdate(): string {
  return /winget/i.test(which('claude') || '') ? 'winget upgrade Anthropic.ClaudeCode' : 'claude update';
}

/** Abre um terminal a sério (o login precisa de um) com um comando fixo da lista. */
export function openEngineTerminal(engine: EngineId, action: 'login' | 'update'): void {
  const command = engine === 'claude' ? (action === 'login' ? 'claude auth login' : claudeUpdate())
    : engine === 'codex' ? (action === 'login' ? 'codex login' : 'npm install -g @openai/codex@latest')
    : action === 'login' ? 'opencode auth login' : 'opencode upgrade';
  if (process.platform === 'win32') spawnCli('cmd.exe', ['/d', '/c', 'start', 'Clipy', 'cmd', '/k', command], { detached: true, stdio: 'ignore' }).unref();
  else if (process.platform === 'darwin') spawnCli('osascript', ['-e', `tell application "Terminal" to do script "${command}"`, '-e', 'tell application "Terminal" to activate'], { stdio: 'ignore' }).unref();
  else spawnCli('x-terminal-emulator', ['-e', `sh -c '${command}; exec sh'`], { detached: true, stdio: 'ignore' }).unref();
}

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
    try { claudeSigned = !!JSON.parse(r.out).loggedIn && !claudeSessionExpired() && !stillRefused(); } catch { claudeSigned = null; }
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
      signInHint: 'Sign in to Claude Code, then try again.', signedIn: claudeSigned,
      ...(claude?.code === 0 && /^\d+\.\d+\.\d+/.test(claude.out.trim()) && !atLeast(claude.out.trim().split(' ')[0], MIN_CLAUDE) ? { outdated: { min: MIN_CLAUDE, command: claudeUpdate() } } : {}),
    },
    {
      id: 'opencode', name: 'OpenCode',
      installed: opencode?.code === 0, version: opencode?.code === 0 ? opencode.out.trim().replace(/^opencode\s*v?/i, '') : null,
      models: [{ id: 'default', name: 'OpenCode default' }, ...ocModels], defaultModel: 'default',
      signInHint: 'Run `opencode auth login` in a terminal. The free models work without an account.', signedIn: opencode?.code === 0 ? true : null,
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

// Trabalho de fundo barato (resumos, captura de factos): um modelo pequeno, sem ferramentas,
// na engine do próprio agente quando dá, para não exigir o Claude a quem só usa o Codex.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EngineId } from '../../shared/types.ts';
import { logActivity } from './store.ts';
import { spawnCli, which } from './util.ts';

/** Ordem a tentar: a engine do agente primeiro, depois as outras que saibam correr um pedido curto. */
export function smallModelOrder(preferred: EngineId, has: (cmd: string) => boolean = (c) => !!which(c)): ('claude' | 'codex')[] {
  const all: ('claude' | 'codex')[] = preferred === 'codex' ? ['codex', 'claude'] : ['claude', 'codex'];
  return all.filter((e) => has(e));
}

function run(engine: 'claude' | 'codex', system: string, input: string, timeoutMs: number): Promise<string | null> {
  return new Promise((done) => {
    let out = '';
    let dir: string | null = null;
    let p;
    try {
      if (engine === 'claude') {
        p = spawnCli('claude', ['-p', '--model', 'haiku', '--strict-mcp-config', '--setting-sources', 'project', '--tools', '', '--output-format', 'text', '--system-prompt', system], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
      } else {
        dir = mkdtempSync(join(tmpdir(), 'clipy-small-'));
        // sem gravar sessão, só leitura e pouco raciocínio: é um resumo, não trabalho
        p = spawnCli('codex', ['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-c', 'model_reasoning_effort="low"', '-o', join(dir, 'out.txt'), '-'], { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
      }
    } catch { done(null); return; }
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.stdout?.on('data', (d) => { out += d; });
    const finish = (text: string | null) => { clearTimeout(timer); if (dir) rmSync(dir, { recursive: true, force: true }); done(text); };
    p.on('error', () => finish(null));
    p.on('close', (code) => {
      if (code !== 0) return finish(null);
      if (engine === 'codex') {
        try { return finish(readFileSync(join(dir!, 'out.txt'), 'utf8').trim() || null); } catch { return finish(null); }
      }
      finish(out.trim() || null);
    });
    p.stdin?.end(engine === 'codex' ? `${system}\n\n---\n\n${input}` : input);
  });
}

/**
 * Corre um pedido curto num modelo pequeno. Tenta a engine do agente e depois as outras;
 * devolve null se nenhuma responder (e regista porquê, uma vez por motivo).
 */
export async function askSmallModel(preferred: EngineId, system: string, input: string, timeoutMs = 3 * 60_000): Promise<string | null> {
  const order = smallModelOrder(preferred);
  for (const engine of order) {
    const text = await run(engine, system, input, timeoutMs);
    if (text) return text;
  }
  if (!order.length) noteOnce('Background memory needs Claude Code or Codex installed; it is paused.');
  return null;
}

const noted = new Set<string>();
function noteOnce(text: string) {
  if (noted.has(text)) return;
  noted.add(text);
  logActivity({ kind: 'memory', text });
}

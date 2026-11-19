import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Agent } from '../../shared/types.ts';
import { isSecretName } from './files.ts';
import { db, findAgent, findThread, readItems } from './store.ts';

const PRIVATE = /(?:^|[\\/])(?:\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.claude|\.clipy|\.config|AppData|Library|\.npmrc|\.netrc|\.git-credentials|id_ed25519)(?:[\\/]|$)/i;
const isPrivate = (path: string) => PRIVATE.test(path) || path.split(/[\\/]/).some(isSecretName);

export function inside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export function localPath(cwd: string, path: string): string | null {
  // Reject network paths, drive-relative paths, device paths and alternate data streams.
  if (!path.trim() || /[\x00-\x1f]/.test(path) || /^[\\/]{2}/.test(path)) return null;
  const parts = path.split(/[\\/]/);
  if (parts.includes('..')) return null;
  if (process.platform === 'win32' && (path.replace(/^[a-z]:[\\/]/i, '').includes(':') || parts.some((part) =>
    part !== '.' && (/[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))))) return null;
  const absolute = resolve(cwd, path);
  return /^[\\/]{2}/.test(absolute) ? null : absolute;
}

function realPath(path: string, allowMissing: boolean): string | null {
  try {
    return realpathSync.native(path);
  } catch (error) {
    const parent = dirname(path);
    if (!allowMissing || (error as NodeJS.ErrnoException).code !== 'ENOENT' || parent === path || lstatSync(path, { throwIfNoEntry: false })) return null;
    const realParent = realPath(parent, true);
    return realParent && join(realParent, basename(path));
  }
}

export function checkedPath(path: string, allowMissing = false): string | null {
  if (isPrivate(path)) return null;
  const real = realPath(path, allowMissing);
  return real && !isPrivate(real) && localPath(path, real) === real ? real : null;
}

function namesPath(text: string, path: string): boolean {
  const normalize = (value: string) => process.platform === 'win32' ? value.replaceAll('/', '\\').toLowerCase() : value;
  const escaped = normalize(path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[\\s\x22'\x60([{])${escaped}(?=$|[\\s\x22'\x60)\\]},;:]|\\.(?:\\s|$))`).test(normalize(text));
}

function includesPath(text: string, requested: string, real: string): boolean {
  for (let root = requested; root !== dirname(root); root = dirname(root)) {
    if (relative(homedir(), root) === '' || !namesPath(text, root)) continue;
    const canonical = checkedPath(root);
    if (canonical && inside(canonical, real)) return true;
  }
  return false;
}

function latestMessage(threadId: string, before: number) {
  return readItems(threadId).findLast((item) => item.kind === 'user' && !item.cancelled && !item.queued && item.ts <= before &&
    // Older transcripts stored this app-generated continuation without a sender.
    item.text !== 'I approved your proposal: the team is on the map now.');
}

/** Establish read scope from a user turn and the app's recorded delegation chain. */
export function assignedRead(agent: Agent, threadId: string, paths: { requested: string; real: string }[], operation: 'read' | 'commit' | 'work' = 'read'): boolean {
  const matches = (text: string, requireMention = true) => {
    const clauses = text.split(/(?<=[.!?])\s+|\n/);
    return paths.every(({ requested, real }) => {
      const relevant = clauses.filter((clause) => includesPath(clause, requested, real));
      return (!requireMention || relevant.length > 0) &&
        !relevant.some((clause) => /\b(?:não (?:ler|abrir|aceder|usar|consultar)|proibido|do not (?:read|open|access|use)|don['’]t (?:read|open|access|use)|off.limits)\b/i.test(clause));
    });
  };
  let thread = findThread(threadId);
  if (!thread || thread.agentId !== agent.id) return false;
  let child: typeof db.requests[number] | undefined;

  // Each link must name the path or an ancestor. A delegate can narrow the scope it received.
  for (let depth = 0; thread?.origin?.kind === 'agent' && depth < 4; depth++) {
    const origin = thread.origin;
    const req = db.requests.find((entry) => entry.id === origin.requestId);
    if (!req || req.toThreadId !== thread.id || req.toAgentId !== thread.agentId || req.fromAgentId !== origin.agentId ||
        req.status !== 'running' || (child && (child.parentId !== req.id || child.rootId !== req.rootId)) || !matches(req.brief)) return false;
    child = req;
    thread = findThread(req.fromThreadId);
    if (!thread || thread.agentId !== req.fromAgentId) return false;
  }

  if (thread.origin && thread.origin.kind !== 'user') return false;
  if (child && (child.parentId || child.rootId !== child.id)) return false;
  const source = latestMessage(thread.id, child?.createdAt ?? Date.now());
  if (source?.kind !== 'user' || source.from) return false;
  // The central agent is allowed to identify a local project for an actual user task.
  // Other agents can only pass on a path already named by the user.
  const centralDelegation = !!(child && findAgent(child.fromAgentId)?.central);
  if (operation === 'work' && !/\b(?:edit|change|fix|implement|update|build|test|install|editar|alterar|corrigir|implementar|atualizar|testar|testa|instalar|compilar|correr|executar)\b/i.test(source.text)) return false;
  if (operation !== 'read' && /\b(?:read.only|only read|read only|do not (?:edit|change|modify)|só (?:ler|leitura)|apenas (?:ler|leitura)|não (?:editar|alterar|modificar))\b/i.test(source.text)) return false;
  if (operation === 'commit') {
    if (!/\b(?:commit|commits|commitar)\b/i.test(source.text) ||
        /\b(?:no|never|sem|não|do not|don['’]t)\b[^.!?\n]{0,60}\bcommit\b/i.test(source.text)) return false;
  }
  return matches(source.text, !centralDelegation);
}

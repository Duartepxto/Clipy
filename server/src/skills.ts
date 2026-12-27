// Skills de um agente: pastas com um SKILL.md que a engine carrega quando o assunto aparece.
// As do agente vivem na pasta dele, para ele só levar as que lhe deste.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import type { Agent } from '../../shared/types.ts';
import { logActivity } from './store.ts';
import { HttpError, writeAtomic } from './util.ts';

export interface Skill { name: string; description: string; where: 'agent folder' | 'account'; path: string; /** a engine lê-a mesmo nesta configuração */ active: boolean }

export const skillsDir = (a: Agent) => join(a.cwd, a.engine === 'codex' ? '.agents' : a.engine === 'opencode' ? '.opencode' : '.claude', 'skills');
function dirs(a: Agent): string[] {
  const h = homedir();
  if (a.engine === 'codex') return [skillsDir(a), join(h, '.agents', 'skills')];
  if (a.engine === 'opencode') return [skillsDir(a), join(a.cwd, '.claude', 'skills'), join(h, '.config', 'opencode', 'skills'), join(h, '.claude', 'skills')];
  return [skillsDir(a), join(h, '.claude', 'skills')];
}

export function readSkill(file: string): { name: string; description: string } {
  const head = readFileSync(file, 'utf8').slice(0, 8000);
  const fm = /^﻿?---\s*\r?\n([\s\S]*?)\r?\n---/.exec(head)?.[1] || '';
  const field = (k: string) => {
    const m = new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(fm);
    if (!m) return '';
    // descrição em várias linhas (YAML > ou |)
    if (/^[>|][+-]?\s*$/.test(m[1])) return (/^(?:[ \t]+.*(?:\r?\n|$))+/.exec(fm.slice(m.index + m[0].length).replace(/^\r?\n/, ''))?.[0] || '').replace(/\s+/g, ' ').trim();
    return m[1].replace(/^["']|["']\s*$/g, '').trim();
  };
  return { name: field('name') || basename(dirname(file)), description: field('description') };
}

export function listSkills(a: Agent): Skill[] {
  const out: Skill[] = [];
  for (const d of dirs(a)) {
    if (!existsSync(d)) continue;
    const mine = d.startsWith(a.cwd + sep);
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name, 'SKILL.md');
      if ((!e.isDirectory() && !e.isSymbolicLink()) || !existsSync(f)) continue;
      out.push({ ...readSkill(f), where: mine ? 'agent folder' : 'account', path: f, active: mine || a.engine !== 'claude' || a.ownSetup !== false });
    }
  }
  return out;
}

const slug = (name: string) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function saveSkill(a: Agent, b: { name?: unknown; description?: unknown; body?: unknown }, by: string, replace = false): string {
  const name = slug(String(b.name || ''));
  const description = String(b.description || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  const body = String(b.body || '').trim();
  if (!name) throw new HttpError(400, 'Give the skill a name.');
  if (!description) throw new HttpError(400, 'Say in one sentence when to use it: that is how the agent finds it.');
  if (!body || body.length > 60_000) throw new HttpError(400, 'Write the steps (up to 60,000 characters).');
  const file = join(skillsDir(a), name, 'SKILL.md');
  if (existsSync(file) && !replace) throw new HttpError(409, `${a.name} already has a skill called ${name}.`);
  writeAtomic(file, `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${body.replace(/^---[\s\S]*?\n---\s*/, '')}\n`);
  logActivity({ kind: 'skill', agentId: a.id, text: `${by} ${replace ? 'saved' : 'added'} the skill “${name}” for ${a.name}` });
  return file;
}

const LIMIT = { files: 80, bytes: 4_000_000 };
function target(a: Agent, name: string): string {
  const s = slug(name);
  if (!s) throw new HttpError(400, 'That skill has no usable name.');
  const dir = join(skillsDir(a), s);
  if (existsSync(dir)) throw new HttpError(409, `${a.name} already has a skill called ${s}.`);
  return dir;
}

/** Copia uma skill de uma pasta deste computador. */
export function importFolder(a: Agent, path: string): string {
  const src = basename(path).toLowerCase() === 'skill.md' ? dirname(path) : path;
  if (!isAbsolute(src) || !existsSync(join(src, 'SKILL.md'))) throw new HttpError(400, 'That folder has no SKILL.md.');
  let files = 0, bytes = 0;
  const count = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) count(p); else { files++; bytes += statSync(p).size; } if (files > LIMIT.files || bytes > LIMIT.bytes) throw new HttpError(400, 'That folder is too big for a skill.'); } };
  count(src);
  const dir = target(a, readSkill(join(src, 'SKILL.md')).name);
  cpSync(src, dir, { recursive: true, filter: (p) => !lstatSync(p).isSymbolicLink() && !/[\\/](?:\.git|node_modules)(?:[\\/]|$)/.test(relative(src, p) ? sep + relative(src, p) : '') });
  logActivity({ kind: 'skill', agentId: a.id, text: `You added the skill “${basename(dir)}” for ${a.name}` });
  return basename(dir);
}

/** Traz uma skill de uma pasta pública do GitHub (link normal da página). */
export async function importGithub(a: Agent, link: string): Promise<string> {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/]+)(?:\/(.+?))?)?\/?(?:[?#].*)?$/.exec(link.trim());
  if (!m) throw new HttpError(400, 'Paste a GitHub link to the skill’s folder.');
  const [, owner, repo, ref, rawPath = ''] = m;
  const root = decodeURIComponent(rawPath).replace(/\/?SKILL\.md$/i, '');
  if (root.split('/').includes('..')) throw new HttpError(400, 'That link isn’t valid.');
  const got = new Map<string, Buffer>();
  let bytes = 0;
  const get = async (url: string) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'clipy', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) throw new HttpError(404, 'GitHub doesn’t have that folder, or it’s private.');
    if (!r.ok) throw new HttpError(502, r.status === 403 ? 'GitHub is limiting requests. Try again in an hour.' : `GitHub answered ${r.status}.`);
    return r;
  };
  const walk = async (path: string, depth: number): Promise<void> => {
    const list = await (await get(`https://api.github.com/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`)).json() as { type: string; path: string; name: string; size: number; download_url: string | null }[];
    if (!Array.isArray(list)) throw new HttpError(400, 'Paste a link to the folder, not to one file.');
    if (!path && !list.some((f) => f.name === 'SKILL.md') || depth === 0 && !list.some((f) => f.name === 'SKILL.md')) throw new HttpError(400, 'That folder has no SKILL.md. Open the skill’s own folder on GitHub and copy that link.');
    for (const f of list) {
      const rel = root ? f.path.slice(root.length + 1) : f.path;
      if (/(?:^|\/)\.\.?(?:\/|$)|[\\:]/.test(rel)) continue;
      if (f.type === 'dir' && depth < 4) await walk(f.path, depth + 1);
      else if (f.type === 'file' && f.download_url && URL.parse(f.download_url)?.hostname === 'raw.githubusercontent.com') {
        bytes += f.size;
        if (got.size >= LIMIT.files || bytes > LIMIT.bytes) throw new HttpError(400, 'That folder is too big for a skill.');
        got.set(rel, Buffer.from(await (await get(f.download_url)).arrayBuffer()));
      }
    }
  };
  await walk(root, 0);
  const head = got.get('SKILL.md')!;
  const named = /^name:\s*["']?([^"'\r\n]+)/m.exec(head.toString('utf8').slice(0, 4000))?.[1];
  const dir = target(a, named || root.split('/').pop() || repo);
  for (const [rel, data] of got) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), data); }
  logActivity({ kind: 'skill', agentId: a.id, text: `You added the skill “${basename(dir)}” from github.com/${owner}/${repo} for ${a.name}` });
  return basename(dir);
}

/** Tira uma skill da pasta do agente (as da tua conta ficam como estão). */
export function removeSkill(a: Agent, path: string) {
  const s = listSkills(a).find((x) => x.path === path && x.where === 'agent folder');
  if (!s) throw new HttpError(404, 'Only skills in the agent’s own folder can be removed here.');
  rmSync(dirname(s.path), { recursive: true, force: true });
  logActivity({ kind: 'skill', agentId: a.id, text: `You removed the skill “${s.name}” from ${a.name}` });
}

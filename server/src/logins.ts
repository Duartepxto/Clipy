// Sessões guardadas: o agente pede para entrar num site e é o Clipy que escreve a palavra-passe
// no browser dele. O agente nunca a recebe: só sabe o nome, o site e se entrou.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SavedLogin } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { HOME, logActivity } from './store.ts';
import { HttpError, id, now, writeAtomic } from './util.ts';

export interface Vault { encrypt(text: string): string; decrypt(text: string): string }
type Stored = SavedLogin & { secret: string };
// ao lado das chaves: fica neste computador, fora da pasta sincronizada
const FILE = join(process.env.CLIPY_KEYS_FILE ? dirname(process.env.CLIPY_KEYS_FILE) : HOME, 'logins.json');

let vault: Vault | null = null;
/** Quem sabe cifrar com a conta do sistema é o Electron; sem ele não se guardam palavras-passe. */
export function setVault(v: Vault | null) { vault = v; }
export const canSaveLogins = () => !!vault;

function read(): Stored[] {
  if (!existsSync(FILE)) return [];
  try { const all = JSON.parse(readFileSync(FILE, 'utf8')); return Array.isArray(all) ? all : []; } catch { return []; }
}
function write(all: Stored[]) { writeAtomic(FILE, JSON.stringify(all, null, 2)); bus.emit({ type: 'logins', logins: listLogins() }); }
const shown = ({ secret: _secret, ...login }: Stored): SavedLogin => login;
export const listLogins = (): SavedLogin[] => read().map(shown);
export const loginsFor = (agentId: string) => listLogins().filter((l) => l.agents.includes(agentId));

function cleanUrl(value: unknown): string {
  const text = String(value || '').trim();
  const url = URL.parse(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  const local = url && /^(?:localhost|127\.0\.0\.1)$/.test(url.hostname);
  if (!url || !url.hostname || url.username || url.password || (url.protocol !== 'https:' && !local)) throw new HttpError(400, 'Give the address of the sign-in page (https).');
  url.hash = '';
  return url.href;
}

export function saveLogin(b: { id?: unknown; name?: unknown; url?: unknown; username?: unknown; password?: unknown; agents?: unknown }): SavedLogin {
  const all = read();
  const old = b.id ? all.find((l) => l.id === b.id) : undefined;
  if (b.id && !old) throw new HttpError(404, 'That sign-in was removed.');
  const password = typeof b.password === 'string' ? b.password : '';
  if (!old && !password) throw new HttpError(400, 'Write the password.');
  if (password && !vault) throw new HttpError(400, 'Passwords can only be saved in the installed Clipy app, where the system keeps them encrypted.');
  const url = b.url === undefined && old ? old.url : cleanUrl(b.url);
  // outro site com a mesma palavra-passe guardada seria uma forma de a mandar para fora
  if (old && !password && new URL(url).host !== new URL(old.url).host) throw new HttpError(400, 'Write the password again to use it on another site.');
  const login: Stored = {
    id: old?.id || id('lg_'), url,
    name: String(b.name ?? old?.name ?? '').trim().slice(0, 60) || new URL(url).hostname.replace(/^www\./, ''),
    username: String(b.username ?? old?.username ?? '').trim().slice(0, 200),
    agents: Array.isArray(b.agents) ? [...new Set(b.agents.map(String))].slice(0, 100) : old?.agents || [],
    createdAt: old?.createdAt || now(), usedAt: old?.usedAt,
    secret: password ? vault!.encrypt(password) : old!.secret,
  };
  write(old ? all.map((l) => (l === old ? login : l)) : [...all, login]);
  logActivity({ kind: 'login', text: `${old ? 'Changed' : 'Saved'} the sign-in “${login.name}”` });
  return shown(login);
}

export function removeLogin(lid: string) {
  const all = read();
  const old = all.find((l) => l.id === lid);
  if (!old) return;
  write(all.filter((l) => l !== old));
  logActivity({ kind: 'login', text: `Removed the sign-in “${old.name}”` });
}

/** Abre uma sessão guardada para o Clipy a escrever no browser. Nunca vai para o agente nem para a app. */
export function unlock(agentId: string, name: string): { login: SavedLogin; password: string } {
  const mine = read().filter((l) => l.agents.includes(agentId));
  const key = name.trim().toLowerCase();
  const found = mine.find((l) => l.id === name || l.name.toLowerCase() === key) || mine.find((l) => new URL(l.url).hostname.replace(/^www\./, '') === key.replace(/^www\./, ''));
  if (!found) throw new Error(mine.length ? `You can use these sign-ins: ${mine.map((l) => l.name).join(', ')}.` : 'The user hasn’t given you any saved sign-in. They can add one in Apps → Sign-ins, or take control of your browser and sign in there.');
  if (!vault) throw new Error('Saved sign-ins only work in the installed Clipy app.');
  let password: string;
  try { password = vault.decrypt(found.secret); } catch { throw new Error(`The password for ${found.name} can’t be read on this computer. Ask the user to write it again in Apps → Sign-ins.`); }
  return { login: shown(found), password };
}
export function markUsed(lid: string) { const all = read(); const l = all.find((x) => x.id === lid); if (l) { l.usedAt = now(); write(all); } }

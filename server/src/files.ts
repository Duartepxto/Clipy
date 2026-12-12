import { createReadStream, existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.apk': 'application/vnd.android.package-archive', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rb', '.go', '.rs', '.java', '.kt', '.swift', '.c', '.h', '.cpp', '.cs', '.php', '.sh', '.ps1', '.yml', '.yaml', '.toml', '.ini', '.env', '.sql', '.xml', '.vue', '.svelte', '.lua', '.r', '.gradle']);

export function mimeOf(p: string): string {
  const e = extname(p).toLowerCase();
  return MIME[e] || (TEXT_EXT.has(e) ? 'text/plain; charset=utf-8' : 'application/octet-stream');
}

/** Resolve `rel` dentro de `root`, recusando saídas da pasta e links simbólicos. */
export function safeJoin(root: string, rel: string): string | null {
  const full = resolve(root, rel || '.');
  const r = relative(resolve(root), full);
  if (r === '..' || r.startsWith(`..${sep}`) || r.startsWith('../') || isAbsolute(r)) return null;
  // Refuse junctions and symlinks in parent directories too.
  let current = resolve(root);
  for (const part of ['', ...r.split(sep).filter(Boolean)]) {
    current = join(current, part);
    try {
      if (lstatSync(current).isSymbolicLink()) return null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return null;
      break;
    }
  }
  return full;
}

const HIDDEN = /^(node_modules|\.git|\.next|dist|build|\.venv|__pycache__|\.DS_Store)$/;
const SECRET = /^(\.env(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|kdbx|keystore|jks)|credentials.*|secrets?\..*|\.npmrc|\.netrc|\.pypirc|\.git-credentials|keys\.json)$/i;
/** Pastas que guardam credenciais ou dados de apps: nunca se servem, mesmo dentro da pasta de um agente. */
export const PRIVATE_SEGMENT = /(?:^|[\\/])\.(?:git|ssh|aws|azure|gnupg|kube|docker|clipy|codex|claude|config)(?:$|[\\/])/i;

export const isSecretName = (path: string) => SECRET.test(path.split(/[\\/]/).pop() || '');

/** A política única para mostrar ou servir um ficheiro: nem nome de segredo, nem dentro de uma pasta privada. */
export const isShareablePath = (path: string) =>
  !isSecretName(path) && !PRIVATE_SEGMENT.test(path.replace(/[\\/]\.clipy[\\/]browser-downloads[\\/]/i, '/downloads/'));

export function listDir(root: string, rel: string) {
  const dir = safeJoin(root, rel);
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) return null;
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => !HIDDEN.test(d.name) && !d.isSymbolicLink())
    .map((d) => {
      const p = join(dir, d.name);
      let size = 0, mtime = 0;
      try { const s = statSync(p); size = s.size; mtime = s.mtimeMs; } catch { /* sem acesso */ }
      return { name: d.name, path: relative(root, p).split(sep).join('/'), dir: d.isDirectory(), size, mtime, secret: SECRET.test(d.name) };
    })
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
}

export function readText(root: string, rel: string, limit = 400_000): { text: string; truncated: boolean; mime: string } | null {
  const f = safeJoin(root, rel);
  if (!f || !existsSync(f) || !statSync(f).isFile()) return null;
  if (SECRET.test(f.split(/[\\/]/).pop() || '')) return { text: '(credentials file hidden)', truncated: false, mime: 'text/plain' };
  const buf = readFileSync(f);
  const slice = buf.subarray(0, limit);
  if (slice.includes(0)) return { text: '', truncated: false, mime: mimeOf(f) };
  return { text: slice.toString('utf8'), truncated: buf.length > limit, mime: mimeOf(f) };
}

export function sendFile(res: ServerResponse, file: string) {
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, {
    'Content-Type': mimeOf(file),
    'Content-Length': statSync(file).size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(file).pipe(res);
}

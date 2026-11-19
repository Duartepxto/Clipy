import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, extname, join } from 'node:path';

export const now = () => Date.now();

export function id(prefix = ''): string {
  return prefix + randomBytes(9).toString('base64url');
}

export function uuid(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Escrita atómica: escreve num temporário e renomeia. */
export function writeAtomic(file: string, data: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

const isWin = process.platform === 'win32';

/** Procura um executável no PATH (respeita PATHEXT no Windows). */
export function which(cmd: string): string | null {
  const exts = isWin ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').map((e) => e.toLowerCase()) : [''];
  const extra = isWin
    ? [join(process.env.APPDATA || '', 'npm'), join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links')]
    : ['/opt/homebrew/bin', '/usr/local/bin', join(process.env.HOME || '', '.local', 'bin'), join(process.env.HOME || '', '.npm-global', 'bin'), join(process.env.HOME || '', '.opencode', 'bin')];
  const dirs = [...(process.env.PATH || '').split(delimiter), ...extra].filter(Boolean);
  for (const d of dirs) {
    const dir = isWin ? d.replace(/^"(.+)"$/, '$1') : d;
    for (const e of exts) {
      const p = join(dir, cmd + e);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

const quoteWin = (a: string) => (/[\s"&|<>^()%!]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);

/**
 * Lança uma CLI sem shell. No Windows, os shims .cmd/.bat do npm só correm
 * através do cmd.exe — os argumentos aqui são sempre nossos (nunca texto do
 * utilizador; esse vai pelo stdin), mas são citados na mesma.
 */
export function spawnCli(cmd: string, args: string[], opts: SpawnOptions = {}): ChildProcess {
  const bin = which(cmd) || cmd;
  const env = { ...process.env, ...(opts.env || {}) };
  if (isWin && ['.cmd', '.bat'].includes(extname(bin).toLowerCase())) {
    const line = [bin, ...args].map(quoteWin).join(' ');
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
      ...opts, env, windowsVerbatimArguments: true, windowsHide: true,
    });
  }
  return spawn(bin, args, { ...opts, env, windowsHide: true });
}

/** Corre uma CLI e devolve o stdout (para --version, listas de modelos, etc.). */
export function runCli(cmd: string, args: string[], timeoutMs = 8000): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    let out = '', err = '';
    let p: ChildProcess;
    try {
      p = spawnCli(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, out: '', err: String(e) });
      return;
    }
    const t = setTimeout(() => { p.kill(); resolve({ code: null, out, err: err + '\n[timeout]' }); }, timeoutMs);
    p.stdout?.on('data', (d) => { out += d; });
    p.stderr?.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out, err: String(e) }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

/** Lê linhas JSON (NDJSON) de um stream. */
export function onLines(stream: NodeJS.ReadableStream | null | undefined, cb: (line: string) => void): void {
  if (!stream) return;
  let buf = '';
  stream.setEncoding?.('utf8');
  stream.on('data', (d: string) => {
    buf += d;
    let n: number;
    while ((n = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, n).replace(/\r$/, '');
      buf = buf.slice(n + 1);
      if (line.trim()) cb(line);
    }
  });
  stream.on('end', () => { if (buf.trim()) cb(buf); buf = ''; });
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function firstSentence(s: string, n = 90): string {
  const clean = s.replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim();
  const m = clean.match(/^(.+?[.!?])(\s|$)/);
  return truncate(m ? m[1] : clean, n);
}

/** Erro com código HTTP: as rotas da API devolvem-no tal como está. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

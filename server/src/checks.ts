// Verificar antes de gastar: uma rotina "só se houver novidades" pode primeiro ver, sem modelo
// nenhum, se há alguma coisa. O computador faz a verificação; o agente só corre se houver algo,
// ou se a verificação falhar (nunca se perde uma novidade em silêncio).
import { connect, type TLSSocket } from 'node:tls';
import type { Agent, McpServer, Routine, RoutineCheck } from '../../shared/types.ts';
import { db } from './store.ts';

/** `seen` é o que fica guardado para comparar na próxima vez. */
export interface CheckResult { news: boolean; seen?: string }

const TIMEOUT = 15_000;

/** O endereço de um site a vigiar: só http(s), sem credenciais. */
export function siteUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  const u = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+:\d+/.test(s) ? s : `https://${s}`);
  return u && /^https?:$/.test(u.protocol) && u.hostname && !u.username && !u.password ? u.href : null;
}

export function cleanCheck(c: any): RoutineCheck | undefined {
  if (c?.kind === 'mail') return { kind: 'mail' };
  const url = c?.kind === 'site' ? siteUrl(c.url) : null;
  return url ? { kind: 'site', url } : undefined;
}

// ── Email ──
export interface MailBox { host: string; port: number; user: string; pass: string }

/** As caixas de correio que o agente já tem ligadas (a app Email do catálogo). */
export function mailBoxes(agent: Agent, shared: McpServer[] = db.settings.sharedMcpServers): MailBox[] {
  const out: MailBox[] = [];
  for (const s of [...(agent.mcpServers || []), ...shared]) {
    const env = s.type === 'stdio' ? s.env : undefined;
    if (env?.IMAP_HOST && env.EMAIL_USER && env.EMAIL_PASS && env.IMAP_SECURE !== 'false') out.push({ host: env.IMAP_HOST, port: Number(env.IMAP_PORT) || 993, user: env.EMAIL_USER, pass: env.EMAIL_PASS });
  }
  return out;
}

/** Pergunta ao servidor (IMAP) o número da próxima mensagem. Não abre a caixa nem marca nada como lido. */
export function mailMark(box: MailBox, open: (b: MailBox) => TLSSocket = (b) => connect({ host: b.host, port: b.port, servername: b.host })): Promise<string> {
  return new Promise((resolve, reject) => {
    const quote = (s: string) => {
      if (/[^\x20-\x7e]/.test(s)) throw new Error('this account needs the full check');
      return `"${s.replace(/[\\"]/g, '\\$&')}"`;
    };
    let login: string;
    try { login = `a1 LOGIN ${quote(box.user)} ${quote(box.pass)}\r\n`; } catch (e) { return reject(e as Error); }
    const sock = open(box);
    const end = (err: Error | null, mark = '') => { clearTimeout(timer); sock.destroy(); if (err) reject(err); else resolve(mark); };
    const timer = setTimeout(() => end(new Error('the mail server took too long')), TIMEOUT);
    let buf = '', step = 0, mark = '';
    sock.setEncoding('utf8');
    sock.on('error', (e: Error) => end(e));
    sock.on('close', () => end(new Error('the mail server closed the connection')));
    sock.on('data', (d: string) => {
      buf += d;
      if (buf.length > 200_000) return end(new Error('unexpected answer from the mail server'));
      for (let i = buf.indexOf('\r\n'); i >= 0; i = buf.indexOf('\r\n')) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (step === 0) {
          if (!/^\* OK/i.test(line)) return end(new Error('the mail server refused the connection'));
          step = 1; sock.write(login);
        } else if (step === 1 && line.startsWith('a1 ')) {
          if (!/^a1 OK/i.test(line)) return end(new Error('the mail server refused the sign-in'));
          step = 2; sock.write('a2 STATUS INBOX (UIDNEXT UIDVALIDITY)\r\n');
        } else if (step === 2 && /^\* STATUS /i.test(line)) {
          const next = /UIDNEXT (\d+)/i.exec(line)?.[1], valid = /UIDVALIDITY (\d+)/i.exec(line)?.[1];
          if (next && valid) mark = `${valid}:${next}`;
        } else if (step === 2 && line.startsWith('a2 ')) {
          sock.write('a3 LOGOUT\r\n');
          return mark ? end(null, mark) : end(new Error('the mail server did not say what is new'));
        }
      }
    });
  });
}

// ── Site ──
const BROKEN = /internal server error|application error|bad gateway|service unavailable|gateway time-?out|error establishing a database connection|fatal error|page not found/i;

/** Uma página como a vê quem chega: se está de pé e qual é o título. */
export function readPage(ok: boolean, status: number, type: string, body: string): { up: boolean; mark: string } {
  if (!/html/i.test(type)) return { up: ok, mark: `${status}` };
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1].replace(/\s+/g, ' ').trim() || '';
  const text = body.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return { up: ok && body.trim().length > 0 && !BROKEN.test(`${title} ${text.slice(0, 600)}`), mark: `${status} ${title.slice(0, 200)}` };
}

async function checkSite(url: string, seen?: string): Promise<CheckResult> {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'text/html,*/*' } });
  let body = '';
  const dec = new TextDecoder();
  if (r.body) for await (const part of r.body) { body += dec.decode(part as Uint8Array, { stream: true }); if (body.length > 300_000) break; }
  const p = readPage(r.ok, r.status, r.headers.get('content-type') || '', body);
  return { news: !p.up || p.mark !== seen, seen: p.up ? p.mark : undefined };
}

/** Há alguma coisa para o agente ver? À primeira vez, sempre. Uma falha conta como novidade. */
export async function runCheck(r: Routine, agent: Agent): Promise<CheckResult> {
  try {
    if (r.check?.kind === 'site') return await checkSite(r.check.url, r.seen);
    const boxes = r.check?.kind === 'mail' ? mailBoxes(agent) : [];
    if (!boxes.length) return { news: true };
    const mark = (await Promise.all(boxes.map((b) => mailMark(b)))).join(' ');
    return { news: mark !== r.seen, seen: mark };
  } catch { return { news: true }; }
}

/** Rotinas criadas a partir das ideias antes de haver verificações: a mesma pergunta, já com a verificação. */
export function inferCheck(prompt: string): RoutineCheck | undefined {
  if (prompt.startsWith('Check my email for anything urgent or that needs a reply from me today.')) return { kind: 'mail' };
  const site = /^Check that (\S+) loads and works \(status, obvious errors, main page content\)\./.exec(prompt)?.[1];
  return site ? cleanCheck({ kind: 'site', url: site }) : undefined;
}

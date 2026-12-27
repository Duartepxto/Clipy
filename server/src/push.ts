// Avisos no telemóvel com a app fechada (Web Push, RFC 8030/8291/8292), sem bibliotecas:
// o computador assina (VAPID, ES256) e cifra (aes128gcm) cada aviso e entrega-o ao serviço
// de push do browser do telemóvel. Só sai o mínimo: quem, e uma frase curta.
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type ECDH, type JsonWebKey } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Item, Live, ServerEvent } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { alertNative, look, startLive, type Alert } from './phone-live.ts';
import { decideApproval } from './runtime.ts';
import { HOME, db, findAgent, findThread, logActivity, readItems, save } from './store.ts';
import { writeAtomic } from './util.ts';

export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }

const b64u = (b: Buffer) => b.toString('base64url');
const KEY_FILE = join(HOME, 'push-key.json');
let vapid: { jwk: JsonWebKey; pub: Buffer } | null = null;

/** A chave VAPID do computador (criada uma vez; a privada nunca sai daqui). */
function vapidKey() {
  if (vapid) return vapid;
  let jwk: JsonWebKey;
  if (existsSync(KEY_FILE)) jwk = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
  else {
    jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    writeAtomic(KEY_FILE, JSON.stringify(jwk));
  }
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
  vapid = { jwk, pub };
  return vapid;
}
export const vapidPublicKey = () => b64u(vapidKey().pub);

function vapidAuth(endpoint: string): string {
  const { jwk, pub } = vapidKey();
  const enc = (o: object) => b64u(Buffer.from(JSON.stringify(o)));
  const data = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:clipy@localhost' })}`;
  const sig = sign('sha256', Buffer.from(data), { key: createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64u(sig)}, k=${b64u(pub)}`;
}

/** Cifra a mensagem para este telemóvel (RFC 8291, um só registo). */
export function encrypt(sub: PushSub, payload: Buffer, salt = randomBytes(16), ecdh?: ECDH) {
  if (!ecdh) { ecdh = createECDH('prime256v1'); ecdh.generateKeys(); }
  const asPub = ecdh.getPublicKey();
  const uaPub = Buffer.from(sub.keys.p256dh, 'base64url');
  const auth = Buffer.from(sub.keys.auth, 'base64url');
  const secret = ecdh.computeSecret(uaPub);
  const ikm = Buffer.from(hkdfSync('sha256', secret, auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(4096, 16);
  head.writeUInt8(asPub.length, 20);
  return Buffer.concat([head, asPub, body]);
}

/** Entrega um aviso a todos os telemóveis com avisos ligados. Subscrições mortas saem. */
export async function pushAll(msg: Alert, extra?: (deviceId: string) => object) {
  const native = alertNative(msg, extra);
  const subs = db.devices.filter((d) => d.push && d.kind !== 'desktop');
  let sent = native;
  if (!subs.length) return sent;
  await Promise.all(subs.map(async (d) => {
    const sub = d.push!;
    try {
      const r = await fetch(sub.endpoint, {
        method: 'POST',
        headers: { Authorization: vapidAuth(sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: msg.urgent ? 'high' : 'normal', ...(msg.tag ? { Topic: msg.tag.replace(/[^\w-]/g, '').slice(0, 32) } : {}) },
        body: encrypt(sub, Buffer.from(JSON.stringify({ ...msg, ...extra?.(d.id) }))),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.status === 404 || r.status === 410) { delete d.push; save(); }
      else if (r.ok) sent++;
      else logActivity({ kind: 'push', text: `push: ${r.status} from the push service` });
    } catch (e) { logActivity({ kind: 'push', text: `push failed: ${(e as Error).message}` }); }
  }));
  return sent;
}

// ── Responder no próprio aviso ───────────────────────────────────────────
// Cada aviso de um pedido leva uma chave só dele: serve uma vez, para aquele pedido e aquele
// telemóvel. Vai cifrada dentro do aviso, por isso o serviço de push nunca a vê.
const REPLY_TTL = 12 * 3600_000;
const replies = new Map<string, { threadId: string; itemId: string; deviceId: string; allow: boolean; exp: number }>();
function replyKey(threadId: string, itemId: string, deviceId: string, allow: boolean) {
  for (const [k, r] of replies) if (r.exp < Date.now()) replies.delete(k);
  const key = randomBytes(24).toString('base64url');
  replies.set(key, { threadId, itemId, deviceId, allow, exp: Date.now() + REPLY_TTL });
  return key;
}

/** Allow/Deny tocado no aviso. `done` é falso se o pedido já tinha resposta ou expirou. */
export function answerFromAlert(key: unknown, decision: unknown): { done: boolean } | null {
  const r = typeof key === 'string' ? replies.get(key) : undefined;
  if (!r || (decision !== 'allow' && decision !== 'deny') || (decision === 'allow' && !r.allow)) return null;
  replies.delete(key as string);
  // o telemóvel foi removido, ou desligou os avisos: a chave deixa de valer
  if (r.exp < Date.now() || !db.devices.some((d) => d.id === r.deviceId && (d.push || d.native))) return null;
  return { done: decideApproval(r.threadId, r.itemId, decision, ' from an alert') };
}

/** O texto do aviso. Só se pode dizer "Allow" quando o pedido cabe inteiro: não se aprova o que não se vê. */
export function askText(item: { title: string; detail: string }): { body: string; whole: boolean } {
  const title = item.title.trim(), detail = item.detail.trim();
  // "Run `npm test`" com o comando por baixo é o mesmo duas vezes: fica só o comando inteiro
  const twice = detail.startsWith(/^Run `(.*?)[`…]*$/s.exec(title)?.[1] || '\0');
  const text = twice ? `Run: ${detail}` : detail && detail !== title ? `${title}\n${detail}` : title;
  const whole = text.length <= 220 && text.split('\n').length <= 5;
  return { whole, body: whole ? text : `${title.slice(0, 160)}\nOpen Clipy to read all of it.` };
}

const asked = new Set<string>();
function onAsk(threadId: string, item: Item) {
  if ((item.kind !== 'approval' && item.kind !== 'question') || item.status !== 'pending' || asked.has(item.id)) return;
  asked.add(item.id);
  const a = findAgent(findThread(threadId)?.agentId || '');
  if (!a) return;
  const tag = `ask-${item.id}`;
  if (item.kind === 'question') return void pushAll({ title: `${a.name} has a question`, body: item.title.slice(0, 220), tag, urgent: true, ...look(a.id) });
  const { body, whole } = askText(item);
  void pushAll({ title: `${a.name} needs you`, body, tag, urgent: true, ...look(a.id) }, (deviceId) => ({ reply: replyKey(threadId, item.id, deviceId, whole), allow: whole }));
}

// ── Quando avisar ────────────────────────────────────────────────────────
// Sai sempre; o telemóvel não mostra o aviso se a app estiver aberta à frente (sw.js).
const before = new Map<string, Live['state']>();
function onLive(agentId: string, l: Live) {
  const prev = before.get(agentId);
  before.set(agentId, l.state);
  if (prev === l.state) return;
  const a = findAgent(agentId);
  if (!a) return;
  if (l.state === 'stalled') void pushAll({ title: a.name, body: 'Stopped with an error.', tag: `err-${a.id}`, ...look(a.id) });
}

/** Fim de um turno: avisa se foste tu a pedir (ou uma rotina com novidades). */
/** O fim de uma resposta em texto corrido, para caber num aviso. */
export function plain(md: string): string {
  const parts = md.replace(/```[\s\S]*?(```|$)/g, ' ').split(/\n\s*\n/).map((p) => p.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[#>\s*-]+/gm, '').replace(/[*_`|]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = parts[0] || '';
  return text.length > 180 ? `${text.slice(0, 177).replace(/\s+\S*$/, '')}…` : text;
}

function onTurn(threadId: string) {
  setTimeout(() => {
    const t = findThread(threadId);
    const a = t && findAgent(t.agentId);
    if (!t || !a || t.archived) return;
    if (t.origin?.kind === 'agent') return; // trabalho entre agentes: quem pediu é que responde
    const r = t.origin?.kind === 'routine' ? db.routines.find((x) => x.id === (t.origin as { routineId: string }).routineId) : null;
    // o aviso conta o que ficou feito: a última frase do agente, e só sem ela o título da conversa
    const said = readItems(threadId).findLast((x) => x.kind === 'text');
    const last = said?.kind === 'text' ? plain(said.text) : '';
    void pushAll({ title: `${a.name} finished`, body: r ? `${r.title}: ready to read` : last || t.title, tag: `done-${t.id}`, ...look(a.id) });
  }, 2500);
}

export function startPush() {
  startLive();
  bus.on((e: ServerEvent) => {
    if (e.type === 'live') onLive(e.agentId, e.live);
    else if (e.type === 'item' && e.item.kind === 'turn') { if (!e.item.side) onTurn(e.threadId); }
    else if (e.type === 'item') onAsk(e.threadId, e.item);
  });
}

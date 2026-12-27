// O fio que a app Android mantém aberto com a app fechada: quem está a trabalhar agora (para a
// notificação animada do ecrã bloqueado) e os avisos. Liga-se diretamente a este computador, por isso
// não passa por nenhum serviço de push e funciona na rede de casa e no Tailscale.
import type { ServerResponse } from 'node:http';
import { bus } from './bus.ts';
import { allLive } from './runtime.ts';
import { db, findAgent, save } from './store.ts';

export interface Working { name: string; color: string; shape: string; label: string; since: number; asking: boolean }
export interface Alert { title: string; body: string; tag?: string; urgent?: boolean; url?: string; color?: string; shape?: string }

const open = new Map<string, Set<ServerResponse>>();
const since = new Map<string, number>();
// avisos dos últimos minutos, para um telemóvel que esteve sem rede por um bocado
const missed = new Map<string, { seq: number; at: number; line: string }[]>();
let seq = Date.now();
const KEEP_MS = 6 * 3600_000, KEEP = 20;

const write = (res: ServerResponse, m: object) => { if (!res.destroyed && res.writableLength < 200_000) res.write(`data: ${JSON.stringify(m)}\n\n`); };

export function working(): Working[] {
  const live = allLive();
  const now = Date.now();
  const out: Working[] = [];
  for (const a of db.agents) {
    const l = live[a.id];
    if (!l?.runningThreads.length && !l?.background?.length) { since.delete(a.id); continue; }
    if (!since.has(a.id)) since.set(a.id, now);
    out.push({ name: a.name, color: a.color, shape: a.shape, label: (l.label || (l.runningThreads.length ? '' : 'working in the background')).slice(0, 80), since: since.get(a.id)!, asking: l.pending > 0 });
  }
  return out.sort((a, b) => a.since - b.since);
}

let last = '', timer: NodeJS.Timeout | undefined;
const state = () => ({ t: 'state', working: working() });
function changed() {
  if (timer) return;
  // junta as mudanças: o Android corta notificações atualizadas depressa demais
  timer = setTimeout(() => {
    timer = undefined;
    if (!open.size) { working(); last = ''; return; }
    const s = state(), text = JSON.stringify(s);
    if (text === last) return;
    last = text;
    for (const set of open.values()) for (const res of set) write(res, s);
  }, 900);
  timer.unref();
}

/** Entrega um aviso às apps Android ligadas (ou guarda-o um bocado para quando voltarem). */
export function alertNative(msg: Alert, extra?: (deviceId: string) => object): number {
  let sent = 0;
  for (const d of db.devices) {
    if (!d.native) continue;
    const m = { t: 'alert', seq: ++seq, ...msg, ...extra?.(d.id) };
    const list = (missed.get(d.id) || []).filter((x) => Date.now() - x.at < KEEP_MS).slice(-KEEP + 1);
    list.push({ seq: m.seq, at: Date.now(), line: `data: ${JSON.stringify(m)}\n\n` });
    missed.set(d.id, list);
    for (const res of open.get(d.id) || []) { write(res, m); sent++; }
  }
  return sent;
}
/** O pedido já teve resposta noutro lado: o aviso sai do telemóvel. */
export function clearNative(tag: string) {
  for (const [id, list] of missed) missed.set(id, list.filter((x) => !x.line.includes(`"tag":"${tag}"`)));
  for (const set of open.values()) for (const res of set) write(res, { t: 'clear', tag });
}

export function attachLive(deviceId: string, res: ServerResponse, from: number) {
  const d = db.devices.find((x) => x.id === deviceId);
  if (!d) { res.writeHead(401).end(); return; }
  if (!d.native) { d.native = true; save(); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const set = open.get(deviceId) || new Set();
  open.set(deviceId, set);
  for (const old of set) old.end(); // um telemóvel, um fio
  set.add(res);
  write(res, { ...state(), seq });
  // `from` é o último aviso que este telemóvel viu; sem ele, começa daqui
  if (from > 0) for (const x of missed.get(deviceId) || []) if (x.seq > from) res.write(x.line);
  const beat = setInterval(() => { if (!res.destroyed) res.write(': \n\n'); }, 25_000);
  res.once('close', () => { clearInterval(beat); set.delete(res); if (!set.size) open.delete(deviceId); });
}

export function dropNative(deviceId: string) {
  const d = db.devices.find((x) => x.id === deviceId);
  if (d?.native) { delete d.native; save(); }
  missed.delete(deviceId);
  for (const res of open.get(deviceId) || []) res.end();
}
export function closeLive() { for (const set of open.values()) for (const res of set) res.end(); open.clear(); clearTimeout(timer); timer = undefined; }

export const look = (agentId: string) => { const a = findAgent(agentId); return a ? { color: a.color, shape: a.shape as string, url: `./#a=${a.id}` } : {}; };

let started = false;
export function startLive() {
  if (started) return;
  started = true;
  bus.on((e) => {
    if (e.type === 'live' || e.type === 'agent' || e.type === 'agent:removed') changed();
    else if (e.type === 'item' && (e.item.kind === 'approval' || e.item.kind === 'question') && e.item.status !== 'pending') clearNative(`ask-${e.item.id}`);
    else if (e.type === 'phone') for (const id of open.keys()) if (!db.devices.some((d) => d.id === id)) dropNative(id);
  });
}

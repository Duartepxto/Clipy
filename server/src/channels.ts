// Canais: conversas de grupo entre ti e vários agentes.
// Cada agente responde na sua própria sessão (que lê as mensagens recentes
// do canal) e a resposta volta para o canal. Menções (@Nome) passam a vez.
import type { Channel, Item } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { addItem, createThread, send, waitTurn } from './runtime.ts';
import { db, findAgent, readItems, save } from './store.ts';
import { id, now, truncate } from './util.ts';

const MAX_HOPS = 4;
const agentThread = new Map<string, string>(); // canal:agente → conversa privada do agente

export function createChannel(name: string, memberIds: string[], rule: Channel['rule'], leadId: string | null): Channel {
  const ch: Channel = {
    id: id('c_'), name: truncate(name.trim() || 'canal', 32), memberIds: memberIds.filter((m) => findAgent(m)),
    rule, leadId: leadId && memberIds.includes(leadId) ? leadId : memberIds[0] || null, threadId: id('ct_'), createdAt: now(),
  };
  db.channels.push(ch);
  save();
  bus.emit({ type: 'channel', channel: ch });
  return ch;
}

function transcript(ch: Channel, limit = 14): string {
  return readItems(ch.threadId)
    .filter((i): i is Extract<Item, { kind: 'user' | 'text' }> => i.kind === 'user' || i.kind === 'text')
    .slice(-limit)
    .map((i) => {
      const who = i.kind === 'user' ? (i.from || db.profile.name || 'Utilizador') : (findAgent(i.from || '')?.name || 'agente');
      return `${who}: ${i.text.replace(/\s+/g, ' ').slice(0, 600)}`;
    })
    .join('\n');
}

function mentioned(ch: Channel, text: string, exclude: string | null): string[] {
  return ch.memberIds.filter((m) => {
    const a = findAgent(m);
    return a && m !== exclude && new RegExp(`@${a.name}\\b`, 'i').test(text);
  });
}

function responders(ch: Channel, text: string, fromAgent: string | null): string[] {
  const named = mentioned(ch, text, fromAgent);
  if (fromAgent) return named; // agentes só passam a vez a quem mencionam
  if (ch.rule === 'everyone') return ch.memberIds;
  if (ch.rule === 'mentions') return named.length ? named : ch.leadId ? [ch.leadId] : [];
  return named.length ? named : ch.leadId ? [ch.leadId] : ch.memberIds.slice(0, 1);
}

async function reply(ch: Channel, agentId: string, hop: number) {
  const a = findAgent(agentId);
  if (!a) return;
  const key = `${ch.id}:${agentId}`;
  let tid = agentThread.get(key);
  const others = ch.memberIds.filter((m) => m !== agentId).map((m) => findAgent(m)?.name).filter(Boolean).join(', ');
  const prompt =
    `[Canal #${ch.name} — membros: ${others}${others ? ' e tu' : 'só tu'}]\n` +
    `Mensagens recentes:\n${transcript(ch)}\n\n` +
    `Responde como ${a.name}, no canal, de forma curta. Se precisares de um colega, menciona-o com @Nome e ele responde a seguir. Se não tens nada útil a acrescentar, responde só "—".`;
  bus.emit({ type: 'handoff', from: ch.id, to: agentId, text: `#${ch.name}` });
  const thread = send(agentId, prompt, { threadId: tid || null, origin: { kind: 'agent', agentId: ch.id }, from: `#${ch.name}` });
  if (!tid) { tid = thread.id; agentThread.set(key, tid); thread.title = `#${ch.name}`; save(); }
  const text = (await waitTurn(thread.id)).trim();
  if (!text || text === '—' || text === '-') return;
  addItem(ch.threadId, { kind: 'text', text, from: agentId });
  bus.emit({ type: 'handoff', from: agentId, to: ch.id, text: text.replace(/\s+/g, ' ').slice(0, 80) });
  if (hop < MAX_HOPS) for (const next of responders(ch, text, agentId)) void reply(ch, next, hop + 1);
}

export function postToChannel(ch: Channel, text: string) {
  addItem(ch.threadId, { kind: 'user', text });
  for (const r of responders(ch, text, null)) void reply(ch, r, 1);
}

export function removeChannel(chId: string) {
  db.channels = db.channels.filter((c) => c.id !== chId);
  save();
  bus.emit({ type: 'channel:removed', id: chId });
}

export function newThreadItem(): void { /* reservado */ }
export { createThread };

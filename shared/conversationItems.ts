import type { Item } from './types.ts';

type Card = Extract<Item, { kind: 'handoff' }>;
type Delivery = Extract<Item, { kind: 'user' }>;

function replyCard(item: Delivery): Card | undefined {
  const reply = item.agentReply;
  const base = { kind: 'handoff' as const, id: item.id, ts: item.ts, fromAgentId: '', agentName: item.from };
  if (reply) return { ...base, ...reply, toAgentId: reply.agentId, text: reply.brief };
  // Historical server envelopes have a sender. Messages typed by the user never do.
  if (!item.from || !item.text.startsWith('[')) return;
  const header = /^\[(Reply from (.+)|(.+) couldn’t finish) · (rq_[\w-]+)\]\r?\n/.exec(item.text);
  if (!header || (header[2] || header[3]) !== item.from) return;
  const body = item.text.slice(header[0].length);
  const end = body.lastIndexOf('\nObserved by Clipy:');
  if (end < 0) return;
  const footer = body.slice(end);
  if (!/\nThat is [^\n]+ own account, not a check: verify what matters before you rely on it\.(?:\r?\nStill working on your other requests: [^\n]+)?$/.test(footer)) return;
  return { ...base, requestId: header[4], toAgentId: '', text: '', result: body.slice(0, end).trimEnd(), status: header[2] ? 'done' : 'failed' };
}

/** Project the transcript for display while leaving queued model inputs intact. */
export function conversationItems(items: Item[]): Item[] {
  const cards = new Map<string, Card>();
  for (const item of items) {
    if (item.kind === 'handoff' && item.requestId) cards.set(item.requestId, item);
  }
  const out: Item[] = [];
  for (const item of items) {
    const reply = item.kind === 'user' ? replyCard(item) : undefined;
    if (!reply?.requestId) { out.push(item); continue; }
    const original = cards.get(reply.requestId);
    if (!original) out.push(reply);
    cards.set(reply.requestId, original ? { ...original, result: reply.result, status: reply.status, agentName: reply.agentName } : reply);
  }
  return out.map(item => item.kind === 'handoff' && item.requestId ? cards.get(item.requestId)! : item);
}

export function justDelivered(previous: Item | undefined, item: Item): boolean {
  return previous?.kind === 'user' && previous.queued === true && item.kind === 'user' && !item.queued && !item.cancelled;
}

export function upsertConversationItem(items: Item[], item: Item): Item[] {
  const previous = items.find((entry) => entry.id === item.id);
  if (!previous) return [...items, item];
  if (justDelivered(previous, item)) return [...items.filter((entry) => entry !== previous), item];
  return items.map((entry) => entry === previous ? item : entry);
}

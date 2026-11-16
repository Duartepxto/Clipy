// O controlador da chamada de voz: segue a conversa do agente, fala a resposta à medida que
// chega, lê em voz alta pedidos de aprovação e perguntas, e deixa responder-lhes a falar.
// Não sabe de onde vêm os dados: a app do computador e a do telemóvel dão-lhe um `CallAdapter`.
import type { Item } from './types.ts';
import { parseYesNo, VoiceCall, type CallState } from './voice-call.ts';

export interface CallInfo {
  agentId: string; state: CallState; detail?: string;
  /** o que estás a dizer (a meio) */
  heard: string;
  /** a frase que o agente está a dizer */
  line: string;
  since: number; muted: boolean; how: string | null;
  log: { who: 'you' | 'agent'; text: string }[];
}

export interface CallAdapter {
  lang?: string;
  subscribe(cb: () => void): () => void;
  /** a conversa aberta com este agente, se houver */
  thread(agentId: string): string | null;
  items(threadId: string): Item[];
  agent(id: string): { name: string; voice?: string } | undefined;
  send(agentId: string, text: string): Promise<void>;
  approve(threadId: string, itemId: string, decision: 'allow' | 'deny' | 'always'): Promise<unknown>;
  answer(threadId: string, itemId: string, text: string): Promise<unknown>;
  transcribe?: (wav: Blob) => Promise<string>;
  onChange(info: CallInfo | null): void;
}

type Pend = Extract<Item, { kind: 'approval' | 'question' }>;
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const ORD = ['First', 'Second', 'Third', 'Fourth'];

export class CallController {
  info: CallInfo;
  private eng: VoiceCall | null = null;
  private off: (() => void) | null = null;
  private item: string | null = null;
  private said = new Set<string>();
  private logged = new Set<string>();

  private a: CallAdapter;
  readonly agentId: string;

  constructor(a: CallAdapter, agentId: string) {
    this.a = a;
    this.agentId = agentId;
    this.info = { agentId, state: 'connecting', heard: '', line: '', since: Date.now(), muted: false, how: null, log: [] };
  }

  private patch(p: Partial<CallInfo>) { this.info = { ...this.info, ...p }; this.a.onChange(this.info); }
  private log(who: 'you' | 'agent', text: string) { this.patch({ log: [...this.info.log.slice(-19), { who, text }] }); }

  start() {
    const agent = this.a.agent(this.agentId);
    if (!agent) return;
    this.a.onChange(this.info);
    this.eng = new VoiceCall({
      lang: this.a.lang || 'en-US', voiceName: agent.voice,
      send: (t) => this.say(t),
      transcribe: this.a.transcribe,
      onState: (state, detail) => this.patch({ state, detail, how: this.eng?.how ?? null }),
      onHeard: (t, final) => this.patch({ heard: final ? '' : t }),
      onSpeak: (line) => this.patch({ line }),
    });
    this.off = this.a.subscribe(() => this.follow());
    this.eng.start();
    this.patch({ how: this.eng.how });
  }
  end() {
    this.off?.(); this.off = null;
    this.eng?.hangup(); this.eng = null;
    this.a.onChange(null);
  }
  toggleMute() { if (this.eng) { this.eng.setMuted(!this.eng.isMuted); this.patch({ muted: this.eng.isMuted }); } }
  interrupt() { this.eng?.interrupt(); }

  private pending(): Pend | null {
    const tid = this.a.thread(this.agentId);
    const items = tid ? this.a.items(tid) : [];
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if ((it.kind === 'approval' || it.kind === 'question') && it.status === 'pending') return it; }
    return null;
  }

  /** Disseste algo: responde a um pedido pendente, ou manda como mensagem. */
  private async say(text: string) {
    const p = this.pending(), tid = this.a.thread(this.agentId);
    this.log('you', text);
    if (p && tid) {
      if (p.kind === 'approval') {
        const yn = parseYesNo(text);
        if (yn) {
          await this.a.approve(tid, p.id, yn === 'yes' ? 'allow' : yn === 'no' ? 'deny' : 'always');
          this.eng?.say(yn === 'no' ? 'Okay, denied.' : yn === 'always' ? 'Done, and it’s always allowed now.' : 'Done.');
          return;
        }
      } else {
        const n = norm(text);
        const idx = /\b(first|one|primeir|um)\b/.test(n) ? 0 : /\b(second|two|segund|dois)/.test(n) ? 1 : /\b(third|three|terceir|tres)/.test(n) ? 2 : -1;
        const hit = p.options.find((o) => { const x = norm(o); return x && (n.includes(x) || x.includes(n)); }) ?? p.options[idx];
        await this.a.answer(tid, p.id, hit || text);
        this.eng?.say('Got it.');
        return;
      }
    }
    await this.a.send(this.agentId, text);
  }

  /** Vê o que o agente fez desde a tua última frase e diz-o. Corre a cada mudança dos dados. */
  private follow() {
    const eng = this.eng;
    if (!eng) return;
    const tid = this.a.thread(this.agentId);
    const items = tid ? this.a.items(tid) : [];
    let u = -1;
    for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'user' && items[i].ts >= this.info.since) { u = i; break; }
    if (u < 0) return;
    const after = items.slice(u + 1);
    for (const it of after) {
      if (this.said.has(it.id)) continue;
      if (it.kind === 'approval' && it.status === 'pending') { this.said.add(it.id); eng.say(`I need your approval: ${it.title.replace(/[`*]/g, '')}. Say yes, no or always.`); }
      else if (it.kind === 'question' && it.status === 'pending') { this.said.add(it.id); eng.say(`${it.title} ${it.options.map((o, i) => `${ORD[i] || 'Another'}: ${o}.`).join(' ')}`); }
      else if (it.kind === 'notice' && it.tone === 'error') { this.said.add(it.id); eng.say('Something went wrong. Check the conversation for details.'); }
    }
    const texts = after.filter((x): x is Extract<Item, { kind: 'text' }> => x.kind === 'text' && !x.from && x.text.trim().length > 0);
    const last = texts[texts.length - 1];
    if (last) {
      if (last.id !== this.item) { this.item = last.id; eng.newReply(); }
      eng.feedReply(last.text, !last.streaming);
      if (!last.streaming && !this.logged.has(last.id)) { this.logged.add(last.id); this.log('agent', last.text.replace(/\s+/g, ' ').slice(0, 220)); }
    }
    if (after.some((x) => x.kind === 'turn') && !after.some((x) => x.kind === 'approval' && x.status === 'pending')) eng.idle();
  }
}

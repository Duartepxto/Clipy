import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../../shared/types.ts';

// o motor de voz usa speechSynthesis: aqui regista o que seria dito em voz alta
const spoken: string[] = [];
const g = globalThis as Record<string, unknown>;
g.SpeechSynthesisUtterance = class { text: string; lang = ''; voice: unknown = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } };
g.speechSynthesis = {
  getVoices: () => [],
  speak(u: { text: string; onend: (() => void) | null }) { spoken.push(u.text); setTimeout(() => u.onend?.(), 0); },
  cancel() { /* nada */ },
};
const { parseYesNo, takeSentences, toWav } = await import('../../shared/voice-call.ts');
const { CallController } = await import('../../shared/call-controller.ts');
const tick = () => new Promise((r) => setTimeout(r, 10));

test('percebe sim, não e sempre em português e inglês', () => {
  for (const t of ['yes', 'Yeah, go ahead', 'sure']) assert.equal(parseYesNo(t), 'yes', t);
  for (const t of ['no', 'No thanks', 'deny that']) assert.equal(parseYesNo(t), 'no', t);
  assert.equal(parseYesNo('always allow it'), 'always');
  for (const t of ['sim', 'Sim, pode', 'claro', 'está bem', 'autoriza', 'Pode ser']) assert.equal(parseYesNo(t), 'yes', t);
  for (const t of ['não', 'Não, obrigado', 'recusa', 'nega isso']) assert.equal(parseYesNo(t), 'no', t);
  assert.equal(parseYesNo('sim, sempre'), 'always');
  assert.equal(parseYesNo('permite sempre'), 'always');
  assert.equal(parseYesNo('talvez amanhã vamos ver isto com mais calma'), null);
  assert.equal(parseYesNo(''), null);
});

test('separa a resposta em frases à medida que chega e salta o código', () => {
  let r = takeSentences('Olá! Vou ver isso', 0, false);
  assert.deepEqual(r.sentences, ['Olá!']);
  r = takeSentences('Olá! Vou ver isso agora. Depois', r.cut, false);
  assert.deepEqual(r.sentences, ['Vou ver isso agora.']);
  r = takeSentences('Olá! Vou ver isso agora. Depois digo o resultado', r.cut, true);
  assert.deepEqual(r.sentences, ['Depois digo o resultado']);
  const code = takeSentences('Feito. ```js\nconst a = 1.5;\n``` E pronto.', 0, true);
  assert.deepEqual(code.sentences.map((s) => s.trim()), ['Feito.', 'E pronto.']);
  // um número com ponto não corta a frase
  assert.deepEqual(takeSentences('Custa 3.5 euros. Ok', 0, false).sentences, ['Custa 3.5 euros.']);
});

test('o áudio vira um WAV de 16 kHz válido', async () => {
  const wav = toWav([new Float32Array(48000).fill(0.2)], 48000);
  const b = new Uint8Array(await wav.arrayBuffer());
  assert.equal(String.fromCharCode(...b.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...b.slice(8, 12)), 'WAVE');
  assert.equal(b.length, 44 + 16000 * 2); // 1 s a 16 kHz, 16 bits
});

test('a chamada fala a resposta por frases, lê pedidos e aprova por voz', async () => {
  spoken.length = 0;
  let items: Item[] = [];
  const subs = new Set<() => void>();
  const approved: string[] = [];
  const sent: string[] = [];
  const notify = () => subs.forEach((f) => f());
  const ctl = new CallController({
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    thread: () => 't1', items: () => items,
    agent: () => ({ name: 'Max' }),
    send: async (_id, text) => { sent.push(text); },
    approve: async (_t, itemId, d) => { approved.push(`${itemId}:${d}`); },
    answer: async () => undefined,
    transcribe: async () => '',
    onChange: () => undefined,
  }, 'a1');
  ctl.start();
  const since = Date.now(); // depois de a chamada começar: ela ignora o que é mais antigo
  // disseste algo → vai como mensagem de voz
  await (ctl as unknown as { say(t: string): Promise<void> }).say('cria o ficheiro');
  assert.deepEqual(sent, ['cria o ficheiro']);
  items = [{ id: 'u1', ts: since + 1, kind: 'user', text: 'cria o ficheiro' }, { id: 'x1', ts: since + 2, kind: 'text', text: 'Claro! Vou criar', streaming: true }];
  notify(); await tick();
  assert.deepEqual(spoken, ['Claro!']);
  items = [items[0], { id: 'x1', ts: since + 2, kind: 'text', text: 'Claro! Vou criar o ficheiro. Está feito', streaming: false }];
  notify(); await tick();
  assert.deepEqual(spoken, ['Claro!', 'Vou criar o ficheiro.', 'Está feito']);
  // um pedido de aprovação é lido em voz alta e respondido com "sim"
  items = [...items, { id: 'ap1', ts: since + 3, kind: 'approval', reqId: 'r', tool: 'bash', title: 'Correr `ls -la`', detail: '', status: 'pending' } as Item];
  notify(); await tick();
  assert.match(spoken.at(-1)!, /I need your approval: Correr ls -la\. Say yes, no or always\./);
  await (ctl as unknown as { say(t: string): Promise<void> }).say('sim');
  assert.deepEqual(approved, ['ap1:allow']);
  assert.equal(sent.length, 1, 'o "sim" não vai para o agente como mensagem');
  notify(); await tick();
  assert.equal(spoken.filter((s) => /I need your approval/.test(s)).length, 1, 'o pedido só é lido uma vez');
  ctl.end();
});

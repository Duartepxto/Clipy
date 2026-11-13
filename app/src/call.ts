// A chamada de voz da app do computador: dá ao controlador (shared/call-controller.ts) os dados
// desta app. Vive fora do React para continuar se abrires um painel ou fechares o chat.
import { CallController, type CallInfo } from '../../shared/call-controller.ts';
import { api, getState, sendMessage, setState, subscribeStore } from './store.ts';

let ctl: CallController | null = null;
export type { CallInfo };

async function wavToText(wav: Blob, lang: string) {
  const buf = new Uint8Array(await wav.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return (await api<{ text: string }>('POST', '/api/transcribe', { audio: btoa(bin), mime: 'audio/wav', lang })).text;
}

export function startCall(agentId: string) {
  if (ctl) endCall();
  const k = getState().settings.keys;
  const hasKey = !!(k?.OPENAI_API_KEY || k?.GROQ_API_KEY);
  const lang = 'pt-PT';
  ctl = new CallController({
    lang,
    subscribe: subscribeStore,
    thread: (id) => getState().ui.thread[id] ?? null,
    items: (tid) => getState().items[tid] || [],
    agent: (id) => getState().agents.find((a) => a.id === id),
    send: async (id, text) => { await sendMessage(id, text, [], true); },
    approve: (tid, itemId, decision) => api('POST', `/api/threads/${tid}/approve`, { itemId, decision }),
    answer: (tid, itemId, text) => api('POST', `/api/threads/${tid}/answer`, { itemId, answer: text }),
    transcribe: hasKey ? (wav) => wavToText(wav, lang) : undefined,
    onChange: (info) => setState(() => ({ call: info })),
  }, agentId);
  ctl.start();
}
export function endCall() { ctl?.end(); ctl = null; }
export const muteCall = () => ctl?.toggleMute();
export const interruptCall = () => ctl?.interrupt();

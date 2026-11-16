// A chamada de voz no telemóvel: dá ao controlador (shared/call-controller.ts) os dados desta app.
import { useSyncExternalStore } from 'react';
import { CallController, type CallInfo } from '../../shared/call-controller.ts';
import { agentOf, call, getState, loadItems, sendMessage, subscribeStore, threadOf } from './store.ts';

let ctl: CallController | null = null;
let info: CallInfo | null = null;
let minimized = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const useCall = () => useSyncExternalStore(sub, () => info);
export const useCallMinimized = () => useSyncExternalStore(sub, () => minimized);
export const setCallMinimized = (m: boolean) => { minimized = m; emit(); };

async function wavToText(wav: Blob, lang: string) {
  const buf = new Uint8Array(await wav.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return (await call<{ text: string }>('POST', '/p/transcribe', { audio: btoa(bin), mime: 'audio/wav', lang })).text;
}

export async function startCall(agentId: string) {
  if (ctl) endCall();
  minimized = false;
  const tid = threadOf(getState(), agentId);
  if (tid) void loadItems(tid, true);
  // a transcrição na nuvem só existe se o computador tiver uma chave OpenAI
  const voice = await call<{ voice?: boolean }>('GET', '/p/me').then((r) => !!r.voice).catch(() => false);
  const lang = 'en-US';
  ctl = new CallController({
    lang,
    subscribe: subscribeStore,
    thread: (id) => threadOf(getState(), id),
    items: (t) => getState().items[t] || [],
    agent: (id) => { const a = agentOf(getState(), id); return a ? { name: a.name, voice: a.voice } : undefined; },
    send: (id, text) => sendMessage(id, text, true),
    approve: (t, itemId, decision) => call('POST', `/api/threads/${t}/approve`, { itemId, decision }),
    answer: (t, itemId, text) => call('POST', `/api/threads/${t}/answer`, { itemId, answer: text }),
    transcribe: voice ? (wav) => wavToText(wav, lang) : undefined,
    onChange: (i) => { info = i; if (!i) minimized = false; emit(); },
  }, agentId);
  ctl.start();
}
export function endCall() { ctl?.end(); ctl = null; }
export const muteCall = () => ctl?.toggleMute();
export const interruptCall = () => ctl?.interrupt();

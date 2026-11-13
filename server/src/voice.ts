// Transcrição de voz na nuvem. Serve o ditado e as chamadas de voz, no computador e no telemóvel.
// Usa uma chave OpenAI ou, se não houver, uma chave Groq (tem plano grátis). O áudio não fica guardado.
import { HttpError } from './util.ts';
import { readKeys } from './store.ts';

interface Provider { url: string; key: string; model: string }
function provider(): Provider | null {
  const k = readKeys();
  const openai = k.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (openai) return { url: 'https://api.openai.com/v1/audio/transcriptions', key: openai, model: 'gpt-4o-mini-transcribe' };
  const groq = k.GROQ_API_KEY || process.env.GROQ_API_KEY;
  if (groq) return { url: 'https://api.groq.com/openai/v1/audio/transcriptions', key: groq, model: 'whisper-large-v3-turbo' };
  return null;
}
export const hasTranscriptionKey = () => !!provider();

export async function transcribe(b: { audio?: unknown; mime?: unknown; lang?: unknown }): Promise<{ text: string }> {
  const p = provider();
  if (!p) throw new HttpError(400, 'Falta uma chave OpenAI ou Groq (Definições → Chaves) para a voz neste computador.');
  const audio = Buffer.from(String(b.audio || ''), 'base64');
  if (audio.length < 800) throw new HttpError(400, 'Áudio demasiado curto.');
  if (audio.length > 12_000_000) throw new HttpError(413, 'Áudio demasiado grande.');
  const mime = String(b.mime || 'audio/webm');
  const ext = /wav/.test(mime) ? 'wav' : /mp4|m4a/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `voz.${ext}`);
  form.append('model', p.model);
  if (b.lang) form.append('language', String(b.lang).slice(0, 2));
  const r = await fetch(p.url, { method: 'POST', headers: { Authorization: `Bearer ${p.key}` }, body: form });
  const out = await r.json().catch(() => ({})) as { text?: string; error?: { message?: string } };
  if (!r.ok) throw new HttpError(502, out.error?.message || 'A transcrição falhou.');
  return { text: String(out.text || '').trim() };
}

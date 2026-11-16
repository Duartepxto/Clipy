// A chamada de voz com um agente, no computador e no telemóvel.
//
// Ouvir:  1) a app Android reconhece a voz sozinha (SpeechRecognizer, sem chaves);
//         2) o navegador/Electron usa o reconhecimento do sistema se existir;
//         3) senão grava, deteta quando paras de falar e o computador transcreve (chave OpenAI ou Groq).
// Falar:  as frases da resposta são ditas à medida que chegam (speechSynthesis).
// É "meio-duplex": enquanto o agente fala não ouve, para não se ouvir a si próprio.
// Podes cortar-lhe a palavra com `interrupt()`.

export type CallState = 'connecting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'muted' | 'error';
export type YesNo = 'yes' | 'no' | 'always';

export interface CallHooks {
  lang: string;
  voiceName?: string;
  /** Envia o que foi dito. */
  send(text: string): Promise<void> | void;
  /** WAV (16 kHz, mono) → texto. Sem isto só funciona o reconhecimento do sistema. */
  transcribe?(wav: Blob): Promise<string>;
  onState(s: CallState, detail?: string): void;
  onHeard?(text: string, final: boolean): void;
  /** a frase que o agente está a dizer agora (para a legenda) */
  onSpeak?(sentence: string): void;
  /** volume do microfone, 0..1 (só no modo de gravação) */
  onLevel?(v: number): void;
}

interface Rec { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
interface Native { listen(lang: string): void; cancel(): void }

const W = (typeof window === 'undefined' ? {} : window) as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec; ClipyAndroid?: Native & Record<string, unknown>; __clipyHeard?: (t: string, final: boolean) => void; __clipyListenEnd?: (r: string) => void };

/** Understands "yes", "no", "always" (in English or Portuguese). */
export function parseYesNo(text: string): YesNo | null {
  const t = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, ' ').trim();
  if (!t || t.split(/\s+/).length > 6) return null;
  if (/\b(always|always allow|sempre|permite sempre|autoriza sempre)\b/.test(t)) return 'always';
  if (/\b(no|nope|deny|don t|dont|cancel|stop|nao|recusa|recuso|nega|cancela|para|pare|de maneira nenhuma)\b/.test(t)) return 'no';
  if (/\b(yes|yeah|yep|sure|go ahead|allow|approve|approved|do it|sim|pode|podes|claro|ok|okay|autoriza|permite|aprovado|aprova|avanca|vai|faz|esta bem|combinado)\b/.test(t)) return 'yes';
  return null;
}

const clean = (t: string) => t.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_#>|~]/g, '').replace(/https?:\/\/\S+/g, 'a link').replace(/\s+/g, ' ').trim();

/** Codifica áudio mono a 16 kHz em WAV de 16 bits. */
export function toWav(chunks: Float32Array[], rate: number): Blob {
  let n = 0;
  for (const c of chunks) n += c.length;
  const ratio = rate / 16000, out = Math.floor(n / ratio);
  const flat = new Float32Array(n);
  let o = 0;
  for (const c of chunks) { flat.set(c, o); o += c.length; }
  const pcm = new Int16Array(out);
  for (let i = 0; i < out; i++) {
    const a = Math.floor(i * ratio), b = Math.min(n, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let k = a; k < b; k++) sum += flat[k];
    const v = Math.max(-1, Math.min(1, b > a ? sum / (b - a) : 0));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const head = new DataView(new ArrayBuffer(44));
  const s = (off: number, str: string) => { for (let i = 0; i < str.length; i++) head.setUint8(off + i, str.charCodeAt(i)); };
  s(0, 'RIFF'); head.setUint32(4, 36 + pcm.byteLength, true); s(8, 'WAVE'); s(12, 'fmt ');
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true); head.setUint32(24, 16000, true); head.setUint32(28, 32000, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true);
  s(36, 'data'); head.setUint32(40, pcm.byteLength, true);
  return new Blob([head.buffer, pcm.buffer], { type: 'audio/wav' });
}

/**
 * Separa a resposta em frases completas para falar. `cut` é até onde já foi; devolve o novo.
 * Os blocos de código não se leem; uma frase só conta quando já acabou (ou quando a resposta acabou).
 */
export function takeSentences(raw: string, cut: number, done: boolean): { sentences: string[]; cut: number } {
  const sentences: string[] = [];
  let rest = raw.slice(cut);
  for (;;) {
    const lead = rest.length - rest.trimStart().length;
    const body = rest.slice(lead);
    if (body.startsWith('```')) {
      const end = body.indexOf('```', 3);
      if (end < 0 && !done) break;
      const used = end < 0 ? body.length : end + 3;
      cut += lead + used; rest = rest.slice(lead + used);
      continue;
    }
    const m = /^[\s\S]*?[.!?…:](?=\s|$)/.exec(body);
    if (!m) {
      if (done && body.trim()) { sentences.push(body); cut += rest.length; }
      break;
    }
    sentences.push(m[0]);
    cut += lead + m[0].length; rest = rest.slice(lead + m[0].length);
  }
  return { sentences, cut };
}

export class VoiceCall {
  private state: CallState = 'connecting';
  private mode: 'native' | 'browser' | 'cloud' | null = null;
  private live = false;
  private muted = false;
  private speaking = false;
  private working = false; // há uma resposta a caminho
  private queue: string[] = [];
  private cut = 0; // até onde da resposta já foi para a fila
  private rec: Rec | null = null;
  private recent: number[] = [];
  private h: CallHooks;
  // gravação
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;

  constructor(h: CallHooks) { this.h = h; }

  get current() { return this.state; }
  get how() { return this.mode; }

  private set(s: CallState, detail?: string) { if (s !== this.state || detail) { this.state = s; this.h.onState(s, detail); } }
  private fail(msg: string) { this.stopListening(); this.set('error', msg); }

  // ── ciclo de vida ──
  start() {
    this.live = true;
    this.set('connecting');
    if (W.ClipyAndroid?.listen) this.mode = 'native';
    else if (W.SpeechRecognition || W.webkitSpeechRecognition) this.mode = 'browser';
    else if (this.h.transcribe) this.mode = 'cloud';
    else { this.fail('This device can’t recognise speech. Add an OpenAI or Groq key (free) in Settings → Keys.'); return; }
    this.listen();
  }
  hangup() {
    this.live = false;
    this.stopListening();
    this.queue = [];
    this.speaking = false;
    try { speechSynthesis.cancel(); } catch { /* sem voz */ }
    this.releaseMic();
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (m) { this.stopListening(); this.releaseMic(); this.set('muted'); } else this.listen();
  }
  get isMuted() { return this.muted; }

  // ── ouvir ──
  private listen() {
    if (!this.live || this.muted || this.speaking || this.state === 'error') return;
    this.set(this.working ? 'thinking' : 'listening');
    if (this.mode === 'native') this.listenNative();
    else if (this.mode === 'browser') this.listenBrowser();
    else void this.listenCloud();
  }
  private stopListening() {
    if (this.rec) { const r = this.rec; this.rec = null; r.onend = null; r.onerror = null; try { r.abort(); } catch { /* já parou */ } }
    if (this.mode === 'native') { try { W.ClipyAndroid?.cancel(); } catch { /* sem ponte */ } W.__clipyHeard = undefined; W.__clipyListenEnd = undefined; }
  }
  /** Volta a ouvir. Só desiste se o reconhecimento falhar muitas vezes seguidas e depressa (silêncio normal não conta). */
  private again(ms = 250) {
    const now = Date.now();
    this.recent = [...this.recent.filter((t) => now - t < 4000), now];
    if (this.recent.length > 8) { this.fail('Speech recognition isn’t responding.'); return; }
    setTimeout(() => this.listen(), ms);
  }
  private releaseMic() {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null; this.ctx = null;
  }

  private listenNative() {
    W.__clipyHeard = (t, final) => { if (final) { void this.heard(t); } else { this.set('hearing'); this.h.onHeard?.(t, false); } };
    W.__clipyListenEnd = (why) => {
      if (!this.live) return;
      if (why === 'permission') this.fail('Allow the microphone for the Clipy app in Android settings.');
      else if (why === 'unavailable') { if (this.h.transcribe) { this.mode = 'cloud'; this.listen(); } else this.fail('This Android has no speech recognition. Install "Speech Recognition & Synthesis by Google".'); }
      else this.again(why === 'busy' ? 600 : 150);
    };
    try { W.ClipyAndroid!.listen(this.h.lang); } catch { this.fail('Couldn’t use the microphone.'); }
  }

  private listenBrowser() {
    const SR = (W.SpeechRecognition || W.webkitSpeechRecognition)!;
    const r = new SR();
    r.lang = this.h.lang; r.continuous = false; r.interimResults = true;
    r.onresult = (e) => {
      let text = '', final = false;
      for (let i = e.resultIndex; i < e.results.length; i++) { text += e.results[i][0].transcript; if (e.results[i].isFinal) final = true; }
      if (final) { void this.heard(text); } else { this.set('hearing'); this.h.onHeard?.(text, false); }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.fail('Permite o microfone para poderes falar.');
      else if (e.error === 'network') { this.rec = null; if (this.h.transcribe) { this.mode = 'cloud'; this.listen(); } else this.fail('Speech recognition needs an internet connection that isn’t available here. Add an OpenAI or Groq key (free) in Settings → Keys.'); }
    };
    r.onend = () => { if (this.rec === r) { this.rec = null; if (this.live && !this.speaking && !this.muted && this.state !== 'error') this.again(); } };
    this.rec = r;
    try { r.start(); } catch { this.again(400); }
  }

  /** Grava, deteta quando paras de falar e envia o troço para transcrever. */
  private async listenCloud() {
    if (this.stream) return; // já está a ouvir
    if (!navigator.mediaDevices?.getUserMedia) { this.fail('The browser only allows the microphone on secure connections. Use the Android app or Clipy on your computer.'); return; }
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { this.fail('Permite o microfone para poderes falar.'); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    const src = ctx.createMediaStreamSource(this.stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
    const chunkMs = (2048 / ctx.sampleRate) * 1000;
    let floor = 0.006, voiced = 0, silent = 0, inUtt = false, buf: Float32Array[] = [], voicedMs = 0;
    const pre: Float32Array[] = [];
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0);
      if (this.muted || this.speaking || !this.live) { pre.length = 0; buf = []; inUtt = false; voiced = silent = 0; this.h.onLevel?.(0); return; }
      let sum = 0;
      for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
      const rms = Math.sqrt(sum / x.length);
      this.h.onLevel?.(Math.min(1, rms * 9));
      const thr = Math.max(0.018, floor * 3.4);
      const loud = rms > thr;
      if (!inUtt && !loud) floor = Math.min(0.05, floor * 0.96 + rms * 0.04);
      const copy = new Float32Array(x);
      if (!inUtt) {
        pre.push(copy); if (pre.length > 8) pre.shift();
        voiced = loud ? voiced + 1 : 0;
        if (voiced >= 3) { inUtt = true; buf = [...pre]; voicedMs = 0; silent = 0; this.set('hearing'); }
        return;
      }
      buf.push(copy);
      if (loud) { silent = 0; voicedMs += chunkMs; } else silent++;
      const done = silent * chunkMs >= 900 || buf.length * chunkMs >= 30_000;
      if (!done) return;
      const take = buf, enough = voicedMs >= 350;
      buf = []; inUtt = false; voiced = silent = 0; pre.length = 0;
      if (!enough) { this.set(this.working ? 'thinking' : 'listening'); return; }
      this.set('thinking', 'a perceber…');
      void this.h.transcribe!(toWav(take, ctx.sampleRate)).then((t) => { if (t) void this.heard(t); else this.set(this.working ? 'thinking' : 'listening'); })
        .catch((err: Error) => { if (/chave/i.test(err.message)) this.fail(err.message); else this.set(this.working ? 'thinking' : 'listening', err.message); });
    };
  }

  private async heard(text: string) {
    const t = text.trim();
    if (!t || !this.live) { this.listen(); return; }
    this.h.onHeard?.(t, true);
    this.interrupt();
    this.working = true;
    this.cut = 0;
    this.set('thinking');
    try { await this.h.send(t); } catch (e) { this.working = false; this.set('listening', (e as Error).message); }
  }

  // ── falar ──
  /** Chamado cada vez que a resposta cresce; `done` quando acabou. */
  feedReply(raw: string, done: boolean) {
    const r = takeSentences(raw, this.cut, done);
    this.cut = r.cut;
    for (const t of r.sentences) this.enqueue(t);
    if (done && this.working) { this.working = false; if (!this.speaking && !this.queue.length) this.afterSpeech(); }
  }
  /** Começou outro bloco de texto na mesma resposta (depois de ferramentas). */
  newReply() { this.cut = 0; }
  /** O agente diz algo (ex.: "preciso da tua aprovação"). */
  say(text: string) { this.enqueue(text); }
  /** O agente terminou o turno sem nada para dizer. */
  idle() { if (!this.working) return; this.working = false; if (!this.speaking && !this.queue.length) this.afterSpeech(); }

  private enqueue(text: string) {
    const s = clean(text);
    if (!s || !this.live) return;
    this.queue.push(s);
    if (!this.speaking) this.next();
  }
  private pickVoice() {
    const all = speechSynthesis.getVoices();
    if (this.h.voiceName) { const v = all.find((x) => x.name === this.h.voiceName); if (v) return v; }
    return all.find((v) => v.lang.toLowerCase() === this.h.lang.toLowerCase()) || all.find((v) => v.lang.toLowerCase().startsWith(this.h.lang.slice(0, 2).toLowerCase()));
  }
  private next() {
    const s = this.queue.shift();
    if (!s) { this.speaking = false; this.afterSpeech(); return; }
    if (typeof speechSynthesis === 'undefined') { this.queue = []; this.afterSpeech(); return; }
    if (!this.speaking) { this.speaking = true; this.stopListening(); }
    this.set('speaking');
    this.h.onSpeak?.(s);
    const u = new SpeechSynthesisUtterance(s);
    const v = this.pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = this.h.lang;
    u.onend = () => this.next();
    u.onerror = () => this.next();
    speechSynthesis.speak(u);
  }
  private afterSpeech() {
    if (!this.live) return;
    this.h.onSpeak?.('');
    this.set(this.working ? 'thinking' : 'listening');
    if (!this.muted) this.listen();
  }
  /** Corta a palavra ao agente e volta a ouvir-te. */
  interrupt() {
    this.queue = [];
    if (this.speaking) { this.speaking = false; try { speechSynthesis.cancel(); } catch { /* sem voz */ } this.h.onSpeak?.(''); this.set(this.working ? 'thinking' : 'listening'); if (!this.muted) this.listen(); }
  }
}

// A caixa de escrever: anexar (+), ditar, modo de aprovação, modelo, esforço e o
// anel de contexto e uso. Cada botão abre um pequeno menu animado.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { catalogModel, selectedEffort } from '../../../shared/codex.ts';
import type { Agent, ApprovalLevel, Effort, Item as ChatItem } from '../../../shared/types.ts';
import { isLinkedWorkspace, pickFiles, pickFolder } from '../bridge.ts';
import { useFacts } from '../agent/Revolver.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { BackgroundBar, SendHow, WakeBar, waysFor, type How } from './Midturn.tsx';
import { api, sendMessage, setUi, useStore } from '../store.ts';

// ── menu flutuante: fecha ao clicar fora ou com Esc ──
function Pop({ open, onClose, children, align = 'left', className = '' }: {
  open: boolean; onClose: (reason: 'outside' | 'escape') => void; children: React.ReactNode; align?: 'left' | 'right'; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return; }
    if (!mounted) return;
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, 140);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose('outside'); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose('escape'); } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [open, onClose]);
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    const menu = ref.current;
    const bounds = menu?.closest('.composer');
    if (!menu || !bounds) return;
    const place = () => {
      menu.style.translate = '';
      const panel = bounds.getBoundingClientRect();
      const left = align === 'right' ? menu.parentElement!.getBoundingClientRect().right - menu.offsetWidth : menu.parentElement!.getBoundingClientRect().left;
      const shift = Math.max(panel.left - left, Math.min(0, panel.right - left - menu.offsetWidth));
      menu.style.translate = shift + 'px 0';
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(bounds);
    return () => resize.disconnect();
  }, [open, mounted, align]);
  if (!mounted) return null;
  return <div ref={ref} inert={!open} className={`cpop ${align} ${className} ${closing ? 'closing' : ''}`}>{children}</div>;
}

const MODES: { id: ApprovalLevel; name: string; short: string; desc: string }[] = [
  { id: 'auto', name: 'Auto', short: 'Auto', desc: 'Works without prompts for routine actions' },
  { id: 'ask', name: 'Manual', short: 'Manual', desc: 'Always asks before touching anything' },
  { id: 'edits', name: 'Accept edits', short: 'Edits', desc: 'Accepts edits, asks about the rest' },
];
const EFFORTS: { id: Effort; name: string }[] = [{ id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }, { id: 'xhigh', name: 'Extra high' }, { id: 'max', name: 'Max' }];
const EFFORT_HINT: Partial<Record<Effort, string>> = { low: 'Quick replies, light on your plan', medium: 'A good balance for most work', high: 'Thinks longer on harder problems', xhigh: 'Deep thinking for tricky changes', max: 'Thinks as long as it needs; uses the most' };
const COMMANDS = [
  { cmd: '/review', desc: 'Review the changes made', text: 'Review the changes you made and tell me if anything is wrong.' },
  { cmd: '/summary', desc: 'Summarise the conversation', text: 'Give me a short summary of what we have done so far.' },
  { cmd: '/test', desc: 'Run the tests', text: 'Run the project tests and tell me the result.' },
  { cmd: '/show', desc: 'Show me the result', text: 'Show me the result of what you did.' },
];
const LANGS = [{ id: 'en-US', name: 'English' }, { id: 'pt-PT', name: 'Português' }, { id: 'es-ES', name: 'Español' }, { id: 'fr-FR', name: 'Français' }];

const modelLabel = (name: string) => name.replace(/\s*\(.*\)/, '').replace(/^(GPT-[\d.]+)-(Sol|Astra|Terra|Luna)\b/i, '$1 $2');
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(".0", "")}k` : String(n));
const readLang = () => { try { return localStorage.getItem('clipy.dictation') || 'en-US'; } catch { return 'en-US'; } };

interface Rec { start(): void; stop(): void; abort(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

type QueuedMessage = Extract<ChatItem, { kind: 'user' }>;

export function Composer({ agent, threadId, running, queued, paused }: {
  agent: Agent; threadId: string | null; running: boolean; queued: QueuedMessage[]; paused: boolean;
}) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [queueAction, setQueueAction] = useState('');
  const [stopping, setStopping] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState<null | 'plus' | 'cmd' | 'lang' | 'mode' | 'model-settings' | 'ctx'>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const modelTrigger = useRef<HTMLButtonElement>(null);
  const modelPanelId = useId();
  const engines = useStore((s) => s.engines);
  const live = useStore((s) => s.live[agent.id]);
  const sendKey = useStore((s) => s.settings.sendKey);
  const facts = useFacts(agent);
  const eng = engines.find((e) => e.id === agent.engine);
  const selected = catalogModel(eng, agent.model);
  const modelName = modelLabel(selected?.name || agent.model.split('/').pop() || agent.model);
  const model = /^(predefinido|default)/i.test(modelName) ? 'Default' : modelName;
  const mode = MODES.find((m) => m.id === agent.approvals) || MODES[0];
  const efforts = agent.engine === 'codex' ? (selected?.efforts || []).map(id => ({ id, name: id === 'xhigh' ? 'Extra high' : id[0].toUpperCase() + id.slice(1) })) : EFFORTS;
  const effective = agent.engine === 'codex' ? selectedEffort(agent.effort, selected) : agent.effort;
  const effort = efforts.find(e => e.id === effective) || { id: effective, name: effective || 'Unavailable' };
  const modelOpen = menu === 'model-settings';
  const close = () => setMenu(null);
  const toggle = (m: NonNullable<typeof menu>) => setMenu((c) => (c === m ? null : m));
  const patch = (p: Partial<Agent>) => api('PATCH', `/api/agents/${agent.id}`, p).catch((e) => setErr((e as Error).message));
  function closeModel(reason: 'outside' | 'escape') {
    if (reason === 'escape') modelTrigger.current?.focus();
    close();
  }

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(220, el.scrollHeight) + 'px';
  }, [text]);
  useEffect(() => { ta.current?.focus(); }, [agent.id, threadId]);
  useEffect(() => { if (!running) setStopping(false); }, [running]);
  useEffect(() => { setStopping(false); setErr(null); }, [threadId]);

  // ── ditar ──
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState(readLang);
  const rec = useRef<Rec | null>(null);
  const base = useRef('');
  const SR = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition
    || (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  const hasKey = useStore((s) => !!(s.settings.keys?.OPENAI_API_KEY || s.settings.keys?.GROQ_API_KEY));
  const [transcribing, setTranscribing] = useState(false);
  const media = useRef<MediaRecorder | null>(null);
  const stopDictation = () => { rec.current?.stop(); if (media.current?.state === 'recording') media.current.stop(); };
  // sem reconhecimento do browser (ex.: na app de secretária): grava e envia para transcrever
  const cloudDictate = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        media.current = null; setListening(false); setTranscribing(true);
        try {
          const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          const r = await api<{ text: string }>('POST', '/api/transcribe', { audio: btoa(bin), mime: blob.type, lang });
          if (r.text) setText((t) => (t ? t.replace(/\s*$/, ' ') : '') + r.text);
        } catch (e) { setErr((e as Error).message); }
        finally { setTranscribing(false); }
      };
      media.current = mr; mr.start(); setListening(true);
    } catch { setErr('Allow the microphone to dictate.'); }
  };
  const dictate = () => {
    if (listening) { stopDictation(); return; }
    if (transcribing) return;
    setErr(null);
    if (!SR) {
      if (hasKey) void cloudDictate();
      else setErr('To dictate in this app, add an OpenAI or Groq key in Settings → Keys.');
      return;
    }
    const r = new SR();
    r.lang = lang; r.continuous = true; r.interimResults = true;
    base.current = text ? text.replace(/\s*$/, ' ') : '';
    r.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setText(base.current + t);
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setErr('Allow the microphone to dictate.');
      else if (e.error === 'network') { if (hasKey) { setErr(null); void cloudDictate(); } else setErr('Speech recognition isn’t available here. Add an OpenAI or Groq key in Settings → Keys to dictate.'); }
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setErr(`Ditado: ${e.error}`);
    };
    r.onend = () => { setListening(false); rec.current = null; };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); }
  };
  useEffect(() => () => { rec.current?.abort(); if (media.current?.state === 'recording') media.current.stop(); }, []);

  async function queuedAction(action: 'now' | 'remove' | 'edit' | 'resume', item?: QueuedMessage) {
    if (!threadId || queueAction) return;
    setQueueAction(action === 'now' ? 'now:' + item?.id : action);
    setErr(null);
    const base = `/api/threads/${threadId}/queue`;
    try {
      if (action === 'resume') await api('POST', base + '/resume');
      else if (item && action === 'now') await api('POST', base + '/' + item.id + '/now');
      else if (item) {
        await api('DELETE', base + '/' + item.id);
        if (action === 'edit') {
          setText((draft) => [draft, item.text].filter(Boolean).join('\n\n'));
          setFiles((draft) => [...new Set([...draft, ...(item.files || [])])]);
          ta.current?.focus();
        }
      }
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setQueueAction('');
    }
  }

  async function stopTurn() {
    if (!threadId || stopping) return;
    setStopping(true);
    setErr(null);
    try { await api('POST', `/api/threads/${threadId}/stop`); }
    catch (error) { setErr((error as Error).message); setStopping(false); }
  }

  // a meio do trabalho: entra já, pergunta à parte ou espera pela vez
  const midTurn = useStore((s) => s.settings.midTurn);
  const ways = waysFor(agent);
  const [picked, setPicked] = useState<How | null>(null);
  useEffect(() => { if (!running) setPicked(null); }, [running, threadId]);
  const how: How = picked && ways.includes(picked) ? picked : midTurn === 'queue' || !ways.includes('now') ? 'queue' : 'now';
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    stopDictation();
    setBusy(true); setErr(null);
    try {
      if (running && threadId && how === 'aside') await api('POST', `/api/threads/${threadId}/aside`, { text: t });
      else await sendMessage(agent.id, t, files, false, running && how === 'queue');
      setText(''); setFiles([]); setPicked(null);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const addFiles = async () => { close(); const f = await pickFiles(); if (f.length) setFiles((x) => [...new Set([...x, ...f])]); };
  const addFolder = async () => { close(); const f = await pickFolder(); if (f) setFiles((x) => [...new Set([...x, f])]); };

  // atalhos dentro do menu do modo (1, 2, 3)
  useEffect(() => {
    if (menu !== 'mode') return;
    const k = (e: KeyboardEvent) => { const m = MODES[Number(e.key) - 1]; if (m) { e.preventDefault(); void patch({ approvals: m.id }); close(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const recorded = useStore(s => s.threads.find(t => t.id === threadId)?.codexContext);
  const latest = live?.context?.threadId === threadId ? live.context : undefined;
  const ctx = agent.engine === 'codex' ? recorded : latest;
  const frac = ctx && ctx.size ? Math.min(1, ctx.used / ctx.size) : 0;
  const ring = 2 * Math.PI * 8;
  const Item = ({ icon, label, kbd, onClick, sub }: { icon: IconName; label: string; kbd?: string; onClick: () => void; sub?: boolean }) => (
    <button className="pop-item" onClick={onClick}><Icon name={icon} size={16} /><span>{label}</span>{kbd && <kbd>{kbd}</kbd>}{sub && <Icon name="chevron" size={13} />}</button>
  );

  return (
    <div className="composer-wrap">
      {err && <div className="composer-err" role="alert">{err}</div>}
      {queued.length > 0 && <section className="composer-queue" aria-label="Waiting messages">
        <div className="queue-head">
          <span><Icon name="clock" size={14} />{paused ? 'Queue paused' : 'In queue'} <b>{queued.length}</b></span>
          {paused && <button className="btn sm ghost" disabled={!!queueAction} onClick={() => void queuedAction('resume')}>Resume queue</button>}
        </div>
        <ul>
          {queued.map((item) => <li key={item.id}>
            <span className="queue-message" title={item.text}>{item.text}</span>
            <button className="btn sm ghost queue-next" type="button" disabled={!!queueAction || stopping}
              onClick={() => void queuedAction('now', item)}>{queueAction === 'now:' + item.id ? 'Sending…' : running ? 'Stop & send' : 'Send next'}</button>
            <button className="icon-btn" title="Edit queued message" aria-label="Edit queued message" disabled={!!queueAction}
              onClick={() => void queuedAction('edit', item)}><Icon name="edit" size={14} /></button>
            <button className="icon-btn" title="Remove queued message" aria-label="Remove queued message" disabled={!!queueAction}
              onClick={() => void queuedAction('remove', item)}><Icon name="x" size={14} /></button>
          </li>)}
        </ul>
      </section>}
      <BackgroundBar agent={agent} threadId={threadId} running={running} />
      <WakeBar agent={agent} threadId={threadId} />
      {running && !paused && text.trim() && <SendHow agent={agent} how={how} onPick={(h) => { setPicked(h); ta.current?.focus(); }} />}
      <div className={`composer ${listening ? 'listening' : ''}`}>
        {files.length > 0 && (
          <div className="composer-files">
            {files.map((f) => <span key={f} className="chip">{f.split(/[\\/]/).pop()}<button onClick={() => setFiles((x) => x.filter((y) => y !== f))} aria-label="Remove"><Icon name="x" size={11} /></button></span>)}
          </div>
        )}
        <textarea
          ref={ta}
          rows={1}
          value={text}
          placeholder={listening ? 'Listening…' : transcribing ? 'Transcribing…' : paused || (running && how === 'queue') ? `Message ${agent.name} · waits for its turn…` : running ? `Tell ${agent.name} something, it’s still working…` : `Reply to ${agent.name}…`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') { e.preventDefault(); void addFiles(); return; }
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            const send = sendKey === 'enter' ? !e.shiftKey : e.ctrlKey || e.metaKey;
            if (send) { e.preventDefault(); void submit(); }
          }}
        />
        <div className="composer-bar">
          <div className="pop-host">
            <button className={`cb-btn round ${menu === 'plus' || menu === 'cmd' ? 'on' : ''}`} title="Add" aria-label="Add" onClick={() => toggle('plus')}><Icon name="plus" size={18} stroke={1.9} /></button>
            <Pop open={menu === 'plus'} onClose={close}>
              {!isLinkedWorkspace && <><Item icon="attach" label="Add files or photos" kbd="Ctrl+U" onClick={() => void addFiles()} />
                <Item icon="folder" label="Add folder" onClick={() => void addFolder()} /></>}
              <Item icon="code" label="Quick commands" sub onClick={() => setMenu('cmd')} />
              <Item icon="sliders" label="Connectors and apps" onClick={() => { close(); setUi({ panel: 'apps', stage: null }); }} />
              <Item icon="sparkle" label="Add skills" onClick={() => { close(); setUi({ panel: 'apps', stage: null }); }} />
            </Pop>
            <Pop open={menu === 'cmd'} onClose={close}>
              <button className="pop-back" onClick={() => setMenu('plus')}><Icon name="back" size={13} /> Quick commands</button>
              {COMMANDS.map((c) => (
                <button key={c.cmd} className="pop-item" onClick={() => { setText((t) => (t ? t + ' ' : '') + c.text); close(); ta.current?.focus(); }}>
                  <code>{c.cmd}</code><span>{c.desc}</span>
                </button>
              ))}
            </Pop>
          </div>

          <div className="pop-host mic-host">
            <button className={`cb-btn round mic ${listening ? 'on' : ''}`} title={listening ? 'Stop dictating' : transcribing ? 'Transcribing…' : 'Dictate'} aria-label="Dictate" onClick={dictate}>
              {listening ? <span className="wave"><i /><i /><i /><i /></span> : transcribing ? <span className="spin" /> : <Icon name="mic" size={17} />}
            </button>
            <button className="cb-btn tiny" title="Dictation language" aria-label="Dictation language" onClick={() => toggle('lang')}><Icon name="chevDown" size={12} stroke={2} /></button>
            <Pop open={menu === 'lang'} onClose={close}>
              <div className="pop-title">Dictation language</div>
              {LANGS.map((l) => (
                <button key={l.id} className="pop-item" onClick={() => { setLang(l.id); try { localStorage.setItem('clipy.dictation', l.id); } catch { /* sem armazenamento */ } close(); }}>
                  <span>{l.name}</span>{lang === l.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </Pop>
          </div>

          <div className="pop-host">
            <button className={`cb-btn txt ${menu === 'mode' ? 'on' : ''}`} onClick={() => toggle('mode')} title={mode.name}><Icon name="check" size={15} className="cb-ico" /><span className="cb-txt">{mode.short}</span></button>
            <Pop open={menu === 'mode'} onClose={close} className="wide">
              <div className="pop-title">Mode</div>
              {MODES.map((m, i) => (
                <button key={m.id} className={`pop-item two ${m.id === mode.id ? 'cur' : ''}`} onClick={() => { void patch({ approvals: m.id }); close(); }}>
                  <span><b>{m.name}</b><i>{m.desc}</i></span>{m.id === mode.id && <Icon name="check" size={15} />}<kbd>{i + 1}</kbd>
                </button>
              ))}
            </Pop>
          </div>

          <span className="grow" />

          <div className="pop-host composer-model">
            <button ref={modelTrigger} type="button" className={`cb-btn model-trigger ${modelOpen ? 'on' : ''}`}
              title={`${model} · ${effort.name}`} aria-label={`Model ${model}, effort ${effort.name}`}
              aria-expanded={modelOpen} aria-controls={modelOpen ? modelPanelId : undefined}
              onClick={() => setMenu(modelOpen ? null : 'model-settings')}>
              <span className="model-trigger-name">{model}</span>
              <span className="model-trigger-effort">{effort.name}</span><Icon name="chevDown" size={12} />
            </button>
            <Pop open={modelOpen} onClose={closeModel} align="right" className="model-pop">
              <div id={modelPanelId} role="group" aria-label="Model settings">
                <div className="mp-h"><span>Model</span><small>{eng?.name}</small></div>
                <div className="mp-models" role="radiogroup" aria-label="Models">
                  {(eng?.models || []).map((m, i) => {
                    const current = m.id === (selected?.id || agent.model);
                    return (
                      <button type="button" role="radio" aria-checked={current} className={`mp-model ${current ? 'on' : ''}`} key={m.id} autoFocus={current || (!selected && i === 0)}
                        onClick={() => { if (!current) void patch({ model: m.id }); }}>
                        <span className="mp-name">{/^(predefinido|default)/i.test(m.name) ? 'Default' : modelLabel(m.name)}</span>
                        {m.desc && <span className="mp-desc">{m.desc}</span>}
                        {current && <Icon name="check" size={15} />}
                      </button>
                    );
                  })}
                  {!eng?.models.length && <p className="pop-empty">The model catalog is unavailable.</p>}
                </div>
                <div className="mp-h"><span>Effort</span><small>{effort.name}</small></div>
                {efforts.length ? (
                  <div className="mp-effort">
                    <div className="mp-track" role="radiogroup" aria-label="Reasoning effort" style={{ ['--n' as string]: efforts.length, ['--i' as string]: Math.max(0, efforts.findIndex((e) => e.id === effective)) }}>
                      <i className="mp-fill" />
                      {efforts.map((option) => (
                        <button type="button" role="radio" key={option.id} aria-checked={option.id === effective} title={option.name}
                          className={option.id === effective ? 'on' : ''} onClick={() => { if (option.id !== effective) void patch({ effort: option.id }); }}>
                          <span>{option.id === 'xhigh' ? 'X-high' : option.name}</span>
                        </button>
                      ))}
                    </div>
                    <p className="mp-hint">{EFFORT_HINT[effective as Effort] || 'More effort thinks longer and uses more of your plan.'}</p>
                  </div>
                ) : <p className="pop-empty">Effort options appear when the model catalog is available.</p>}
                <div className="pop-sep" />
                <Item icon="sparkle" label="Switch engine…" sub onClick={() => { close(); setUi({ panel: 'engine', stage: null }); }} />
              </div>
            </Pop>
          </div>

          <div className="pop-host">
            <button className={`cb-btn round ctx ${menu === 'ctx' ? 'on' : ''}`} title="Context and usage" aria-label="Context and usage" onClick={() => toggle('ctx')}>
              <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                <circle cx="11" cy="11" r="8" fill="none" stroke="var(--c-line-strong)" strokeWidth="2.2" />
                <circle cx="11" cy="11" r="8" fill="none" stroke={frac > 0.85 ? 'var(--c-amber)' : 'var(--c-mint)'} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={`${ring * frac} ${ring}`} transform="rotate(-90 11 11)" style={{ transition: 'stroke-dasharray .6s cubic-bezier(.2,.8,.2,1)' }} />
              </svg>
            </button>
            <Pop open={menu === 'ctx'} onClose={close} align="right" className="ctx-pop">
              <div className="ctx-top">
                {ctx?.size ? <><b>{Math.round(frac * 100)}%</b><span>{fmt(ctx.used)} of {fmt(ctx.size)}<small>context used</small></span></> : <span>No reading yet<small>It shows up after the next reply</small></span>}
              </div>
              <div className={`ctx-beads ${frac > 0.85 ? 'hot' : ''}`} role="img" aria-label={ctx?.size ? `${Math.round(frac * 100)}% of the context used` : 'No reading yet'}>
                {Array.from({ length: 28 }, (_, i) => <i key={i} className={ctx?.size && i < Math.max(1, Math.round(frac * 28)) ? 'on' : ''} style={{ ['--i' as string]: i }} />)}
              </div>
              {!!ctx?.size && frac > 0.7 && <p className="ctx-hint">{frac > 0.85 ? 'Almost full. A new conversation keeps answers sharp.' : 'Filling up. Start a new conversation for the next task.'}</p>}
              <div className="ctx-title">{agent.name}, last 7 days</div>
              <div className="ctx-stats">
                <div><b>{facts.weekTurns ?? '—'}</b><span>replies</span></div>
                <div><b>{facts.weekTokens !== undefined ? fmt(facts.weekTokens) : '—'}</b><span>tokens</span></div>
                <div><b>{facts.weekCost ? `$${facts.weekCost.toFixed(2)}` : '—'}</b><span>est. cost</span></div>
              </div>
              {latest?.costUsd ? <div className="ctx-row"><span>This conversation</span><b>${latest.costUsd.toFixed(3)}</b></div> : null}
              <button className="ctx-more" onClick={() => { close(); setUi({ panel: 'activity', stage: null }); }}>See all activity<Icon name="chevron" size={13} /></button>
            </Pop>
          </div>

          <div className="composer-submit">
            {running && <button className="stop-btn" title="Stop current turn and pause the queue" aria-label={stopping ? 'Stopping' : 'Stop current turn'}
            disabled={stopping} onClick={() => void stopTurn()}><Icon name="stop" size={12} stroke={2.4} /></button>}
            <button className="send-btn" disabled={!text.trim() || busy} onClick={() => void submit()} title={paused || (running && how === 'queue') ? 'Queue message' : running && how === 'aside' ? 'Ask on the side' : 'Send'} aria-label={paused || (running && how === 'queue') ? 'Queue message' : running && how === 'aside' ? 'Ask on the side' : 'Send'}><Icon name="arrowUp" size={16} stroke={2.2} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

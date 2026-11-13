// A caixa de escrever: anexar (+), ditar, modo de aprovação, modelo, esforço e o
// anel de contexto e uso. Cada botão abre um pequeno menu animado.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Agent, ApprovalLevel, Effort } from '../../../shared/types.ts';
import { pickFiles, pickFolder } from '../bridge.ts';
import { useFacts } from '../agent/Revolver.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, sendMessage, setUi, useStore } from '../store.ts';

// ── menu flutuante: fecha ao clicar fora ou com Esc ──
function Pop({ open, onClose, children, align = 'left', className = '' }: { open: boolean; onClose: () => void; children: React.ReactNode; align?: 'left' | 'right'; className?: string }) {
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
    const down = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [open, onClose]);
  if (!mounted) return null;
  return <div ref={ref} className={`cpop ${align} ${className} ${closing ? 'closing' : ''}`}>{children}</div>;
}

const MODES: { id: ApprovalLevel; name: string; short: string; desc: string }[] = [
  { id: 'auto', name: 'Auto', short: 'Auto', desc: 'Aceita tudo sem perguntar' },
  { id: 'ask', name: 'Manual', short: 'Manual', desc: 'Pergunta sempre antes de mexer' },
  { id: 'edits', name: 'Aceitar edições', short: 'Edições', desc: 'Aceita edições, pergunta o resto' },
];
const EFFORTS: { id: Effort; name: string }[] = [{ id: 'low', name: 'Baixo' }, { id: 'medium', name: 'Médio' }, { id: 'high', name: 'Alto' }, { id: 'max', name: 'Máximo' }];
const COMMANDS = [
  { cmd: '/rever', desc: 'Rever as alterações feitas', text: 'Revê as alterações que fizeste e diz-me se há algum problema.' },
  { cmd: '/resumir', desc: 'Resumir a conversa', text: 'Faz um resumo curto do que fizemos até agora.' },
  { cmd: '/testar', desc: 'Correr os testes', text: 'Corre os testes do projeto e diz-me o resultado.' },
  { cmd: '/mostrar', desc: 'Mostrar-me o resultado', text: 'Mostra-me o resultado do que fizeste.' },
];
const LANGS = [{ id: 'pt-PT', name: 'Português' }, { id: 'en-US', name: 'English' }, { id: 'es-ES', name: 'Español' }, { id: 'fr-FR', name: 'Français' }];

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const readLang = () => { try { return localStorage.getItem('clipy.dictation') || 'pt-PT'; } catch { return 'pt-PT'; } };

interface Rec { start(): void; stop(): void; abort(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

export function Composer({ agent, threadId, running }: { agent: Agent; threadId: string | null; running: boolean }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState<null | 'plus' | 'cmd' | 'lang' | 'mode' | 'model' | 'effort' | 'ctx'>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const engines = useStore((s) => s.engines);
  const live = useStore((s) => s.live[agent.id]);
  const sendKey = useStore((s) => s.settings.sendKey);
  const facts = useFacts(agent);
  const eng = engines.find((e) => e.id === agent.engine);
  const modelName = eng?.models.find((m) => m.id === agent.model)?.name.replace(/\s*\(.*\)/, '') || agent.model.split('/').pop() || agent.model;
  const model = /^predefinido/i.test(modelName) ? 'Padrão' : modelName;
  const mode = MODES.find((m) => m.id === agent.approvals) || MODES[0];
  const effort = EFFORTS.find((e) => e.id === agent.effort) || EFFORTS[1];
  const close = () => setMenu(null);
  const toggle = (m: NonNullable<typeof menu>) => setMenu((c) => (c === m ? null : m));
  const patch = (p: Partial<Agent>) => api('PATCH', `/api/agents/${agent.id}`, p).catch((e) => setErr((e as Error).message));

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(220, el.scrollHeight) + 'px';
  }, [text]);
  useEffect(() => { ta.current?.focus(); }, [agent.id, threadId]);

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
    } catch { setErr('Permite o microfone para poderes ditar.'); }
  };
  const dictate = () => {
    if (listening) { stopDictation(); return; }
    if (transcribing) return;
    setErr(null);
    if (!SR) {
      if (hasKey) void cloudDictate();
      else setErr('Para ditar nesta app, junta uma chave OpenAI ou Groq em Definições → Chaves.');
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
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setErr('Permite o microfone para poderes ditar.');
      else if (e.error === 'network') { if (hasKey) { setErr(null); void cloudDictate(); } else setErr('O reconhecimento de voz não está disponível aqui. Junta uma chave OpenAI ou Groq em Definições → Chaves para ditar.'); }
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setErr(`Ditado: ${e.error}`);
    };
    r.onend = () => { setListening(false); rec.current = null; };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); }
  };
  useEffect(() => () => { rec.current?.abort(); if (media.current?.state === 'recording') media.current.stop(); }, []);

  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    stopDictation();
    setBusy(true); setErr(null);
    try {
      await sendMessage(agent.id, t, files);
      setText(''); setFiles([]);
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

  const ctx = live?.context;
  const frac = ctx && ctx.size ? Math.min(1, ctx.used / ctx.size) : 0;
  const ring = 2 * Math.PI * 8;
  const Item = ({ icon, label, kbd, onClick, sub }: { icon: IconName; label: string; kbd?: string; onClick: () => void; sub?: boolean }) => (
    <button className="pop-item" onClick={onClick}><Icon name={icon} size={16} /><span>{label}</span>{kbd && <kbd>{kbd}</kbd>}{sub && <Icon name="chevron" size={13} />}</button>
  );

  return (
    <div className="composer-wrap">
      {err && <div className="composer-err">{err}</div>}
      <div className={`composer ${listening ? 'listening' : ''}`}>
        {files.length > 0 && (
          <div className="composer-files">
            {files.map((f) => <span key={f} className="chip">{f.split(/[\\/]/).pop()}<button onClick={() => setFiles((x) => x.filter((y) => y !== f))} aria-label="Remover"><Icon name="x" size={11} /></button></span>)}
          </div>
        )}
        <textarea
          ref={ta}
          rows={1}
          value={text}
          placeholder={listening ? 'A ouvir…' : transcribing ? 'A transcrever…' : running ? `Escreve para ${agent.name} — fica na fila…` : `Responde a ${agent.name}…`}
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
            <button className={`cb-btn round ${menu === 'plus' || menu === 'cmd' ? 'on' : ''}`} title="Adicionar" aria-label="Adicionar" onClick={() => toggle('plus')}><Icon name="plus" size={18} stroke={1.9} /></button>
            <Pop open={menu === 'plus'} onClose={close}>
              <Item icon="attach" label="Adicionar ficheiros ou fotos" kbd="Ctrl+U" onClick={() => void addFiles()} />
              <Item icon="folder" label="Adicionar pasta" onClick={() => void addFolder()} />
              <Item icon="code" label="Comandos rápidos" sub onClick={() => setMenu('cmd')} />
              <Item icon="sliders" label="Conectores e apps" onClick={() => { close(); setUi({ panel: 'apps', stage: null }); }} />
              <Item icon="sparkle" label="Adicionar skills" onClick={() => { close(); setUi({ panel: 'apps', stage: null }); }} />
            </Pop>
            <Pop open={menu === 'cmd'} onClose={close}>
              <button className="pop-back" onClick={() => setMenu('plus')}><Icon name="back" size={13} /> Comandos rápidos</button>
              {COMMANDS.map((c) => (
                <button key={c.cmd} className="pop-item" onClick={() => { setText((t) => (t ? t + ' ' : '') + c.text); close(); ta.current?.focus(); }}>
                  <code>{c.cmd}</code><span>{c.desc}</span>
                </button>
              ))}
            </Pop>
          </div>

          <div className="pop-host mic-host">
            <button className={`cb-btn round mic ${listening ? 'on' : ''}`} title={listening ? 'Parar de ditar' : transcribing ? 'A transcrever…' : 'Ditar'} aria-label="Ditar" onClick={dictate}>
              {listening ? <span className="wave"><i /><i /><i /><i /></span> : transcribing ? <span className="spin" /> : <Icon name="mic" size={17} />}
            </button>
            <button className="cb-btn tiny" title="Língua do ditado" aria-label="Língua do ditado" onClick={() => toggle('lang')}><Icon name="chevDown" size={12} stroke={2} /></button>
            <Pop open={menu === 'lang'} onClose={close}>
              <div className="pop-title">Língua do ditado</div>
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
              <div className="pop-title">Modo</div>
              {MODES.map((m, i) => (
                <button key={m.id} className={`pop-item two ${m.id === mode.id ? 'cur' : ''}`} onClick={() => { void patch({ approvals: m.id }); close(); }}>
                  <span><b>{m.name}</b><i>{m.desc}</i></span>{m.id === mode.id && <Icon name="check" size={15} />}<kbd>{i + 1}</kbd>
                </button>
              ))}
            </Pop>
          </div>

          <span className="grow" />

          <div className="pop-host">
            <button className={`cb-btn txt mono ${menu === 'model' ? 'on' : ''}`} onClick={() => toggle('model')} title={model}><Icon name="sparkle" size={15} className="cb-ico" /><span className="cb-txt">{model}</span></button>
            <Pop open={menu === 'model'} onClose={close} align="right">
              <div className="pop-title">{eng?.name || agent.engine}</div>
              {(eng?.models || []).slice(0, 12).map((m, i) => (
                <button key={m.id} className="pop-item" onClick={() => { void patch({ model: m.id }); close(); }}>
                  <span>{m.name.replace(/\s*\(.*\)/, '')}</span>{m.id === agent.model ? <Icon name="check" size={14} /> : <kbd>{i + 1}</kbd>}
                </button>
              ))}
              <div className="pop-sep" />
              <Item icon="sparkle" label="Mudar de engine…" sub onClick={() => { close(); setUi({ panel: 'engine', stage: null }); }} />
            </Pop>
          </div>

          <div className="pop-host">
            <button className={`cb-btn txt ${menu === 'effort' ? 'on' : ''}`} onClick={() => toggle('effort')} title={`Esforço: ${effort.name}`}><Icon name="gauge" size={15} className="cb-ico" /><span className="cb-txt">{effort.name}</span></button>
            <Pop open={menu === 'effort'} onClose={close} align="right" className="effort">
              <div className="eff-head"><span>Esforço</span><b>{effort.name}</b></div>
              <div className="eff-track">
                <input type="range" min={0} max={EFFORTS.length - 1} step={1} value={EFFORTS.findIndex((e) => e.id === effort.id)} onChange={(e) => void patch({ effort: EFFORTS[Number(e.target.value)].id })} aria-label="Esforço" />
                <div className="eff-dots">{EFFORTS.map((e, i) => <i key={e.id} className={i <= EFFORTS.findIndex((x) => x.id === effort.id) ? 'on' : ''} />)}</div>
              </div>
              <div className="eff-ends"><span>Mais rápido</span><span>Mais inteligente</span></div>
              {effort.id === 'medium' && <div className="eff-rec">Recomendado</div>}
            </Pop>
          </div>

          <div className="pop-host">
            <button className={`cb-btn round ctx ${menu === 'ctx' ? 'on' : ''}`} title="Contexto e uso" aria-label="Contexto e uso" onClick={() => toggle('ctx')}>
              <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                <circle cx="11" cy="11" r="8" fill="none" stroke="var(--c-line-strong)" strokeWidth="2.2" />
                <circle cx="11" cy="11" r="8" fill="none" stroke={frac > 0.85 ? 'var(--c-amber)' : 'var(--c-mint)'} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={`${ring * frac} ${ring}`} transform="rotate(-90 11 11)" style={{ transition: 'stroke-dasharray .6s cubic-bezier(.2,.8,.2,1)' }} />
              </svg>
            </button>
            <Pop open={menu === 'ctx'} onClose={close} align="right" className="ctx-pop">
              <div className="ctx-row"><span>Janela de contexto</span><b>{ctx ? `${fmt(ctx.used)} / ${fmt(ctx.size)} (${Math.round(frac * 100)}%)` : 'ainda sem conversa'}</b></div>
              <div className="ctx-bar"><i style={{ width: `${Math.max(frac * 100, ctx ? 1.5 : 0)}%` }} /></div>
              <div className="pop-sep" />
              <div className="ctx-title">Uso de {agent.name} · esta semana</div>
              <div className="ctx-row"><span>Respostas</span><b>{facts.weekTurns ?? '—'}</b></div>
              <div className="ctx-row"><span>Tokens</span><b>{facts.weekTokens !== undefined ? fmt(facts.weekTokens) : '—'}</b></div>
              {!!facts.weekCost && <div className="ctx-row"><span>Custo estimado</span><b>${facts.weekCost.toFixed(2)}</b></div>}
              {ctx?.costUsd ? <div className="ctx-row"><span>Esta conversa</span><b>${ctx.costUsd.toFixed(3)}</b></div> : null}
              <div className="pop-sep" />
              <button className="btn sm" onClick={() => { close(); setUi({ panel: 'activity', stage: null }); }}>Ver detalhe</button>
            </Pop>
          </div>

          {running && <button className="stop-btn" title="Parar" onClick={() => threadId && void api('POST', `/api/threads/${threadId}/stop`)}><Icon name="stop" size={12} stroke={2.4} /></button>}
          <button className="send-btn" disabled={!text.trim() || busy} onClick={() => void submit()} aria-label="Enviar"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
        </div>
      </div>
    </div>
  );
}

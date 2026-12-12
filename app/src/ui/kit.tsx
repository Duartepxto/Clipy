// O kit dos painéis: uma só gramática para todos os sistemas, na coluna ou ao lado.
// Voltar → ícone, rótulo em mono e o valor atual em grande → uma linha → secções
// com rótulos em mono, linhas chave/valor, mosaicos, pílulas e interruptores.
// Cinzentos neutros; a cor é só a do agente (o ícone do cabeçalho e o que está escolhido).
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';
import { Face } from './Face.tsx';
import type { FaceState } from '../../../shared/types.ts';
import { LIVE_PANELS, setUi, useStore } from '../store.ts';

const Embedded = createContext(false);

export interface PanelProps {
  icon: IconName;
  kicker: string;
  title: ReactNode;
  desc?: ReactNode;
  /** botões à direita, na linha de cima */
  actions?: ReactNode;
  tabs?: { id: string; label: string; render: () => ReactNode }[];
  children?: ReactNode;
  /** o corpo ocupa a altura toda sem padding (editor, ficheiros, telemóvel) */
  fill?: boolean;
  /** ligação de voltar própria (ex.: definições → mapa) */
  back?: { label: string; onClick: () => void };
  /** o × fecha isto em vez do painel */
  onClose?: () => void;
}

export function Panel({ icon, kicker, title, desc, actions, tabs, children, fill, back, onClose }: PanelProps) {
  const embedded = useContext(Embedded);
  const panel = useStore((s) => s.ui.panel);
  const [tab, setTab] = useState(tabs?.[0]?.id);
  if (embedded) {
    return (
      <div className={`kp-embed ${fill ? 'fill' : ''}`}>
        {(actions || desc) && <div className="kp-bar">{desc && <p className="kp-desc">{desc}</p>}<span className="grow" />{actions}</div>}
        <div className={`kp-body ${fill ? 'fill' : ''}`}>{children}</div>
      </div>
    );
  }
  const live = !!panel && LIVE_PANELS.has(panel);
  const cur = tabs?.find((t) => t.id === tab) || tabs?.[0];
  return (
    <section className={`panel kp ${fill ? 'fill' : ''}`}>
      {/* as abas do agente e a barra lateral já levam de volta; aqui só ferramentas vivas e quem pede "voltar" */}
      {(live || back || onClose || actions) && <div className="kp-top">
        {live && <LiveWho />}
        {back && <button className="kp-back" onClick={back.onClick}><Icon name="back" size={13} />{back.label}</button>}
        <span className="grow" />
        {actions}
        {(live || onClose) && <button className="icon-btn" onClick={onClose || (() => setUi({ panel: null }))} aria-label="Close" title="Close (Esc)"><Icon name="x" size={15} /></button>}
      </div>}
      <header className="kp-head">
        <span className="kp-ic"><Icon name={icon} size={20} /></span>
        <div className="kp-ttl"><span className="kp-kick">{kicker}</span><h2>{title}</h2></div>
      </header>
      {desc && <p className="kp-desc">{desc}</p>}
      {tabs && tabs.length > 1 && (
        <div className="kp-tabs" role="tablist">
          {tabs.map((t) => <button key={t.id} role="tab" aria-selected={t.id === cur?.id} className={t.id === cur?.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </div>
      )}
      {cur ? (
        <Embedded.Provider value={true}><div className="kp-tabbody" key={cur.id}>{cur.render()}</div></Embedded.Provider>
      ) : (
        <div className={`kp-body ${fill ? 'fill' : ''}`}>{children}</div>
      )}
    </section>
  );
}

/** Uma secção: rótulo em mono por cima. */
export function Sec({ label, aside, children }: { label?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="kp-sec">
      {(label || aside) && <div className="kp-sec-h">{label && <span>{label}</span>}<span className="grow" />{aside}</div>}
      {children}
    </div>
  );
}

/** Linhas chave/valor separadas por filetes. */
export function Rows({ children }: { children: ReactNode }) { return <div className="kp-rows">{children}</div>; }
export function Row({ label, hint, children, onClick }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; onClick?: () => void }) {
  const inner = <><span className="kp-row-l"><b>{label}</b>{hint && <em>{hint}</em>}</span><span className="kp-row-v">{children}</span></>;
  return onClick ? <button className="kp-row link" onClick={onClick}>{inner}<Icon name="chevron" size={13} /></button> : <div className="kp-row">{inner}</div>;
}

/** Interruptor numa linha. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>;
}
export function Toggle({ label, hint, on, onChange }: { label: ReactNode; hint?: ReactNode; on: boolean; onChange: (v: boolean) => void }) {
  return <Row label={label} hint={hint}><Switch on={on} onChange={onChange} /></Row>;
}

/** Escolha entre poucas opções grandes, com ícone. */
export function Tiles<T extends string>({ value, options, onChange, cols }: { value: T; options: { id: T; label: string; icon?: IconName; sub?: string; tone?: 'danger' }[]; onChange: (v: T) => void; cols?: number }) {
  return (
    <div className="kp-tiles" style={{ gridTemplateColumns: `repeat(${cols || Math.min(3, options.length)}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.id} className={`kp-tile ${value === o.id ? 'on' : ''} ${o.tone || ''}`} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.icon && <Icon name={o.icon} size={18} />}
          <b>{o.label}</b>
          {o.sub && <span>{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

/** Escolha entre níveis, em pílulas. */
export function Pills<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="kp-pills">
      {options.map((o) => <button key={o.id} className={value === o.id ? 'on' : ''} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

/** Campo com rótulo por cima. */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="kp-field"><span>{label}</span>{children}{hint && <em>{hint}</em>}</label>;
}

/** Linha de lista: ícone, título, meta e o que ficar à direita. */
export function Item({ icon, title, meta, right, onClick, tone }: { icon?: ReactNode; title: ReactNode; meta?: ReactNode; right?: ReactNode; onClick?: () => void; tone?: 'bad' | 'warn' | 'good' }) {
  const inner = <>{icon && <span className="kp-item-ic">{icon}</span>}<span className="kp-item-t"><b>{title}</b>{meta && <em>{meta}</em>}</span>{right && <span className="kp-item-r">{right}</span>}</>;
  return onClick ? <button className={`kp-item ${tone || ''}`} onClick={onClick}>{inner}</button> : <div className={`kp-item ${tone || ''}`}>{inner}</div>;
}

export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="kp-empty"><Icon name={icon} size={22} /><p>{children}</p></div>;
}

/** Confirmação na linha, com a opção segura primeiro. */
export function Confirm({ text, yes, onYes, onNo }: { text: ReactNode; yes: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="kp-confirm">
      <p>{text}</p>
      <div><button className="btn sm" onClick={onNo}>Cancel</button><button className="btn sm danger" onClick={onYes}>{yes}</button></div>
    </div>
  );
}

const STATE_TEXT: Record<FaceState, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped with an error' };
/** O agente no canto de uma ferramenta viva: a mesma cara, pequena, com o estado em que está. */
function LiveWho() {
  const agent = useStore((s) => s.agents.find((a) => a.id === s.ui.focus));
  const live = useStore((s) => (s.ui.focus ? s.live[s.ui.focus] : undefined));
  if (!agent) return null;
  const st: FaceState = live?.state || 'idle';
  return (
    <button className={`kp-who ${st}`} onClick={() => setUi({ panel: null })} title="Back to the agent">
      <Face id={agent.id} shape={agent.shape} color={agent.color} size={34} state={st} />
      <span><b style={{ color: agent.color }}>{agent.name}</b><em>{live?.label || STATE_TEXT[st]}</em></span>
    </button>
  );
}

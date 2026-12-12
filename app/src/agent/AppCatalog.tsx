// Apps prontas a ligar a um agente: escolhes, preenches 2–3 campos e fica. Correm no teu
// computador (npx), com as tuas credenciais guardadas só aqui (nunca vão para o telemóvel).
import { useState } from 'react';
import type { McpServer } from '../../../shared/types.ts';
import { CATALOG, offerReady, offerServer, type AppOffer } from '../../../shared/apps.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Field } from '../ui/kit.tsx';
import { useStore } from '../store.ts';

export { CATALOG };

/** O formulário de uma app: fornecedor, campos e o botão de ligar. Serve o catálogo e os cartões do chat. */
export function OfferForm({ offer, onAdd, onBack, addLabel }: { offer: AppOffer; onAdd: (s: McpServer) => Promise<boolean>; onBack?: () => void; addLabel?: string }) {
  const platform = useStore((s) => s.host.platform);
  const first = offer.presets?.[0];
  const [preset, setPreset] = useState(first?.id || '');
  const [values, setValues] = useState<Record<string, string>>({ ...(first?.values || {}) });
  const [busy, setBusy] = useState(false);
  const chosen = offer.presets?.find((p) => p.id === preset);
  const hidden = (key: string) => !!chosen?.values[key];
  const add = async () => {
    setBusy(true);
    try { await onAdd(offerServer(offer, values, platform)); } finally { setBusy(false); }
  };
  return (
    <div className="cat-form">
      <div className="cat-form-h">
        <span className="cat-ic"><Icon name={(offer.icon as IconName) || 'grid'} size={16} /></span><b>{offer.name}</b><span className="grow" />
        {onBack && <button className="btn sm ghost" onClick={onBack}>Back</button>}
      </div>
      {offer.presets && (
        <div className="cat-presets" role="radiogroup" aria-label="Provider">
          {offer.presets.map((p) => (
            <button key={p.id} role="radio" aria-checked={preset === p.id} className={preset === p.id ? 'on' : ''} onClick={() => { setPreset(p.id); setValues((v) => ({ ...v, ...p.values })); }}>{p.label}</button>
          ))}
        </div>
      )}
      {offer.fields.filter((f) => !hidden(f.key)).map((f) => (
        <Field key={f.key} label={f.optional ? `${f.label} (optional)` : f.label} hint={f.hint}>
          <input type={f.secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} placeholder={f.placeholder} value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
        </Field>
      ))}
      {offer.note && <p className="kp-note">{offer.note}</p>}
      <div className="kp-actions"><button className="btn sm primary" disabled={!offerReady(offer, values) || busy} onClick={() => void add()}>{busy ? 'Adding…' : addLabel || `Add ${offer.name}`}</button></div>
    </div>
  );
}

export function AppCatalog({ taken, onAdd, onCustom }: { taken: string[]; onAdd: (s: McpServer) => Promise<boolean>; onCustom: () => void }) {
  const [open, setOpen] = useState<AppOffer | null>(null);
  if (open) return <OfferForm offer={open} onBack={() => setOpen(null)} onAdd={async (srv) => { const ok = await onAdd(srv); if (ok) setOpen(null); return ok; }} />;
  return (
    <div className="cat">
      {CATALOG.map((app) => {
        const has = taken.includes(app.id);
        return (
          <button key={app.id} className="cat-card" disabled={has} onClick={() => setOpen(app)}>
            <span className="cat-ic"><Icon name={(app.icon as IconName) || 'grid'} size={16} /></span>
            <span className="cat-tx"><b>{app.name}</b><span>{has ? 'Added' : app.blurb}</span></span>
            {!has && <Icon name="plus" size={14} />}
          </button>
        );
      })}
      <button className="cat-card" onClick={onCustom}>
        <span className="cat-ic"><Icon name="terminal" size={16} /></span>
        <span className="cat-tx"><b>Custom app</b><span>Any MCP server: a command or an address.</span></span>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}

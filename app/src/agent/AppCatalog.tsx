// Apps prontas a ligar a um agente: escolhes, preenches 2–3 campos e fica. Correm no teu
// computador (npx), com as tuas credenciais guardadas só aqui (nunca vão para o telemóvel).
import { useState } from 'react';
import type { McpServer } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Field } from '../ui/kit.tsx';
import { useStore } from '../store.ts';

interface Preset { id: string; label: string; values: Record<string, string> }
interface FieldDef { key: string; label: string; placeholder?: string; secret?: boolean; hint?: string }
interface CatalogApp {
  id: string; name: string; icon: IconName; blurb: string; pkg: string;
  presets?: Preset[]; fields: FieldDef[]; note?: string;
  env: (v: Record<string, string>) => Record<string, string>;
}

export const CATALOG: CatalogApp[] = [
  {
    id: 'email', name: 'Email', icon: 'mail', pkg: 'mcp-mail-server',
    blurb: 'Read, search, sort and reply to email (IMAP/SMTP).',
    presets: [
      { id: 'gmail', label: 'Gmail', values: { imap: 'imap.gmail.com', smtp: 'smtp.gmail.com' } },
      { id: 'icloud', label: 'iCloud', values: { imap: 'imap.mail.me.com', smtp: 'smtp.mail.me.com' } },
      { id: 'yahoo', label: 'Yahoo', values: { imap: 'imap.mail.yahoo.com', smtp: 'smtp.mail.yahoo.com' } },
      { id: 'fastmail', label: 'Fastmail', values: { imap: 'imap.fastmail.com', smtp: 'smtp.fastmail.com' } },
      { id: 'other', label: 'Other', values: { imap: '', smtp: '' } },
    ],
    fields: [
      { key: 'user', label: 'Email address', placeholder: 'ana@example.com' },
      { key: 'pass', label: 'App password', secret: true, hint: 'Not your normal password: make an app password in your account’s security settings (Gmail: myaccount.google.com/apppasswords).' },
      { key: 'imap', label: 'Incoming server (IMAP)', placeholder: 'imap.example.com' },
      { key: 'smtp', label: 'Outgoing server (SMTP)', placeholder: 'smtp.example.com' },
    ],
    env: (v) => ({ IMAP_HOST: v.imap, IMAP_PORT: '993', IMAP_SECURE: 'true', SMTP_HOST: v.smtp, SMTP_PORT: '465', SMTP_SECURE: 'true', EMAIL_USER: v.user, EMAIL_ADDRESS: v.user, EMAIL_PASS: v.pass }),
    note: 'Sending email still asks you first, unless the agent is on Auto.',
  },
  {
    id: 'calendar', name: 'Calendar', icon: 'calendar', pkg: 'caldav-mcp',
    blurb: 'See and add events and tasks (CalDAV: iCloud, Fastmail, Nextcloud…).',
    presets: [
      { id: 'icloud', label: 'iCloud', values: { url: 'https://caldav.icloud.com' } },
      { id: 'fastmail', label: 'Fastmail', values: { url: 'https://caldav.fastmail.com/dav/' } },
      { id: 'other', label: 'Other', values: { url: '' } },
    ],
    fields: [
      { key: 'user', label: 'Username', placeholder: 'ana@example.com' },
      { key: 'pass', label: 'App password', secret: true },
      { key: 'url', label: 'Calendar address (CalDAV)', placeholder: 'https://cal.example.com/dav' },
    ],
    env: (v) => ({ CALDAV_BASE_URL: v.url, CALDAV_USERNAME: v.user, CALDAV_PASSWORD: v.pass }),
    note: 'Google Calendar doesn’t offer app-password CalDAV; share it to iCloud or Fastmail, or add Google’s own connector as a custom app.',
  },
];

/** O comando para correr um pacote npx (no Windows, através do cmd). */
export function npxServer(name: string, pkg: string, env: Record<string, string>, platform: string): McpServer {
  return platform === 'win32'
    ? { name, type: 'stdio', command: 'cmd', args: ['/c', 'npx', '-y', pkg], env }
    : { name, type: 'stdio', command: 'npx', args: ['-y', pkg], env };
}

export function AppCatalog({ taken, onAdd, onCustom }: { taken: string[]; onAdd: (s: McpServer) => Promise<boolean>; onCustom: () => void }) {
  const platform = useStore((s) => s.host.platform);
  const [open, setOpen] = useState<CatalogApp | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [preset, setPreset] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = (app: CatalogApp) => {
    const first = app.presets?.[0];
    setOpen(app); setPreset(first?.id || ''); setValues({ ...(first?.values || {}) });
  };
  if (open) {
    const ready = open.fields.every((f) => (values[f.key] || '').trim());
    const add = async () => {
      setBusy(true);
      const clean = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
      if (await onAdd(npxServer(open.id, open.pkg, open.env(clean), platform))) setOpen(null);
      setBusy(false);
    };
    return (
      <div className="cat-form">
        <div className="cat-form-h"><span className="cat-ic"><Icon name={open.icon} size={16} /></span><b>{open.name}</b><span className="grow" /><button className="btn sm ghost" onClick={() => setOpen(null)}>Back</button></div>
        {open.presets && (
          <div className="cat-presets" role="radiogroup" aria-label="Provider">
            {open.presets.map((p) => (
              <button key={p.id} role="radio" aria-checked={preset === p.id} className={preset === p.id ? 'on' : ''} onClick={() => { setPreset(p.id); setValues((v) => ({ ...v, ...p.values })); }}>{p.label}</button>
            ))}
          </div>
        )}
        {open.fields.filter((f) => !(open.presets && preset !== 'other' && (f.key === 'imap' || f.key === 'smtp' || f.key === 'url'))).map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            <input type={f.secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} placeholder={f.placeholder} value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
          </Field>
        ))}
        {open.note && <p className="kp-note">{open.note}</p>}
        <div className="kp-actions"><button className="btn sm primary" disabled={!ready || busy} onClick={() => void add()}>{busy ? 'Adding…' : `Add ${open.name}`}</button></div>
      </div>
    );
  }
  return (
    <div className="cat">
      {CATALOG.map((app) => {
        const has = taken.includes(app.id);
        return (
          <button key={app.id} className="cat-card" disabled={has} onClick={() => pick(app)}>
            <span className="cat-ic"><Icon name={app.icon} size={16} /></span>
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

// Apps (servidores MCP) que um agente pode ganhar: o catálogo do Clipy e o que vem do registo
// oficial de MCP. Uma "oferta" descreve a app e os campos que tu preenches; os valores (passwords,
// chaves) só existem no teu computador e nunca passam pelo agente.
import type { McpServer } from './types.ts';

export interface AppField { key: string; label: string; placeholder?: string; secret?: boolean; hint?: string; optional?: boolean }
export interface AppPreset { id: string; label: string; values: Record<string, string> }

/** Uma app pronta a ligar: como corre e que campos pede. Os textos {campo} são trocados pelos valores. */
export interface AppOffer {
  source: 'catalog' | 'registry' | 'custom';
  id: string;
  name: string;
  blurb: string;
  icon?: string;
  website?: string;
  run: { type: 'npx'; pkg: string; env: Record<string, string> } | { type: 'uvx'; pkg: string; env: Record<string, string> } | { type: 'http'; url: string; headers: Record<string, string> };
  fields: AppField[];
  presets?: AppPreset[];
  note?: string;
}

export const CATALOG: AppOffer[] = [
  {
    source: 'catalog', id: 'email', name: 'Email', icon: 'mail',
    blurb: 'Read, search, sort and reply to email (IMAP/SMTP).',
    run: { type: 'npx', pkg: 'mcp-mail-server', env: { IMAP_HOST: '{imap}', IMAP_PORT: '993', IMAP_SECURE: 'true', SMTP_HOST: '{smtp}', SMTP_PORT: '465', SMTP_SECURE: 'true', EMAIL_USER: '{user}', EMAIL_ADDRESS: '{user}', EMAIL_PASS: '{pass}' } },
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
    note: 'Sending email still asks you first, unless the agent is on Auto.',
  },
  {
    source: 'catalog', id: 'calendar', name: 'Calendar', icon: 'calendar',
    blurb: 'See and add events and tasks (CalDAV: iCloud, Fastmail, Nextcloud…).',
    run: { type: 'npx', pkg: 'caldav-mcp', env: { CALDAV_BASE_URL: '{url}', CALDAV_USERNAME: '{user}', CALDAV_PASSWORD: '{pass}' } },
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
    note: 'Google Calendar doesn’t offer app-password CalDAV; share it to iCloud or Fastmail, or add Google’s own connector as a custom app.',
  },
  {
    source: 'catalog', id: 'github', name: 'GitHub', icon: 'code', website: 'https://github.com/github/github-mcp-server',
    blurb: 'Repositories, issues, pull requests and Actions (GitHub’s official server).',
    run: { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer {token}' } },
    fields: [{ key: 'token', label: 'Personal access token', secret: true, hint: 'github.com → Settings → Developer settings → Personal access tokens. Give it only the repositories and permissions the agent needs.' }],
  },
  {
    source: 'catalog', id: 'notion', name: 'Notion', icon: 'file', website: 'https://github.com/makenotion/notion-mcp-server',
    blurb: 'Search, read and edit pages and databases (Notion’s official server).',
    run: { type: 'npx', pkg: '@notionhq/notion-mcp-server', env: { NOTION_TOKEN: '{token}' } },
    fields: [{ key: 'token', label: 'Integration secret', secret: true, hint: 'notion.so/profile/integrations → New integration, then share the pages it may use with that integration.' }],
  },
  {
    source: 'catalog', id: 'web-search', name: 'Web search', icon: 'search', website: 'https://brave.com/search/api/',
    blurb: 'Search the web and news with Brave Search (free plan available).',
    run: { type: 'npx', pkg: '@brave/brave-search-mcp-server', env: { BRAVE_API_KEY: '{key}' } },
    fields: [{ key: 'key', label: 'Brave Search API key', secret: true, hint: 'brave.com/search/api → get a free key.' }],
  },
];

const fill = (tpl: Record<string, string>, v: Record<string, string>) =>
  Object.fromEntries(Object.entries(tpl).map(([k, t]) => [k, t.replace(/\{([\w.-]+)\}/g, (_m, f: string) => (v[f] ?? '').trim())]).filter(([, x]) => x !== ''));

/** Os campos obrigatórios estão todos preenchidos? */
export function offerReady(o: AppOffer, v: Record<string, string>) {
  return o.fields.every((f) => f.optional || (v[f.key] || '').trim());
}

/** O servidor MCP de uma oferta com os teus valores (no Windows, npx e uvx correm através do cmd). */
export function offerServer(o: AppOffer, v: Record<string, string>, platform: string, name = o.id): McpServer {
  if (o.run.type === 'http') return { name, type: 'http', url: o.run.url, headers: fill(o.run.headers, v) };
  const tool = o.run.type;
  const args = tool === 'npx' ? ['-y', o.run.pkg] : [o.run.pkg];
  const env = fill(o.run.env, v);
  return platform === 'win32' ? { name, type: 'stdio', command: 'cmd', args: ['/c', tool, ...args], env } : { name, type: 'stdio', command: tool, args, env };
}

/** Um nome curto e seguro para a app (vira o prefixo das ferramentas). */
export function appSlug(name: string) {
  return name.toLowerCase().replace(/^.*\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'app';
}

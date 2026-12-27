// A biblioteca de apps que os agentes podem procurar: primeiro o catálogo do Clipy, depois o
// registo oficial de MCP (registry.modelcontextprotocol.io). Cada resultado vira uma "oferta"
// que o utilizador vê num cartão antes de ligar; o agente nunca vê passwords nem chaves.
import { appSlug, CATALOG, type AppField, type AppOffer } from '../../shared/apps.ts';

const REGISTRY = 'https://registry.modelcontextprotocol.io/v0/servers';

interface RegVar { description?: string; isRequired?: boolean; isSecret?: boolean; default?: string; value?: string; variables?: Record<string, RegVar>; name?: string }
interface RegServer {
  name: string; title?: string; description?: string; websiteUrl?: string; repository?: { url?: string };
  packages?: { registryType?: string; registry_name?: string; identifier?: string; name?: string; version?: string; environmentVariables?: (RegVar & { name: string })[]; transport?: { type?: string } }[];
  remotes?: { type?: string; url?: string; headers?: (RegVar & { name: string })[] }[];
}

async function registry(search: string, limit = 12): Promise<RegServer[]> {
  const url = `${REGISTRY}?search=${encodeURIComponent(search)}&limit=${limit}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`MCP registry answered ${r.status}`);
  const j = (await r.json()) as { servers?: { server?: RegServer; _meta?: Record<string, { isLatest?: boolean; status?: string }> }[] };
  return (j.servers || [])
    .filter((x) => x.server?.name && Object.values(x._meta || {}).every((m) => m?.isLatest !== false && m?.status !== 'deleted'))
    .map((x) => x.server!);
}

const label = (key: string) => key.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Um servidor do registo como oferta: um pacote npm/pypi (corre aqui) ou um endereço remoto. */
export function regOffer(s: RegServer): AppOffer | null {
  const base = { source: 'registry' as const, id: s.name, name: s.title || appSlug(s.name), blurb: (s.description || '').slice(0, 240), website: s.websiteUrl || s.repository?.url };
  const pkg = (s.packages || []).find((p) => /^(npm|pypi)$/.test(p.registryType || p.registry_name || '') && (p.transport?.type || 'stdio') === 'stdio');
  if (pkg) {
    const vars = pkg.environmentVariables || [];
    const fields: AppField[] = vars.map((v) => ({ key: v.name, label: label(v.name), hint: v.description?.slice(0, 200), secret: !!v.isSecret, optional: !v.isRequired, placeholder: v.default }));
    const env = Object.fromEntries(vars.map((v) => [v.name, `{${v.name}}`]));
    const id = `${pkg.identifier || pkg.name}${pkg.version && pkg.version !== 'latest' ? (pkg.registryType === 'pypi' ? `==${pkg.version}` : `@${pkg.version}`) : ''}`;
    return { ...base, run: (pkg.registryType || pkg.registry_name) === 'pypi' ? { type: 'uvx', pkg: id, env } : { type: 'npx', pkg: id, env }, fields };
  }
  const remote = (s.remotes || []).find((r) => r.url && /streamable-http|sse|http/.test(r.type || ''));
  if (remote) {
    const fields: AppField[] = [];
    const headers: Record<string, string> = {};
    for (const h of remote.headers || []) {
      if (h.variables && h.value) {
        for (const [k, v] of Object.entries(h.variables)) fields.push({ key: k, label: label(k), hint: (v.description || h.description)?.slice(0, 200), secret: !!(v.isSecret ?? h.isSecret), optional: !(v.isRequired ?? h.isRequired) });
        headers[h.name] = h.value;
      } else {
        fields.push({ key: h.name, label: h.name, hint: h.description?.slice(0, 200), secret: !!h.isSecret, optional: !h.isRequired });
        headers[h.name] = `{${h.name}}`;
      }
    }
    return { ...base, run: { type: 'http', url: remote.url!, headers }, fields };
  }
  return null;
}

/** Procura apps: as do catálogo que batem com a pesquisa e depois as do registo. */
export async function findApps(query: string): Promise<{ offers: AppOffer[]; registryError?: string }> {
  const q = query.toLowerCase().trim();
  const words = q.split(/\s+/).filter(Boolean);
  const mine = CATALOG.filter((a) => words.some((w) => `${a.id} ${a.name} ${a.blurb}`.toLowerCase().includes(w)));
  try {
    const score = (o: AppOffer) => {
      const parts = o.id.toLowerCase().split(/[./]/);
      const last = parts[parts.length - 1];
      let n = 0;
      for (const w of words) {
        if (last === w || o.name.toLowerCase() === w) n += 4;
        else if (last.split('-').includes(w)) n += 2;
        if (parts.slice(0, -1).includes(w)) n += 3; // o próprio serviço publica (io.github.github, com.notion)
      }
      return n + (o.blurb ? 1 : 0) - (/demo|warm ?up|trending/i.test(o.blurb) ? 2 : 0);
    };
    const found = (await registry(q, 30)).map(regOffer).filter((o): o is AppOffer => !!o)
      .map((o, i) => ({ o, i, s: score(o) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.o)
      .filter((o, i, all) => all.findIndex((x) => x.name.toLowerCase() === o.name.toLowerCase()) === i);
    return { offers: [...mine, ...found] };
  } catch (e) {
    return { offers: mine, registryError: (e as Error).message };
  }
}

/** A oferta de um id: "email" e "calendar" vêm do catálogo; o resto é o nome no registo. */
export async function offerById(id: string): Promise<AppOffer> {
  const own = CATALOG.find((a) => a.id === id.toLowerCase());
  if (own) return own;
  const hit = (await registry(id, 20)).find((s) => s.name === id);
  const offer = hit && regOffer(hit);
  if (!offer) throw new Error(`No installable app called “${id}”. Use clipy_find_apps first and pass one of its ids.`);
  return offer;
}

/** Uma linha por oferta, para o agente escolher. */
export function describeOffer(o: AppOffer) {
  const how = o.run.type === 'http' ? `remote (${new URL(o.run.url).host})` : `${o.run.type} ${o.run.pkg}`;
  const needs = o.fields.filter((f) => !f.optional).map((f) => f.label);
  return `- id: ${o.id} · ${o.name}${o.source === 'catalog' ? ' (Clipy pick)' : ''} — ${o.blurb || 'no description'} [${how}${needs.length ? `; user fills: ${needs.join(', ')}` : ''}]`;
}

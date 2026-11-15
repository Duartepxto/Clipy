// Servidor MCP (Streamable HTTP, respostas JSON) que dá aos agentes as
// ferramentas do Clipy. Cada conversa recebe o seu próprio token.
import { existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, resolve } from 'node:path';
import type { Artifact, Proposal, ProposedAgent, Shape } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { mimeOf } from './files.ts';
import { addItem, askQuestion, askUser, createThread, resolveToken, send, setLabel, waitTurn } from './runtime.ts';
import { db, findAgent, save } from './store.ts';
import { id, now } from './util.ts';

const SHAPES: Shape[] = ['clip', 'laptop', 'braces', 'lens', 'globe', 'book', 'doc', 'mail'];

interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  centralOnly?: boolean;
  run: (args: any, ctx: { agentId: string; threadId: string }) => Promise<string> | string;
}

const tools: Tool[] = [
  {
    name: 'clipy_show',
    description: 'Mostra algo ao utilizador no mapa do Clipy, ao lado de ti: um ficheiro que fizeste (HTML, imagem, PDF, Markdown, código), um URL, ou o ecrã do computador (screen: true). Usa quando houver algo que valha a pena ver.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Nome curto do que estás a mostrar' },
        path: { type: 'string', description: 'Caminho do ficheiro (absoluto ou relativo à tua pasta)' },
        url: { type: 'string', description: 'URL http(s) a mostrar' },
        screen: { type: 'boolean', description: 'true para mostrar o ecrã do computador ao vivo' },
        note: { type: 'string', description: 'Uma frase a explicar o que é' },
        look: { type: 'boolean', description: 'true para PEDIRES ao utilizador que veja isto agora (aparece-lhe um aviso e abre-se sozinho se estiver contigo). Usa quando precisas mesmo que ele olhe.' },
      },
      required: ['title'],
    },
    run(a, ctx) {
      const agent = findAgent(ctx.agentId)!;
      const art: Artifact = { id: id('a_'), agentId: ctx.agentId, threadId: ctx.threadId, title: String(a.title || 'Sem título').slice(0, 80), note: a.note ? String(a.note).slice(0, 300) : undefined, kind: 'file', createdAt: now() };
      if (a.look) art.look = true;
      if (a.screen) art.kind = 'screen';
      else if (a.url) {
        if (!/^https?:\/\//i.test(a.url)) throw new Error('O URL tem de começar por http:// ou https://');
        art.kind = 'url'; art.url = a.url;
      } else if (a.path) {
        const p = isAbsolute(a.path) ? a.path : resolve(agent.cwd, a.path);
        if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`Não encontrei o ficheiro ${p}`);
        art.path = p; art.mime = mimeOf(p);
      } else throw new Error('Indica path, url ou screen.');
      db.artifacts.push(art);
      save();
      bus.emit({ type: 'artifact', artifact: art });
      addItem(ctx.threadId, { kind: 'artifact', artifactId: art.id });
      return art.look ? `Pedi ao utilizador que veja "${art.title}".` : `Mostrei "${art.title}" ao utilizador.`;
    },
  },
  {
    name: 'clipy_ask_user',
    description: 'Faz uma pergunta ao utilizador com 2 a 5 opções e espera pela resposta dele (aparece no computador e no telemóvel). Usa quando precisas mesmo de uma decisão; não uses para coisas que podes decidir sozinho.',
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' }, description: 'Opções curtas (2 a 5)' } },
      required: ['question', 'options'],
    },
    async run(a, ctx) {
      const options = (Array.isArray(a.options) ? a.options : []).map((o: unknown) => String(o).trim().slice(0, 60)).filter(Boolean).slice(0, 5);
      if (options.length < 2) throw new Error('Dá pelo menos 2 opções.');
      const answerText = await Promise.race([
        askQuestion(ctx.threadId, String(a.question || '').slice(0, 200), options),
        new Promise<string>((ok) => setTimeout(() => ok('(o utilizador ainda não respondeu — continua com a tua melhor opção)'), 20 * 60_000)),
      ]);
      return `O utilizador escolheu: ${answerText}`;
    },
  },
  {
    name: 'clipy_status',
    description: 'Atualiza a etiqueta curta que aparece por baixo de ti no mapa (máx. ~30 caracteres), ex. "a testar · 48/118". String vazia limpa.',
    inputSchema: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'] },
    run(a, ctx) { setLabel(ctx.agentId, String(a.label || '').trim() || null); return 'ok'; },
  },
  {
    name: 'clipy_list_agents',
    description: 'Lista os agentes da equipa: nome, papel, equipa e se estão ocupados.',
    inputSchema: { type: 'object', properties: {} },
    run() {
      return db.agents.map((x) => {
        const t = x.teamId ? db.teams.find((y) => y.id === x.teamId) : null;
        return `${x.name} — ${x.role}${t ? ` (equipa ${t.name}${t.chiefId === x.id ? ', Chief' : ''})` : ''}${x.central ? ' (agente central)' : ''}`;
      }).join('\n');
    },
  },
  {
    name: 'clipy_ask_agent',
    description: 'Pede trabalho a outro agente pelo nome. Por omissão espera pela resposta dele e devolve-a (wait: false para não esperar).',
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string' }, message: { type: 'string' }, wait: { type: 'boolean' } },
      required: ['agent', 'message'],
    },
    async run(a, ctx) {
      const target = db.agents.find((x) => x.name.toLowerCase() === String(a.agent).trim().toLowerCase());
      if (!target) throw new Error(`Não há nenhum agente chamado ${a.agent}. Usa clipy_list_agents.`);
      if (target.id === ctx.agentId) throw new Error('Não podes pedir trabalho a ti próprio.');
      const from = findAgent(ctx.agentId)!;
      if (from.askPeers && !(await askUser(ctx.threadId, `Falar com ${target.name}`, String(a.message)))) return `${db.profile.name || 'O utilizador'} recusou que contactes ${target.name}.`;
      const thread = createThread(target.id, String(a.message), { kind: 'agent', agentId: from.id });
      addItem(ctx.threadId, { kind: 'handoff', fromAgentId: from.id, toAgentId: target.id, text: String(a.message), threadId: thread.id });
      bus.emit({ type: 'handoff', from: from.id, to: target.id, text: String(a.message).slice(0, 80) });
      send(target.id, String(a.message), { threadId: thread.id, from: from.name });
      if (a.wait === false) return `Pedi a ${target.name}. A resposta vai aparecer na conversa dele.`;
      const reply = await waitTurn(thread.id);
      bus.emit({ type: 'handoff', from: target.id, to: from.id, text: reply.replace(/\s+/g, ' ').slice(0, 80) });
      return `${target.name} respondeu:\n\n${reply || '(sem texto)'}`;
    },
  },
  {
    name: 'clipy_propose',
    centralOnly: true,
    description: 'Propõe ao utilizador criar equipas e agentes. Aparece um cartão para aprovar. Formas: clip, laptop, braces, lens, globe, book, doc, mail. Cores sugeridas: #7cf0c8 #7db4ff #ff8a5c #c6e86b #ff8a94 #ffb04d. Engine: claude ou opencode.',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Uma frase a explicar a proposta' },
        teams: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, color: { type: 'string' } }, required: ['name'] } },
        agents: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' }, role: { type: 'string' }, tagline: { type: 'string' }, shape: { type: 'string' }, color: { type: 'string' },
              team: { type: 'string' }, engine: { type: 'string' }, model: { type: 'string' }, instructions: { type: 'string' }, approvals: { type: 'string' },
            },
            required: ['name', 'role'],
          },
        },
      },
      required: ['summary', 'agents'],
    },
    run(a, ctx) {
      const agents: ProposedAgent[] = (a.agents || []).slice(0, 12).map((x: any, i: number) => ({
        name: String(x.name).slice(0, 24), role: String(x.role || '').slice(0, 60), tagline: x.tagline ? String(x.tagline).slice(0, 120) : undefined,
        shape: SHAPES.includes(x.shape) ? x.shape : SHAPES[(i % (SHAPES.length - 1)) + 1],
        color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : ['#7cf0c8', '#7db4ff', '#ff8a5c', '#c6e86b', '#ff8a94'][i % 5],
        team: x.team ? String(x.team) : undefined, engine: x.engine === 'opencode' ? 'opencode' : x.engine === 'claude' ? 'claude' : undefined,
        model: x.model ? String(x.model) : undefined, instructions: x.instructions ? String(x.instructions) : undefined,
        approvals: ['ask', 'edits', 'auto'].includes(x.approvals) ? x.approvals : undefined,
      }));
      const p: Proposal = {
        id: id('p_'), agentId: ctx.agentId, threadId: ctx.threadId, summary: String(a.summary || '').slice(0, 300),
        teams: (a.teams || []).map((t: any, i: number) => ({ name: String(t.name).slice(0, 24), color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : ['#ff8a5c', '#7db4ff', '#c6e86b', '#ff8a94'][i % 4] })),
        agents, status: 'pending', createdAt: now(),
      };
      db.proposals.push(p);
      save();
      bus.emit({ type: 'proposal', proposal: p });
      addItem(ctx.threadId, { kind: 'proposal', proposalId: p.id });
      return 'Proposta mostrada ao utilizador. Ele vai aprovar ou recusar no cartão.';
    },
  },
];

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((ok, fail) => {
    let s = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { s += d; if (s.length > 5_000_000) req.destroy(); });
    req.on('end', () => ok(s));
    req.on('error', fail);
  });
}

export async function handleMcp(req: IncomingMessage, res: ServerResponse) {
  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const ctx = resolveToken(auth);
  if (!ctx) { res.writeHead(401).end(); return; }
  if (req.method === 'GET') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
  if (req.method === 'DELETE') { res.writeHead(200).end(); return; }
  let msg: any;
  try { msg = JSON.parse(await readBody(req)); } catch { res.writeHead(400).end(); return; }
  const central = !!findAgent(ctx.agentId)?.central;
  const handleOne = async (m: any) => {
    if (m.id === undefined || m.id === null) return null; // notificação
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
    switch (m.method) {
      case 'initialize':
        return reply({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'clipy', version: '0.5.4' } });
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: tools.filter((t) => central || !t.centralOnly).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const tool = tools.find((t) => t.name === m.params?.name && (central || !t.centralOnly));
        if (!tool) return { jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'ferramenta desconhecida' } };
        try {
          const text = await tool.run(m.params?.arguments || {}, ctx);
          return reply({ content: [{ type: 'text', text }] });
        } catch (e) {
          return reply({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
        }
      }
      default:
        return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'método não suportado' } };
    }
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(handleOne))).filter(Boolean) : await handleOne(msg);
  if (!out || (Array.isArray(out) && !out.length)) { res.writeHead(202).end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
}

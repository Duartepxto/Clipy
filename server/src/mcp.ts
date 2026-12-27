import { browserToolCall } from './browser.ts';
// Servidor MCP (Streamable HTTP, respostas JSON) que dá aos agentes as
// ferramentas do Clipy. Cada conversa recebe o seu próprio token.
import { existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, resolve } from 'node:path';
import type { Artifact, Proposal, ProposedAgent, Shape } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { isShareablePath, mimeOf } from './files.ts';
import { addItem, allLive, askQuestion, askUser, resolveToken, setLabel } from './runtime.ts';
import { requestPermission } from './babyseat.ts';
import { createRequest, retryThread, whenDone } from './requests.ts';
import { manageTools } from './manage.ts';
import { describeOffer, findApps, offerById } from './app-library.ts';
import { agentTools } from './agent-tools.ts';
import { trimContent, trimResult } from './trim.ts';
import { memoryTools } from './memory.ts';
import { db, findAgent, save } from './store.ts';
import { id, now } from './util.ts';

const SHAPES: Shape[] = ['clip', 'laptop', 'braces', 'lens', 'globe', 'book', 'doc', 'mail'];

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  centralOnly?: boolean;
  run: (args: any, ctx: { agentId: string; threadId: string }) => Promise<string> | string;
}

const tools: Tool[] = [
  {
    name: 'clipy_find_apps',
    description: [
      'Search for apps (MCP servers) that would give you new tools: email, calendar, GitHub, Notion, Slack, databases, maps, and many more.',
      'Searches Clipy’s own picks first, then the official MCP registry. Use it when a task needs a service you have no tool for, then call clipy_add_app with the best id.',
      'Prefer Clipy picks and well-known publishers. Search with one or two plain words (e.g. "gmail", "postgres").',
    ].join(' '),
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'What the app should connect to, in one or two words' } }, required: ['query'] },
    async run(a) {
      const { offers, registryError } = await findApps(String(a.query || '').slice(0, 80));
      if (!offers.length) return `No apps found for “${a.query}”.${registryError ? ` (The MCP registry did not answer: ${registryError}.)` : ' Try another word.'}`;
      return [`Apps for “${a.query}” (${offers.length}):`, ...offers.slice(0, 12).map(describeOffer), registryError ? `(Only Clipy picks: the MCP registry did not answer: ${registryError}.)` : ''].filter(Boolean).join('\n');
    },
  },
  {
    name: 'clipy_add_app',
    description: [
      'Ask the user to connect an app (from clipy_find_apps) to you. A card appears in this conversation where the user fills in the account details or keys and confirms; you never see passwords or keys.',
      'Once they add it you get a message and its tools are available from your next turn: end this turn with one short line saying what they need to fill in.',
      'The central agent can pass agent to add it to another agent.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The app id from clipy_find_apps' }, why: { type: 'string', description: 'One sentence for the user: what you will do with it' }, agent: { type: 'string', description: 'Only for the central agent: the agent who gets the app' } },
      required: ['id', 'why'],
    },
    async run(a, ctx) {
      const me = findAgent(ctx.agentId)!;
      let target = me;
      if (a.agent && String(a.agent).toLowerCase() !== me.name.toLowerCase()) {
        if (!me.central) throw new Error('Only the central agent can add apps to other agents.');
        const other = db.agents.find((x) => x.name.toLowerCase() === String(a.agent).toLowerCase());
        if (!other) throw new Error(`No agent called ${a.agent}.`);
        target = other;
      }
      const offer = await offerById(String(a.id || ''));
      const taken = (target.mcpServers || []).some((s) => s.name === offer.id || s.name === offer.name.toLowerCase());
      if (taken) return `${target.name} already has ${offer.name}. Its tools load in a new turn; if they are missing, ask the user to check Apps.`;
      addItem(ctx.threadId, { kind: 'app', agentId: target.id, offer, why: String(a.why || '').slice(0, 300), status: 'pending' });
      return `A card to connect ${offer.name}${target.id !== me.id ? ` to ${target.name}` : ''} is shown to the user${offer.fields.length ? `; they will fill in: ${offer.fields.filter((f) => !f.optional).map((f) => f.label).join(', ') || 'nothing required'}` : ''}. End your turn now with one short line; you will get a message when it is connected.`;
    },
  },
  {
    name: 'clipy_show',
    description: 'Show the user something on the Clipy map, next to you: a file you made (HTML, image, PDF, Markdown, code), a URL, or the computer screen (screen: true). Use it when there is something worth seeing.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short name for what you are showing' },
        path: { type: 'string', description: 'File path (absolute or relative to your folder)' },
        url: { type: 'string', description: 'http(s) URL to show' },
        screen: { type: 'boolean', description: 'true to show the computer screen live' },
        note: { type: 'string', description: 'One sentence explaining what it is' },
        look: { type: 'boolean', description: 'true to ASK the user to look at this now (they get a notice, and it opens by itself if they are with you). Use it when you really need them to look.' },
      },
      required: ['title'],
    },
    run(a, ctx) {
      const agent = findAgent(ctx.agentId)!;
      const art: Artifact = { id: id('a_'), agentId: ctx.agentId, threadId: ctx.threadId, title: String(a.title || 'Untitled').slice(0, 80), note: a.note ? String(a.note).slice(0, 300) : undefined, kind: 'file', createdAt: now() };
      if (a.look) art.look = true;
      if (a.screen) art.kind = 'screen';
      else if (a.url) {
        if (!/^https?:\/\//i.test(a.url)) throw new Error('The URL must start with http:// or https://');
        art.kind = 'url'; art.url = a.url;
      } else if (a.path) {
        const p = isAbsolute(a.path) ? a.path : resolve(agent.cwd, a.path);
        if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`File not found: ${p}`);
        if (!isShareablePath(p)) throw new Error('That file holds credentials or private app data; it can’t be shown.');
        art.path = p; art.mime = mimeOf(p);
      } else throw new Error('Give path, url or screen.');
      db.artifacts.push(art);
      save();
      bus.emit({ type: 'artifact', artifact: art });
      addItem(ctx.threadId, { kind: 'artifact', artifactId: art.id });
      return art.look ? `Asked the user to look at "${art.title}".` : `Showed "${art.title}" to the user.`;
    },
  },
  {
    name: 'clipy_ask_user',
    description: 'Ask the user a question with 2 to 5 options and wait for the answer (it shows on the computer and the phone). Use it when you really need a decision; don’t use it for things you can decide yourself.',
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' }, description: 'Short options (2 to 5)' } },
      required: ['question', 'options'],
    },
    async run(a, ctx) {
      const options = (Array.isArray(a.options) ? a.options : []).map((o: unknown) => String(o).trim().slice(0, 60)).filter(Boolean).slice(0, 5);
      if (options.length < 2) throw new Error('Give at least 2 options.');
      const answerText = await Promise.race([
        askQuestion(ctx.threadId, String(a.question || '').slice(0, 200), options),
        new Promise<string>((ok) => setTimeout(() => ok('(the user hasn’t answered yet — go ahead with your best option)'), 20 * 60_000)),
      ]);
      return `The user answered: ${answerText}`;
    },
  },
  {
    name: 'clipy_status',
    description: 'Update the short label shown under you on the map (max ~30 characters), e.g. "testing · 48/118". An empty string clears it.',
    inputSchema: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'] },
    run(a, ctx) { setLabel(ctx.agentId, String(a.label || '').trim() || null); return 'ok'; },
  },
  {
    name: 'clipy_list_agents',
    description: 'List the agents: name, role, team and whether they are busy.',
    inputSchema: { type: 'object', properties: {} },
    run() {
      return db.agents.map((x) => {
        const t = x.teamId ? db.teams.find((y) => y.id === x.teamId) : null;
        return `${x.name} — ${x.role}${t ? ` (team ${t.name}${t.chiefId === x.id ? ', Chief' : ''})` : ''}${x.central ? ' (central agent)' : ''}`;
      }).join('\n');
    },
  },
  {
    name: 'clipy_ask_agent',
    description: [
      'Ask another agent (by name) for work or advice. It does NOT block: end your turn after asking — their answer comes back to you automatically, here,',
      'as a new message with what Clipy saw them do. Ask several agents in a row, then end your turn once. Don’t poll, don’t wait, don’t thank them when they finish.',
      'The message is all they see: make it self-contained (goal, files, what “done” means). Do the work yourself when you already have the required tools and context. Delegate a clearly bounded piece when a teammate has distinct expertise or can run it in parallel. Use rework only after the previous request finishes and explain what changed.',
      'wait: true blocks until they answer (up to 20 min) — only for a quick fact you need to continue.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Agent name' },
        message: { type: 'string', description: 'Self-contained brief' },
        done_when: { type: 'string', description: 'What counts as done (e.g. "tests pass and the PR is open"). They report Done: yes | partly | no against it.' },
        rework: { type: 'boolean', description: 'More work on something this agent already finished for this request' },
        wait: { type: 'boolean', description: 'Block until the answer (only for quick facts)' },
      },
      required: ['agent', 'message'],
    },
    async run(a, ctx) {
      const target = db.agents.find((x) => x.name.toLowerCase() === String(a.agent).trim().toLowerCase());
      if (!target) throw new Error(`There is no agent called ${a.agent}. Use clipy_list_agents.`);
      const from = findAgent(ctx.agentId)!;
      const brief = String(a.message || '').trim();
      if (!brief) throw new Error('The message is empty.');
      if (from.askPeers && !(await askUser(ctx.threadId, `Talk to ${target.name}`, brief))) return `${db.profile.name || 'The user'} declined letting you contact ${target.name}.`;
      const { request } = createRequest(from, ctx.threadId, target, brief, { rework: a.rework === true, doneWhen: typeof a.done_when === 'string' ? a.done_when : undefined });
      if (a.wait === true) {
        const done = await whenDone(request.id);
        if (!done) return `${target.name} is still working (${request.id}). Their answer will come back to you here automatically — end your turn.`;
        return `${target.name} ${done.status === 'done' ? 'replied' : 'couldn’t finish'}:

${done.result || '(no text)'}`;
      }
      return `Asked ${target.name} (${request.id}). Their answer comes back to you here automatically. If you have nothing else to do now, end your turn.`;
    },
  },
  {
    name: 'clipy_request_permission',
    description: [
      'Ask permission before spending money, irreversible changes, security changes, production changes or sharing private data. In Auto, perform routine reads, edits, dependency installs, tests, builds and local commits in the assigned project directly.',
      'The central Clipy runtime checks risk and the recorded task. Local reads of an assigned repository can be approved even outside your folder. Sensitive requests need the user’s decision on a card.',
      'If this tool is needed, include each path and the complete command so Clipy can check scope. Wait for the decision.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'What you want to do, in one line (e.g. "Delete the build/ folder")' },
        why: { type: 'string', description: 'Why it is needed for the task' },
        impact: { type: 'string', description: 'What changes and what could go wrong' },
        reversible: { type: 'boolean', description: 'true only if it can be fully undone' },
        local: { type: 'boolean', description: 'true only if it stays on this computer (nothing is sent, published, paid or changed in an account)' },
        in_scope: { type: 'boolean', description: 'Whether it is part of your assigned task. Clipy checks the task and paths independently.' },
        paths: { type: 'array', items: { type: 'string' }, description: 'Files or folders it touches' },
        command: { type: 'string', description: 'The exact command, if it is one' },
      },
      required: ['action', 'why', 'impact', 'reversible', 'local', 'in_scope'],
    },
    async run(a, ctx) {
      if (typeof a.action !== 'string' || !a.action.trim() || typeof a.why !== 'string' || typeof a.impact !== 'string' ||
          (a.command !== undefined && typeof a.command !== 'string') ||
          (a.paths !== undefined && (!Array.isArray(a.paths) || a.paths.some((path: unknown) => typeof path !== 'string')))) {
        throw new Error('Give an action, reason and impact, plus exact paths and command when applicable.');
      }
      const d = await requestPermission(ctx, {
        action: a.action, why: a.why, impact: a.impact,
        reversible: a.reversible === true, local: a.local === true, inScope: a.in_scope === true,
        paths: a.paths, command: a.command,
      });
      if (d.approved) return `APPROVED (${d.by === 'clipy' ? `by Clipy’s rules: ${d.reason}` : 'by the user'}). Go ahead, and only do what you described.`;
      return `NOT APPROVED (${d.reason}). Don’t do it. Continue without it, or tell the user what you need and why.`;
    },
  },
  {
    name: 'clipy_propose',
    centralOnly: true,
    description: 'Propose new teams and agents to the user. A card appears for them to approve. Shapes: clip, laptop, braces, lens, globe, book, doc, mail. Suggested colours: #7cf0c8 #7db4ff #ff8a5c #c6e86b #ff8a94 #ffb04d. Engine: claude, opencode or codex.',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'One sentence explaining the proposal' },
        teams: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, color: { type: 'string' } }, required: ['name'] } },
        agents: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' }, role: { type: 'string' }, tagline: { type: 'string' }, shape: { type: 'string' }, color: { type: 'string' },
              team: { type: 'string' }, engine: { type: 'string' }, model: { type: 'string' }, folder: { type: 'string', description: 'Path of one of the user’s Clipy projects, when the agent is for that project' }, instructions: { type: 'string' },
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
        team: x.team ? String(x.team) : undefined, engine: x.engine === 'codex' || x.engine === 'opencode' || x.engine === 'claude' ? x.engine : undefined,
        folder: db.projects.find((p) => p.path === x.folder)?.path,
        model: x.model ? String(x.model) : undefined, instructions: x.instructions ? String(x.instructions) : undefined,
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
      return 'Proposal shown to the user. They will approve or decline it on the card.';
    },
  },
  {
    name: 'clipy_open_work',
    description: 'See the work going on right now: requests between agents still open (who asked whom, what, for how long) and conversations with an agent working. Use it before handing out new work or when the user asks what is going on.',
    inputSchema: { type: 'object', properties: {} },
    run(_a, ctx) {
      const viewer = findAgent(ctx.agentId);
      const visible = (id: string) => !!viewer && (viewer.central || id === viewer.id || (!!viewer.teamId && findAgent(id)?.teamId === viewer.teamId));
      const name = (id: string) => findAgent(id)?.name || '?';
      const age = (ts: number) => { const m = Math.round((Date.now() - ts) / 60_000); return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`; };
      const reqs = db.requests.filter((r) => r.status === 'running' && visible(r.fromAgentId) && visible(r.toAgentId)).map((r) => `- ${name(r.fromAgentId)} → ${name(r.toAgentId)} (${r.id}, ${age(r.createdAt)}): ${r.brief.replace(/\s+/g, ' ').slice(0, 140)}`);
      const live = allLive();
      const busy = db.agents.filter((a) => visible(a.id) && live[a.id]?.runningThreads.length).map((a) => `- ${a.name}: ${live[a.id].runningThreads.map((t) => `“${db.threads.find((x) => x.id === t)?.title || t}” (${t})`).join(', ')}${live[a.id].state === 'ask' ? ' — waiting for the user' : ''}`);
      return [`Open requests between agents (${reqs.length}):`, ...(reqs.length ? reqs : ['- none']), '', `Agents working now (${busy.length}):`, ...(busy.length ? busy : ['- none'])].join('\n');
    },
  },
  {
    name: 'clipy_retry_thread',
    centralOnly: true,
    description: 'Retry an agent’s conversation that stopped with an error (from an incident report). The agent continues the same conversation with your note. At most 2 retries per conversation.',
    inputSchema: { type: 'object', properties: { thread: { type: 'string', description: 'Conversation id (t_…)' }, note: { type: 'string', description: 'One line: what to do differently, if anything' } }, required: ['thread'] },
    run(a) { return retryThread(String(a.thread || ''), String(a.note || '').slice(0, 400), 'Clipy'); },
  },
  ...agentTools,
  ...manageTools,
  ...memoryTools,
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

export async function handleMcp(req: IncomingMessage, res: ServerResponse, browserOnly = false) {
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
        return reply({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: browserOnly ? 'clipy_browser' : 'clipy', version: '0.10.0' } });
      case 'ping':
        return reply({});
      case 'tools/list':
        if (browserOnly) {
          try { return reply(await browserToolCall(ctx.agentId, 'tools/list', m.params)); }
          catch { return reply({ tools: [] }); }
        }
        return reply({ tools: tools.filter((t) => central || !t.centralOnly).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        if (browserOnly) {
          try { return reply(trimContent(await browserToolCall(ctx.agentId, 'tools/call', m.params))); }
          catch (error) { return reply({ content: [{ type: 'text', text: (error as Error).message }], isError: true }); }
        }
        const tool = tools.find((t) => t.name === m.params?.name && (central || !t.centralOnly));
        if (!tool) return { jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'unknown tool' } };
        try {
          const text = await tool.run(m.params?.arguments || {}, ctx);
          return reply({ content: [{ type: 'text', text: trimResult(text) }] });
        } catch (e) {
          return reply({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
        }
      }
      default:
        return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not supported' } };
    }
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(handleOne))).filter(Boolean) : await handleOne(msg);
  if (!out || (Array.isArray(out) && !out.length)) { res.writeHead(202).end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
}

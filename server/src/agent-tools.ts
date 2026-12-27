// Ferramentas do dia a dia de um projeto: servidores, voltar mais tarde, avisar no telemóvel,
// entrar em sites com uma sessão guardada e guardar uma skill.
import { existsSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { Artifact } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { signIn } from './browser.ts';
import { isShareablePath, mimeOf } from './files.ts';
import { guard } from './guard.ts';
import { loginsFor, markUsed, unlock } from './logins.ts';
import type { Tool } from './mcp.ts';
import { inProject } from './projects.ts';
import { look } from './phone-live.ts';
import { pushAll } from './push.ts';
import { addItem, askUser } from './runtime.ts';
import { defineServer, describeServer, findServer, serverLog, startServerProcess, stopServer } from './servers.ts';
import { saveSkill } from './skills.ts';
import { db, findAgent, findThread, logActivity, save } from './store.ts';
import { id, now } from './util.ts';
import { cancelWake, setWake } from './wakes.ts';

/** A pasta onde esta conversa trabalha: o ramo próprio, se tiver um. */
const folderOf = (ctx: { agentId: string; threadId: string }) => { const w = findThread(ctx.threadId)?.worktree; return w && !w.closed ? w.path : findAgent(ctx.agentId)!.cwd; };
const pings = new Map<string, number[]>();

export const agentTools: Tool[] = [
  {
    name: 'clipy_server',
    description: [
      'Run the project’s dev server (or any long-running command: watcher, database, tunnel) through Clipy. It keeps running after your turn, the user sees it and can open or stop it, and it is never started twice.',
      'Use this instead of running a server in your shell. start waits until it answers and returns its address; use logs to read what it printed.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'start', 'stop', 'restart', 'logs'] },
        server: { type: 'string', description: 'Name or id of a server that already exists' },
        name: { type: 'string', description: 'Short name for a new one, e.g. "web"' },
        command: { type: 'string', description: 'The command line for a new one, e.g. "pnpm dev"' },
        folder: { type: 'string', description: 'Where to run it (default: your folder)' },
        port: { type: 'number', description: 'The port it listens on, if you know it' },
        lines: { type: 'number', description: 'How many log lines (default 80)' },
      },
      required: ['action'],
    },
    async run(a, ctx) {
      const agent = findAgent(ctx.agentId)!;
      const base = folderOf(ctx);
      const mine = db.servers.filter((s) => agent.central || s.agentId === agent.id || inProject({ path: base }, s.cwd) || db.projects.some((p) => inProject(p, base) && inProject(p, s.cwd)));
      const pick = () => mine.find((s) => s.id === a.server || s.name.toLowerCase() === String(a.server ?? a.name ?? '').toLowerCase());
      if (a.action === 'list') return mine.length ? mine.map(describeServer).join('\n') : 'No servers yet.';
      let s = pick();
      if (a.action === 'logs' || a.action === 'stop') {
        if (!s) throw new Error(`There is no server called ${a.server || a.name || '?'}. ${mine.length ? `You have: ${mine.map((x) => x.name).join(', ')}.` : ''}`);
        if (a.action === 'stop') { await stopServer(s); return `Stopped ${s.name}.`; }
        return serverLog(s.id, Math.max(5, Math.min(400, Number(a.lines) || 80))) || '(it hasn’t printed anything)';
      }
      if (a.action !== 'start' && a.action !== 'restart') throw new Error('action must be list, start, stop, restart or logs.');
      const command = String(a.command || s?.command || '').trim();
      if (!command) throw new Error('Give the command to run, e.g. "pnpm dev".');
      const cwd = a.folder ? resolve(base, String(a.folder)) : s?.cwd || base;
      if (!agent.central && !inProject({ path: base }, cwd) && !db.projects.some((p) => inProject(p, base) && inProject(p, cwd))) throw new Error('Run it inside your folder or your project.');
      const known = s && s.command === command && s.cwd === cwd;
      const v = guard({ tool: 'Bash', command, cwd });
      if (v.do === 'never') throw new Error(`Clipy never runs this: ${v.why}.`);
      // um comando que ainda não viste passa por ti, a não ser que o agente trabalhe em Auto
      if (v.do === 'ask' || (!known && agent.approvals !== 'auto')) {
        if (!(await askUser(ctx.threadId, `Start ${a.name || 'a server'}: ${command}`, `${command}\n${cwd}${v.do === 'ask' ? `\nClipy is asking because ${v.why}.` : ''}`, 'clipy_server'))) return 'The user said no. Don’t start it another way.';
      }
      if (a.action === 'restart' && s) await stopServer(s);
      s = defineServer({ name: a.name || s?.name, command, cwd, port: a.port ?? s?.port, agentId: agent.id });
      await startServerProcess(s);
      const tail = serverLog(s.id, 25);
      if (s.status === 'failed' || s.status === 'stopped') return `${s.name} ended right away${s.exitCode != null ? ` (exit code ${s.exitCode})` : ''}:\n${tail || '(no output)'}`;
      return `${s.name} is running${s.url ? ` at ${s.url}` : ' (it didn’t print an address yet)'}. It stays on after your turn.\n\nLast lines:\n${tail || '(nothing yet)'}`;
    },
  },
  {
    name: 'clipy_timer',
    description: [
      'Come back to this conversation later, by yourself: set a timer and end your turn. When it is time you get your note as a new message, even if Clipy was closed meanwhile.',
      'Use it for things that take time outside (a deploy, a review, a reply, a download) instead of sleeping or polling. Pick the time by how fast the thing really changes. For something regular the user wants, use a routine.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'list', 'cancel'] },
        minutes: { type: 'number', description: 'How long from now (1 or more)' },
        at: { type: 'string', description: 'Or a date and time, local, e.g. 2026-01-31T09:00' },
        note: { type: 'string', description: 'What to check or do then. Write it so it makes sense on its own.' },
        timer: { type: 'string', description: 'For cancel: the timer id' },
      },
      required: ['action'],
    },
    run(a, ctx) {
      const mine = db.wakes.filter((w) => w.threadId === ctx.threadId);
      const when = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      if (a.action === 'list') return mine.length ? mine.map((w) => `${w.id} — ${when(w.at)}: ${w.note}`).join('\n') : 'No timers in this conversation.';
      if (a.action === 'cancel') return cancelWake(String(a.timer || ''), ctx.threadId) ? 'Cancelled.' : 'There is no such timer here.';
      const inMs = a.at ? new Date(String(a.at)).getTime() - now() : Number(a.minutes) * 60_000;
      const w = setWake(ctx.agentId, ctx.threadId, inMs, String(a.note || ''));
      return `Timer set for ${when(w.at)} (${w.id}). End your turn now; you’ll be woken up here.`;
    },
  },
  {
    name: 'clipy_notify',
    description: 'Send a short message to the user’s phone, with a file if it helps (a build, a PDF, an image: they can open it there). Use it when they asked to be told, or for something they would want to know right now. They already get a notice when you finish or need an answer, so don’t repeat that.',
    inputSchema: {
      type: 'object',
      properties: { message: { type: 'string', description: 'One or two sentences' }, path: { type: 'string', description: 'A file to send with it (optional)' }, title: { type: 'string', description: 'Name for the file (optional)' } },
      required: ['message'],
    },
    async run(a, ctx) {
      const agent = findAgent(ctx.agentId)!;
      const text = String(a.message || '').trim().slice(0, 400);
      if (!text) throw new Error('The message is empty.');
      const recent = (pings.get(agent.id) || []).filter((t) => now() - t < 3_600_000);
      if (recent.length >= 8) throw new Error('That is enough messages for this hour. Put the rest in your answer.');
      if (a.path) {
        const p = isAbsolute(a.path) ? a.path : resolve(folderOf(ctx), String(a.path));
        if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`File not found: ${p}`);
        if (!isShareablePath(p)) throw new Error('That file holds credentials or private app data; it can’t be sent.');
        const art: Artifact = { id: id('a_'), agentId: agent.id, threadId: ctx.threadId, title: String(a.title || p.split(/[\\/]/).pop()).slice(0, 80), note: text.slice(0, 300), kind: 'file', path: p, mime: mimeOf(p), createdAt: now() };
        db.artifacts.push(art);
        save();
        bus.emit({ type: 'artifact', artifact: art });
        addItem(ctx.threadId, { kind: 'artifact', artifactId: art.id });
      }
      pings.set(agent.id, [...recent, now()]);
      const phones = db.devices.filter((d) => d.kind !== 'desktop').length;
      const alert = { title: agent.name, body: text, tag: `note-${id('')}`, urgent: true, ...look(agent.id) };
      bus.emit({ type: 'alert', alert });
      const n = await pushAll(alert);
      logActivity({ kind: 'push', agentId: agent.id, text: `${agent.name} sent to your phone: ${text.slice(0, 120)}` });
      return n || phones ? 'Sent to the phone.' : 'No phone is connected to Clipy, so it is only shown in this conversation. Say it in your answer too.';
    },
  },
  {
    name: 'clipy_sign_in',
    description: 'Sign in to a website in your browser with an account the user saved for you. Clipy types the user name and password; you never see them. Without a name, lists the ones you can use. Don’t ask the user for passwords in chat.',
    inputSchema: { type: 'object', properties: { login: { type: 'string', description: 'Name of the saved sign-in' } } },
    async run(a, ctx) {
      const mine = loginsFor(ctx.agentId);
      if (!a.login) return mine.length ? mine.map((l) => `${l.name} — ${new URL(l.url).hostname}${l.username ? ` as ${l.username}` : ''}`).join('\n') : 'No saved sign-ins for you. The user can add one in Apps → Sign-ins, or take control of your browser and sign in there.';
      const { login, password } = unlock(ctx.agentId, String(a.login));
      const said = await signIn(ctx.agentId, login, password);
      markUsed(login.id);
      logActivity({ kind: 'login', agentId: ctx.agentId, text: `${findAgent(ctx.agentId)!.name} used the sign-in “${login.name}”` });
      return said;
    },
  },
  {
    name: 'clipy_save_skill',
    description: 'Save a way of working as a skill, so you do it the same way next time (steps, commands, checks, a format the user likes). Use it when the user asks, or offer it after solving something you will repeat. The user confirms on a card.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short, e.g. "weekly-report"' },
        description: { type: 'string', description: 'One sentence that says when to use it' },
        steps: { type: 'string', description: 'The full instructions, in Markdown' },
        agent: { type: 'string', description: 'Only for the central agent: who gets it' },
      },
      required: ['name', 'description', 'steps'],
    },
    async run(a, ctx) {
      const me = findAgent(ctx.agentId)!;
      const target = me.central && a.agent ? db.agents.find((x) => x.name.toLowerCase() === String(a.agent).toLowerCase()) : me;
      if (!target) throw new Error(`No agent called ${a.agent}.`);
      if (!(await askUser(ctx.threadId, `Save the skill “${String(a.name).slice(0, 60)}”${target === me ? '' : ` for ${target.name}`}`, `When: ${a.description}\n\n${String(a.steps).slice(0, 6000)}`, 'clipy_save_skill'))) return 'The user didn’t want this skill.';
      saveSkill(target, { name: a.name, description: a.description, body: a.steps }, me.name, true);
      return `Saved. ${target === me ? 'You' : target.name} will have it from the next conversation.`;
    },
  },
];
export { findServer };

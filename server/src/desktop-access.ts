import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Agent, Routine, ServerEvent, Settings } from '../../shared/types.ts';
import { applyAgentPatch, patchSettings, pick, publicSettings } from './actions.ts';
import { appSnapshot, handleApi } from './api.ts';
import { cachedEngines, detectEngines } from './engines/index.ts';
import { isSecretName, isShareablePath, PRIVATE_SEGMENT, safeJoin, sendFile } from './files.ts';
import { interruptAndSend } from './runtime.ts';
import { newAgent } from './seed.ts';
import { db, findAgent, findThread, logActivity, save } from './store.ts';
import { HttpError, writeAtomic } from './util.ts';
import { remoteAgent } from './redact.ts';

const routes: [string, RegExp][] = [
  ['GET', /^\/api\/(pending|search|usage)$/],
  ['POST', /^\/api\/engines\/refresh$/],
  ['GET', /^\/api\/threads\/[\w-]+\/items$/],
  ['POST', /^\/api\/threads\/[\w-]+\/(approve|stop|answer|aside|background\/stop)$/],
  ['POST', /^\/api\/threads\/[\w-]+\/queue\/(?:resume|[\w-]+\/now)$/],
  ['DELETE', /^\/api\/threads\/[\w-]+\/queue\/[\w-]+$/],
  ['PATCH', /^\/api\/threads\/[\w-]+$/],
  ['DELETE', /^\/api\/threads\/[\w-]+$/],
  ['GET', /^\/api\/channels\/[\w-]+\/items$/],
  ['POST', /^\/api\/channels(?:\/[\w-]+\/post)?$/],
  ['PATCH', /^\/api\/channels\/[\w-]+$/],
  ['DELETE', /^\/api\/channels\/[\w-]+$/],
  ['POST', /^\/api\/teams$/],
  ['PATCH', /^\/api\/teams\/[\w-]+$/],
  ['DELETE', /^\/api\/teams\/[\w-]+$/],
  ['PATCH', /^\/api\/profile$/],
  ['DELETE', /^\/api\/agents\/[\w-]+$/],
  ['GET', /^\/api\/agents\/[\w-]+\/(activity|usage|files|file|memory)$/],
  ['PUT', /^\/api\/agents\/[\w-]+\/memory$/],
  ['POST', /^\/api\/routines$/],
  ['PATCH', /^\/api\/routines\/[\w-]+$/],
  ['DELETE', /^\/api\/routines\/[\w-]+$/],
  ['POST', /^\/api\/routines\/[\w-]+\/run$/],
  ['POST', /^\/api\/proposals\/[\w-]+$/],
  ['POST', /^\/api\/transcribe$/],
];
const agentKeys: (keyof Agent)[] = ['name','role','tagline','shape','color','teamId','engine','model','effort','instructions','approvals','voice','speak','web','memory','pos','askPeers'];
const settingsKeys: (keyof Settings)[] = [
  'aboutMe', 'defaultEngine', 'defaultEffort', 'parallelThreads', 'autoRetry', 'archiveAfterDays',
  'theme', 'font', 'fontSize', 'toolSteps', 'sendKey', 'sounds', 'notifications', 'reduceMotion',
  'weeklyTokenLimit', 'incidentsToClipy', 'midTurn', 'compactIdle', 'tidyMemory',
];
const safeSettings = (settings: Settings): Settings => ({ ...settings, sharedMcpServers: [], phoneAccess: false, launchAtLogin: false });
const rawCsp = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'";

/** O endereço secreto de um webhook só se vê no computador onde a rotina vive. */
const withoutKey = (r: Routine): Routine => (r.schedule.kind === 'hook' ? { ...r, schedule: { kind: 'hook', key: '' } } : r);

export function desktopSnapshot() {
  const snapshot = appSnapshot(cachedEngines());
  return { ...snapshot, agents: snapshot.agents.map(remoteAgent), routines: snapshot.routines.map(withoutKey), servers: [], wakes: [], logins: [], settings: safeSettings(snapshot.settings), host: { ...snapshot.host, home: '' } };
}
let scan: ReturnType<typeof detectEngines> | undefined;
export function workspaceEngines() { return scan ??= detectEngines().finally(() => { scan = undefined; }); }
export function desktopEvent(event: ServerEvent): ServerEvent | null {
  if (event.type === 'snapshot' || ['phone', 'server', 'server:removed', 'wakes', 'logins', 'alert'].includes(event.type)) return null;
  if (event.type === 'routine') return { ...event, routine: withoutKey(event.routine) };
  if (event.type === 'agent') return { ...event, agent: remoteAgent(event.agent) };
  if (event.type === 'settings') return { ...event, settings: safeSettings(event.settings) };
  return event;
}

async function jsonInput(req: IncomingMessage, limit = 2_000_000) {
  let input = '';
  for await (const chunk of req) {
    input += chunk;
    if (input.length > limit) throw new HttpError(413, 'Request is too large.');
  }
  return JSON.parse(input);
}

const reply = (res: ServerResponse, data: unknown, code = 200) =>
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
const privatePath = (path: string) => PRIVATE_SEGMENT.test(path) || path.includes(':') || path.split(/[\\/]/).some(isSecretName);

export async function desktopApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const { pathname } = url;
  if (req.method === 'GET' && pathname === '/api/snapshot') { reply(res, desktopSnapshot()); return; }
  if (pathname === '/api/settings') {
    if (req.method === 'PATCH') patchSettings(pick<Settings>(await jsonInput(req, 64_000), settingsKeys), 'Linked Clipy Desktop');
    if (req.method === 'GET' || req.method === 'PATCH') { reply(res, safeSettings(publicSettings())); return; }
  }
  if (req.method === 'POST' && pathname === '/api/agents') {
    const data = await jsonInput(req, 64_000);
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    if (!name) { reply(res, { error: 'Name is missing.' }, 400); return; }
    const agent = newAgent({ engine: db.settings.defaultEngine, effort: db.settings.defaultEffort, ...pick<Agent>(data, agentKeys), name });
    logActivity({ kind: 'agent', text: `Created ${agent.name}`, agentId: agent.id });
    save();
    reply(res, remoteAgent(agent));
    return;
  }
  const interrupt = /^\/api\/threads\/([\w-]+)\/interrupt-send$/.exec(pathname);
  if (req.method === 'POST' && interrupt) {
    if (!findThread(interrupt[1])) { reply(res, { error: 'Conversation not found.' }, 404); return; }
    const data = await jsonInput(req);
    const text = typeof data?.text === 'string' ? data.text.trim() : '';
    if (!text) { reply(res, { error: 'Empty message.' }, 400); return; }
    interruptAndSend(interrupt[1], text, []);
    reply(res, { threadId: interrupt[1] });
    return;
  }
  const patchAgent = /^\/api\/agents\/([\w-]+)$/.exec(pathname);
  if (req.method === 'PATCH' && patchAgent) {
    const agent = findAgent(patchAgent[1]);
    if (!agent) { reply(res, { error: 'Agent not found.' }, 404); return; }
    const data = await jsonInput(req, 64_000);
    applyAgentPatch(agent, pick<Agent>(data, agentKeys), 'Edited from linked Clipy Desktop');
    reply(res, remoteAgent(agent));
    return;
  }
  const editFile = /^\/api\/agents\/([\w-]+)\/file$/.exec(pathname);
  if (req.method === 'PUT' && editFile) {
    const agent = findAgent(editFile[1]);
    const body = await jsonInput(req);
    const path = typeof body.path === 'string' ? body.path : '';
    const file = agent && path && !privatePath(path) && safeJoin(agent.cwd, path);
    if (!file) { reply(res, { error: 'This file is private to the host computer.' }, 403); return; }
    mkdirSync(dirname(file), { recursive: true });
    writeAtomic(file, String(body.text ?? '').slice(0, 2_000_000));
    logActivity({ kind: 'agent', text: 'Edited ' + path + ' from linked Clipy Desktop' });
    reply(res, { ok: true });
    return;
  }
  const rawAgentFile = /^\/api\/agents\/([\w-]+)\/raw\/(.+)$/.exec(pathname);
  if (req.method === 'GET' && rawAgentFile) {
    const agent = findAgent(rawAgentFile[1]);
    const path = decodeURIComponent(rawAgentFile[2]);
    const file = agent && !privatePath(path) && safeJoin(agent.cwd, path);
    if (!file) { reply(res, { error: 'File unavailable.' }, 404); return; }
    res.setHeader('Content-Security-Policy', rawCsp);
    sendFile(res, file);
    return;
  }
  const rawArtifact = /^\/api\/artifacts\/([\w-]+)\/raw\/([^/]+)$/.exec(pathname);
  if (req.method === 'GET' && rawArtifact) {
    const path = db.artifacts.find((artifact) => artifact.id === rawArtifact[1])?.path;
    if (!path || !isShareablePath(path) || decodeURIComponent(rawArtifact[2]) !== path.split(/[\\/]/).pop()) { reply(res, { error: 'Artifact not found.' }, 404); return; }
    res.setHeader('Content-Security-Policy', rawCsp);
    sendFile(res, path);
    return;
  }
  if (pathname.startsWith('/api/agents/') && privatePath(url.searchParams.get('path') || '')) {
    reply(res, { error: 'This file is private to the host computer.' }, 403);
    return;
  }
  if (routes.some(([method, pattern]) => method === req.method && pattern.test(pathname)) && await handleApi(req, res, url)) return;
  reply(res, { error: 'This action is available on the computer running the workspace.' }, 403);
}

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import * as nodeFiles from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';

// A project can contain ASAR archives. Sync the actual files, outside Electron's virtual filesystem.
export const workspaceFiles = process.versions.electron ? createRequire(import.meta.url)('original-fs').promises : nodeFiles;
const { copyFile, open, lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } = workspaceFiles;

const compress = promisify(gzip);
const decompress = promisify(gunzip);
const CHUNK = 4 * 1024 * 1024;
const MAX_MANIFEST = 32 * 1024 * 1024;
const VAULT_FILE = 'clipy-workspace.json';
const OBJECT_ID = /^[a-f0-9]{64}$/;
const REVISION_ID = /^[a-f0-9]{32}$/;
const FORMAT = 1;
const CACHE_DIRS = /^(node_modules|\.venv|__pycache__|\.cache|\.next|\.turbo|\.gradle|\.idea|\.ssh|\.aws|\.gnupg)$/i;
const MACHINE_FILE = /^(\.env(?:\..+)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|auth\.json|keys\.json|id_(?:rsa|ed25519).*|.+\.(?:pem|key|pfx|p12)|credentials(?:\..*)?|secrets(?:\..*)?)$/i;
const GIT_LOCAL = /^(?:config(?:\.worktree)?|hooks|index\.lock|objects\/info\/alternates|worktrees)(?:\/|$)/;
const LOCAL_SETTINGS = ['phoneAccess', 'phoneScreen', 'launchAtLogin', 'sharedMcpServers'];
const PORTABLE_PREFIX = '@clipy/';
const nonce = (bytes = 16) => randomBytes(bytes).toString('hex');
export const vaultName = (name) => name.trim().replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 64);
const mac = (key, text) => createHmac('sha256', key).update(text).digest('hex');
async function exists(path) { return lstat(path).then(() => true, (error) => { if (error.code === 'ENOENT') return false; throw error; }); }

const portable = (path) => path.split(sep).join('/');
const pathParts = (path) => {
  if (typeof path !== 'string' || !path || path.length > 4096 || /[\\:\x00-\x1f<>\"|?*]/.test(path)) throw new Error('Invalid workspace file path.');
  const parts = path.split('/');
  if (parts.some((part) => !part || /^\.+$/.test(part) || /[. ]$/.test(part) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error('Invalid workspace file path.');
  return parts;
};
export function workspacePath(root, path) { return join(root, ...pathParts(path)); }
export const contains = (root, path) => {
  const rel = relative(root, path);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
};

export async function workspaceProjects({ state, projectsHome, protectedFolders }) {
  const roots = [];
  const unavailable = [];
  const candidates = new Set([projectsHome, ...state.agents.map((agent) => agent.cwd)]);
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !isAbsolute(candidate)) continue;
    try {
      const source = await realpath(candidate);
      if (!(await lstat(source)).isDirectory() ||
          protectedFolders.some((folder) => contains(source, folder) || contains(folder, source))) {
        unavailable.push(candidate);
        continue;
      }
      roots.push({ source, path: candidate });
    } catch (error) {
      if (candidate !== projectsHome || error.code !== 'ENOENT') unavailable.push(candidate);
    }
  }

  const projects = [];
  const used = new Set(['agents']);
  for (const { source } of roots.sort((a, b) => a.source.length - b.source.length)) {
    if (projects.some((project) => contains(project.source, source))) continue;
    const base = vaultName(basename(source)) || 'Project';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = base + ' ' + n;
    used.add(name.toLowerCase());
    projects.push({ name, source, aliases: [] });
  }
  // Agents can refer to the same directory by an alias, junction, or a nested path.
  for (const item of roots) {
    const project = projects.find(({ source }) => contains(source, item.source));
    if (project && item.path !== item.source) project.aliases.push({ path: item.path, suffix: portable(relative(project.source, item.source)) });
  }
  return { projects, unavailable };
}
const chunkName = (folder, id) => join(folder, 'objects', id.slice(0, 2), id + '.clipy');

export async function atomicFile(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const temp = path + '.' + nonce(8) + '.tmp';
  try {
    await writeFile(temp, data, { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally { await rm(temp, { force: true }).catch(() => {}); }
}

function seal(key, purpose, bytes) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

function unseal(key, purpose, bytes) {
  if (bytes.length < 28) throw new Error('An encrypted workspace file is incomplete.');
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(purpose));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
}

async function boundedRead(path, limit) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > limit) throw new Error('Invalid encrypted workspace file.');
  return readFile(path);
}

export async function makeVault(parent, name) {
  const folder = join(parent, name);
  const id = nonce();
  const key = randomBytes(32);
  await mkdir(folder);
  await atomicFile(join(folder, VAULT_FILE), JSON.stringify({ format: FORMAT, id, verify: mac(key, 'clipy-workspace:' + id) }));
  return { folder, id, key };
}

export async function openVault(folder, code) {
  const raw = typeof code === 'string' ? code.trim() : '';
  if (!/^[\w-]{43}$/.test(raw)) throw new Error('Enter the full workspace key from the other computer.');
  const key = Buffer.from(raw, 'base64url');
  const marker = JSON.parse(await boundedRead(join(folder, VAULT_FILE), 4096));
  if (marker.format !== FORMAT || !REVISION_ID.test(marker.id) || !OBJECT_ID.test(marker.verify)) throw new Error('This folder does not contain a supported Clipy workspace.');
  if (!timingSafeEqual(Buffer.from(marker.verify, 'hex'), Buffer.from(mac(key, 'clipy-workspace:' + marker.id), 'hex'))) {
    throw new Error('That key does not open this workspace.');
  }
  return { folder, id: marker.id, key };
}

export function readLocalState(home) {
  return readFile(join(home, 'state.json'), 'utf8').then(JSON.parse, (error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function portablePointer(mappings, path) {
  if (typeof path !== 'string' || !isAbsolute(path)) return undefined;
  const mapping = mappings.find(({ source }) => contains(source, path));
  if (!mapping) return undefined;
  const subPath = portable(relative(mapping.source, path));
  return PORTABLE_PREFIX + mapping.target + (subPath && '/' + subPath);
}

function localPointer(root, pointer) {
  return typeof pointer === 'string' && pointer.startsWith(PORTABLE_PREFIX)
    ? workspacePath(root, pointer.slice(PORTABLE_PREFIX.length)) : undefined;
}

function portableState(state, projects, home) {
  const mappings = [...projects.flatMap(({ source, name, aliases = [] }) => [
    { source, target: 'projects/' + name },
    ...aliases.map(({ path, suffix }) => ({ source: path, target: 'projects/' + name + (suffix && '/' + suffix) })),
  ]), { source: home, target: 'data' }]
    .sort((a, b) => b.source.length - a.source.length);
  const transformed = structuredClone(state);
  transformed.devices = [];
  transformed.agents = transformed.agents.map((agent) => {
    const { mcpServers, alwaysAllow, ...shared } = agent;
    const cwd = portablePointer(mappings, agent.cwd);
    return { ...shared, cwd: cwd?.startsWith('@clipy/projects/') ? cwd : '@clipy/projects/Agents/' + agent.id };
  });
  transformed.artifacts = transformed.artifacts.map((artifact) => ({ ...artifact, path: portablePointer(mappings, artifact.path) }));
  transformed.threads = transformed.threads.map((thread) => {
    const { engineSessionId, codexContext, portableContext, ...shared } = thread;
    return { ...shared, engineSessionId: null };
  });
  for (const setting of LOCAL_SETTINGS) delete transformed.settings[setting];
  return {
    state: Buffer.from(JSON.stringify(canonical(transformed))),
    transcripts: (text) => updateTranscripts(text, (path) => portablePointer(mappings, path)),
  };
}

function updateTranscripts(text, mapFile) {
  return text.split('\n').filter((line) => line.trim()).map((line) => {
    try {
      const item = JSON.parse(line);
      if (item.kind === 'user' && item.files) item.files = item.files.map(mapFile).filter(Boolean);
      if (item.kind === 'tool' && item.paths) item.paths = item.paths.map((path) => isAbsolute(path) || path.startsWith(PORTABLE_PREFIX) ? mapFile(path) : path).filter(Boolean);
      return JSON.stringify(canonical(item));
    } catch { return line; }
  }).map((line) => line + '\n').join('');
}

function projectExcluded(name, path) {
  if (CACHE_DIRS.test(name) || (MACHINE_FILE.test(name) && !/^\.env\.example$/i.test(name))) return true;
  const git = path.indexOf('.git/');
  return git >= 0 && GIT_LOCAL.test(path.slice(git + 5));
}

export async function collectRevision(vault, source, { write = false } = {}) {
  const state = await readLocalState(source.home);
  if (!state?.profile?.onboarded || !Array.isArray(state.agents) || !Array.isArray(state.threads)) throw new Error('Set up your local Clipy workspace first.');
  const built = portableState(state, source.projects.map((project) => ({
    ...project, source: source.replicaForPaths ? join(source.replicaForPaths, 'projects', project.name) : project.source,
  })), source.replicaForPaths ? join(source.replicaForPaths, 'data') : source.home);
  const entries = [];
  const knownObjects = new Set();

  async function chunk(bytes) {
    const id = mac(vault.key, Buffer.concat([Buffer.from('chunk:'), bytes]));
    if (write && !knownObjects.has(id)) {
      const file = chunkName(vault.folder, id);
      if (!await exists(file)) await atomicFile(file, seal(vault.key, vault.id + '/chunk/' + id, await compress(bytes, { level: 3 })));
      knownObjects.add(id);
    }
    return id;
  }
  async function appendBytes(path, bytes, mode = 0o600) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += CHUNK) chunks.push(await chunk(bytes.subarray(i, i + CHUNK)));
    entries.push({ path, mode, chunks });
  }
  async function appendFile(file, path, info) {
    const handles = await open(file, 'r');
    const chunks = [];
    try {
      const buffer = Buffer.allocUnsafe(CHUNK);
      for (;;) {
        const { bytesRead } = await handles.read(buffer, 0, buffer.length);
        if (!bytesRead) break;
        chunks.push(await chunk(buffer.subarray(0, bytesRead)));
      }
      const after = await handles.stat();
      if (info.mtimeMs !== after.mtimeMs || info.size !== after.size) {
        throw Object.assign(new Error('A project file changed during sync. Clipy will retry.'), { code: 'CLIPY_PROJECT_CHANGED' });
      }
    } finally { await handles.close(); }
    entries.push({ path, mode: info.mode & 0o777, chunks });
  }
  async function walk(folder, target, projectSub = '') {
    const files = await readdir(folder, { withFileTypes: true });
    entries.push({ path: target, directory: true });
    for (const item of files) {
      const rel = projectSub + item.name;
      if (item.isSymbolicLink() || (item.name === '.git' && !item.isDirectory()) || projectExcluded(item.name, rel)) continue;
      const file = join(folder, item.name);
      const path = target + '/' + item.name;
      pathParts(path);
      if (item.isDirectory()) await walk(file, path, rel + '/');
      else if (item.isFile()) await appendFile(file, path, await lstat(file));
    }
  }

  await appendBytes('data/state.json', built.state);
  const threads = join(source.home, 'threads');
  for (const file of await readdir(threads, { withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error; })) {
    if (!file.isFile() || !/^[\w-]+\.jsonl$/.test(file.name)) continue;
    const text = await readFile(join(threads, file.name), 'utf8');
    await appendBytes('data/threads/' + file.name, Buffer.from(built.transcripts(text)));
  }
  for (const { source: folder, name } of source.projects) await walk(folder, 'projects/' + name);
  entries.sort((a, b) => a.path < b.path ? -1 : a.path === b.path ? 0 : 1);
  return { entries, fingerprint: mac(vault.key, JSON.stringify(entries)) };
}

export async function readRevisions(vault) {
  const folder = join(vault.folder, 'revisions');
  const data = await readdir(folder).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
  const revisions = new Map();
  const parents = new Set();
  for (const name of data) {
    const id = basename(name, '.clipy');
    if (!name.endsWith('.clipy') || !REVISION_ID.test(id)) continue;
    const sealed = await boundedRead(join(folder, name), MAX_MANIFEST);
    let revision;
    try {
      revision = JSON.parse(await decompress(unseal(vault.key, vault.id + '/revision/' + id, sealed), { maxOutputLength: MAX_MANIFEST }));
    } catch { throw new Error('One workspace version is still downloading or could not be verified.'); }
    if (!Array.isArray(revision.parents) || revision.parents.some((parent) => !REVISION_ID.test(parent)) ||
      !Array.isArray(revision.entries) || !OBJECT_ID.test(revision.fingerprint)) throw new Error('Invalid workspace version.');
    revisions.set(id, { ...revision, id });
    for (const parent of revision.parents) parents.add(parent);
  }
  const heads = [...revisions.values()].filter((revision) => !parents.has(revision.id));
  if ([...parents].some((id) => !revisions.has(id)) || (revisions.size && !heads.length)) throw new Error('Some workspace versions are still downloading.');
  return { heads, revisions };
}

export async function writeRevision(vault, manifest, parents, device) {
  const id = nonce();
  const revision = { ...manifest, parents, device, createdAt: Date.now() };
  const bytes = Buffer.from(JSON.stringify(revision));
  if (bytes.length > MAX_MANIFEST) throw new Error('This workspace has too many files for one saved version.');
  await atomicFile(join(vault.folder, 'revisions', id + '.clipy'), seal(vault.key, vault.id + '/revision/' + id, await compress(bytes)));
  return { ...revision, id };
}

async function installEntry(vault, entry, stage) {
  const parts = pathParts(entry.path);
  const [root, bucket, file] = parts;
  if (root === 'data' && !((parts.length === 2 && bucket === 'state.json' && !entry.directory) ||
      (parts.length === 3 && bucket === 'threads' && /^[\w-]+\.jsonl$/.test(file) && !entry.directory))) throw new Error('Invalid workspace data file.');
  if (root !== 'data' && (root !== 'projects' || parts.length < 2)) throw new Error('Invalid workspace directory.');
  const target = workspacePath(stage, entry.path);
  if (entry.directory) { await mkdir(target, { recursive: true }); return; }
  if (!Array.isArray(entry.chunks) || entry.chunks.some((id) => !OBJECT_ID.test(id))) throw new Error('Invalid file in saved workspace.');
  await mkdir(dirname(target), { recursive: true });
  const handle = await open(target, 'wx', (entry.mode & 0o777) || 0o600);
  try {
    for (const id of entry.chunks) {
      const encrypted = await boundedRead(chunkName(vault.folder, id), CHUNK + 16384);
      const chunk = await decompress(unseal(vault.key, vault.id + '/chunk/' + id, encrypted), { maxOutputLength: CHUNK });
      if (mac(vault.key, Buffer.concat([Buffer.from('chunk:'), chunk])) !== id) throw new Error('Workspace file verification failed.');
      await handle.writeFile(chunk);
    }
  } finally { await handle.close(); }
}

export async function readHead(replica) {
  return readFile(join(replica, '.head.json'), 'utf8').then(JSON.parse, (error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

export async function markHead(replica, revision, baseline = revision.fingerprint) {
  await atomicFile(join(replica, '.head.json'), JSON.stringify({ id: revision.id, baseline, createdAt: revision.createdAt }));
}

export async function replicaProjects(replica) {
  const projects = join(replica, 'projects');
  return (await readdir(projects, { withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error; }))
    .filter((item) => item.isDirectory() && !item.isSymbolicLink()).map(({ name }) => ({ name, source: join(projects, name) }));
}

async function keepLocalFiles(source, target, prefix = '') {
  if (!await exists(target) || !await exists(source)) return;
  for (const item of await readdir(source, { withFileTypes: true })) {
    const rel = prefix + item.name;
    const from = join(source, item.name);
    const to = join(target, item.name);
    if (item.isDirectory() && !projectExcluded(item.name, rel)) await keepLocalFiles(from, to, rel + '/');
    else if (item.isFile() && (MACHINE_FILE.test(item.name) || rel === '.git/config') && !await exists(to)) {
      await copyFile(from, to);
    }
  }
}

export async function restoreRevision(vault, revision, replica, options = {}) {
  const stage = replica + '.staging-' + nonce(8);
  const previous = replica + '.previous-' + nonce(8);
  await mkdir(stage, { recursive: true });
  let oldMoved = false;
  try {
    if (mac(vault.key, JSON.stringify(revision.entries)) !== revision.fingerprint) throw new Error('Workspace version verification failed.');
    for (const entry of revision.entries) await installEntry(vault, entry, stage);
    const state = await readLocalState(join(stage, 'data'));
    if (!state?.profile?.onboarded || !Array.isArray(state.agents) || !Array.isArray(state.threads)) throw new Error('The saved workspace is missing its data.');
    const oldState = options.seedState || await readLocalState(join(replica, 'data'));
    state.devices = oldState?.devices || [];
    for (const setting of LOCAL_SETTINGS) {
      const value = oldState?.settings?.[setting];
      if (value !== undefined) state.settings[setting] = value;
    }
    for (const agent of state.agents) {
      agent.cwd = localPointer(replica, agent.cwd);
      if (!agent.cwd || !contains(join(replica, 'projects'), agent.cwd)) throw new Error('An agent folder is missing from this workspace.');
      const relativeFolder = relative(replica, agent.cwd);
      await mkdir(join(stage, relativeFolder), { recursive: true });
      const old = oldState?.agents?.find((candidate) => candidate.id === agent.id);
      if (old?.mcpServers) agent.mcpServers = old.mcpServers;
      if (old?.alwaysAllow) agent.alwaysAllow = old.alwaysAllow;
    }
    for (const thread of state.threads) if (thread.agentId) thread.portableContext = true;
    for (const artifact of state.artifacts) artifact.path = localPointer(replica, artifact.path);
    const data = join(stage, 'data');
    await atomicFile(join(data, 'state.json'), JSON.stringify(state, null, 2));
    const threads = join(data, 'threads');
    for (const name of await readdir(threads).catch((error) => { if (error.code === 'ENOENT') return []; throw error; })) {
      const file = join(threads, name);
      const history = await readFile(file, 'utf8');
      await atomicFile(file, updateTranscripts(history, (path) => localPointer(replica, path)));
    }
    for (const { name, source } of options.originalProjects || await replicaProjects(replica)) {
      await keepLocalFiles(source, join(stage, 'projects', name));
    }
    // Account for locally created empty agent folders in the clean snapshot.
    const prepared = await collectRevision(vault, {
      home: data,
      projects: await replicaProjects(stage),
      replicaForPaths: replica,
    });
    await markHead(stage, revision, prepared.fingerprint);
    if (await exists(replica)) { await rename(replica, previous); oldMoved = true; }
    try { await rename(stage, replica); }
    catch (error) {
      if (oldMoved) await rename(previous, replica);
      throw error;
    }
  } finally { await rm(stage, { recursive: true, force: true }).catch(() => {}); }
}

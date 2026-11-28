import { app, safeStorage } from 'electron';
import { lstat, mkdir, readFile, readdir, realpath, rename } from 'node:fs/promises';
import { hostname, homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import {
  atomicFile, collectRevision, contains, makeVault, markHead, openVault, readHead, readLocalState, readRevisions,
  replicaProjects, restoreRevision, writeRevision,
} from './sync-vault.mjs';

const device = hostname().slice(0, 60);
const vaultName = (name) => name.trim().replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 64);
const isDirectory = async (path) => {
  try { const info = await lstat(path); return info.isDirectory() && !info.isSymbolicLink(); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
};

export function syncedWorkspace() {
  const userData = app.getPath('userData');
  const configFile = join(userData, 'sync-workspace');
  const localBase = join(userData, 'sync-local');
  const home = process.env.CLIPY_HOME || join(homedir(), '.clipy');
  let config = null;
  let executing = false;
  let selected;
  let state = { phase: 'idle', detail: '', savedAt: 0 };
  const status = () => ({ ...state, configured: !!config, active: !!selected, name: config?.name, folder: config?.folder });
  const set = (phase, detail, savedAt = state.savedAt) => { state = { phase, detail, savedAt }; return status(); };

  function encryptionAvailable() {
    return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  }

  async function loadConfig() {
    try { config = JSON.parse(safeStorage.decryptString(await readFile(configFile))); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The saved sync settings could not be unlocked.');
    }
    if (config && (!/^[a-f0-9]{32}$/.test(config.id) || !isAbsolute(config.folder) || !/^[\w-]{43}$/.test(config.code))) {
      throw new Error('The saved sync settings are invalid.');
    }
  }

  async function saveConfig(next) {
    if (!encryptionAvailable()) throw new Error('Secure storage is unavailable on this computer.');
    await atomicFile(configFile, safeStorage.encryptString(JSON.stringify(next)));
    config = next;
  }

  const replicaPath = (id) => join(localBase, id, 'workspace');

  async function storedVault() {
    if (!config) throw new Error('Set up a synced workspace first.');
    const vault = await openVault(config.folder, config.code);
    if (vault.id !== config.id) throw new Error('The sync folder points to a different workspace.');
    return vault;
  }

  async function currentHead(replica) {
    const version = await readHead(replica);
    if (!version) throw new Error('This computer has no saved copy of the workspace yet.');
    return version;
  }

  async function currentSource(replica) {
    return { home: join(replica, 'data'), projects: await replicaProjects(replica) };
  }

  async function bootstrap() {
    try { await loadConfig(); }
    catch (error) { set('error', error.message); return; }
    if (!config?.active) return;
    const replica = replicaPath(config.id);
    try {
      if (!await isDirectory(replica)) {
        // Recover the previous directory if the app lost power during an atomic replacement.
        const previous = (await readdir(dirname(replica)).catch(() => [])).filter((name) => /^workspace\.previous-[a-f0-9]{16}$/.test(name));
        if (previous.length === 1) await rename(join(dirname(replica), previous[0]), replica);
        else if (previous.length) throw new Error('Clipy found multiple local recovery copies. The originals are available in the workspace directory.');
      }
      const base = await readHead(replica);
      if (base) {
        selected = replica;
        set('ready', 'Using the local copy', base.createdAt);
      }
      const vault = await storedVault();
      const { heads } = await readRevisions(vault);
      if (heads.length > 1 && selected) {
        set('conflict', 'Both computers saved changes from the same version. Both versions are safe.', base.createdAt);
        return { home: join(replica, 'data'), projects: join(replica, 'projects') };
      }
      if (heads.length !== 1) throw new Error(heads.length ? 'This workspace has conflicting versions.' : 'The first saved version has not reached this computer.');
      if (base?.id !== heads[0].id) {
        if (base) {
          const current = await collectRevision(vault, await currentSource(replica));
          if (current.fingerprint !== base.baseline) {
            set('conflict', 'This PC has local changes, and another version is available. Both copies are safe.', base.createdAt);
            return { home: join(replica, 'data'), projects: join(replica, 'projects') };
          }
        }
        await restoreRevision(vault, heads[0], replica);
      }
      selected = replica;
      set('ready', 'Saved to the sync folder', heads[0].createdAt);
    } catch (error) {
      set('offline', selected ? 'Using the local copy. ' + error.message : error.message);
    }
    return selected && { home: join(selected, 'data'), projects: join(selected, 'projects') };
  }

  async function exclusive(work) {
    if (executing) throw new Error('A workspace sync is already in progress.');
    executing = true;
    try { return await work(); }
    finally { executing = false; }
  }

  function assertIdle(snapshot) {
    const stamp = snapshot();
    if (stamp === null) throw new Error('Wait for active agents to finish, then try again.');
    return stamp;
  }

  async function suggestedProjects() {
    const data = await readLocalState(home);
    const paths = [...new Set((data?.agents || []).map((agent) => agent.cwd).filter((path) => typeof path === 'string' && isAbsolute(path)))];
    return paths.filter((path) => path !== homedir() && path !== resolve(path, '..') && !contains(path, userData) && !contains(path, home));
  }

  async function create(parent, rawName, paths, snapshot) {
    return exclusive(async () => {
      if (config) throw new Error('This computer already has a synced workspace.');
      if (!encryptionAvailable()) throw new Error('Secure storage is unavailable on this computer.');
      const name = typeof rawName === 'string' ? vaultName(rawName) : '';
      if (!name || !Array.isArray(paths) || paths.length > 40 || !await isDirectory(parent)) throw new Error('Choose a name and a sync folder.');
      const storage = await realpath(parent);
      const canonicalHome = resolve(home);
      const projects = [];
      for (const path of paths) {
        if (typeof path !== 'string' || !isAbsolute(path) || !await isDirectory(path)) throw new Error('One project folder is unavailable.');
        const source = await realpath(path);
        if (contains(source, storage) || contains(source, canonicalHome) || contains(source, userData) ||
            contains(canonicalHome, source) || contains(join(storage, name + '.clipy'), source) || contains(userData, source)) {
          throw new Error('Choose individual project folders outside Clipy data and the sync folder.');
        }
        if (projects.some((project) => contains(project.source, source) || contains(source, project.source))) throw new Error('Choose each project only once.');
        const prefix = vaultName(basename(source)) || 'Project';
        const used = new Set(projects.map((project) => project.name.toLowerCase()).concat('agents'));
        let projectName = prefix;
        for (let n = 2; used.has(projectName.toLowerCase()); n++) projectName = prefix + ' ' + n;
        projects.push({ name: projectName, source });
      }

      const stamp = assertIdle(snapshot);
      const seedState = await readLocalState(home);
      const vault = await makeVault(storage, name + '.clipy');
      const manifest = await collectRevision(vault, { home, projects }, { write: true });
      if (snapshot() !== stamp) throw new Error('The workspace changed during the first sync. Use a new folder name to retry.');
      const revision = await writeRevision(vault, manifest, [], device);
      await restoreRevision(vault, revision, replicaPath(vault.id), { seedState, originalProjects: projects });
      await saveConfig({ id: vault.id, folder: vault.folder, code: vault.key.toString('base64url'), name, active: false });
      return set('ready', 'Saved to the sync folder', revision.createdAt);
    });
  }

  async function connect(folder, code) {
    return exclusive(async () => {
      if (config) throw new Error('This computer already has a synced workspace.');
      if (!await isDirectory(folder)) throw new Error('Select the .clipy folder from your sync service.');
      const vault = await openVault(await realpath(folder), code);
      const { heads } = await readRevisions(vault);
      if (heads.length !== 1) throw new Error(heads.length ? 'This workspace has conflicting versions.' : 'Wait for the workspace to finish downloading to this PC.');
      await restoreRevision(vault, heads[0], replicaPath(vault.id));
      await saveConfig({
        id: vault.id, folder: vault.folder, code: vault.key.toString('base64url'),
        name: basename(vault.folder, '.clipy'), active: false,
      });
      set('ready', 'Saved to the sync folder', heads[0].createdAt);
      return status();
    });
  }

  async function activate(active) {
    if (!config) throw new Error('Set up a synced workspace first.');
    await saveConfig({ ...config, active });
  }

  async function sync(snapshot, { preferLocal = false } = {}) {
    if (!selected) return { status: status(), restart: false };
    return exclusive(async () => {
      set('syncing', 'Checking for changes…');
      try {
        const stamp = snapshot();
        if (stamp === null) return { status: set('busy', 'Sync will run when the active agents finish.'), restart: false };
        const vault = await storedVault();
        const base = await currentHead(selected);
        const { heads, revisions } = await readRevisions(vault);
        if (!heads.length || !revisions.has(base.id)) throw new Error('The sync service has not delivered every workspace version yet.');
        const source = await currentSource(selected);
        const current = await collectRevision(vault, source);
        if (snapshot() !== stamp) return { status: set('busy', 'The workspace changed during sync. Clipy will retry.'), restart: false };
        const dirty = current.fingerprint !== base.baseline;
        const remote = heads.length === 1 && heads[0].id !== base.id;
        if (!preferLocal && (heads.length > 1 || (remote && dirty))) {
          return { status: set('conflict', 'Both PCs have changes. This copy and the other saved versions are safe.', base.createdAt), restart: false };
        }
        if (!preferLocal && remote) {
          return { status: set('incoming', 'A newer version is ready to open.', base.createdAt), restart: true };
        }
        if (!dirty && !preferLocal) return { status: set('ready', 'Saved to the sync folder', base.createdAt), restart: false };
        const manifest = await collectRevision(vault, source, { write: true });
        if (snapshot() !== stamp || manifest.fingerprint !== current.fingerprint) {
          return { status: set('busy', 'The workspace changed during sync. Clipy will retry.'), restart: false };
        }
        const revision = await writeRevision(vault, manifest, preferLocal ? [...new Set([...heads.map((head) => head.id), base.id])] : [base.id], device);
        await markHead(selected, revision);
        return { status: set('ready', 'Saved to the sync folder', revision.createdAt), restart: false };
      } catch (error) {
        return { status: set('offline', 'The local workspace is available. ' + error.message), restart: false };
      }
    });
  }

  return { bootstrap, suggestedProjects, create, connect, activate, status, sync, key: () => config?.code, busy: () => executing, keyFile: join(home, 'keys.json') };
}

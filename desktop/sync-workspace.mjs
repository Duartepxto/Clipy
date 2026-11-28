import { app, safeStorage } from 'electron';
import { hostname, homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import {
  atomicFile, collectRevision, contains, makeVault, markHead, openVault, readHead, readLocalState, readRevisions,
  replicaProjects, restoreRevision, vaultName, workspaceFiles, workspaceProjects, writeRevision,
} from './sync-vault.mjs';

const { lstat, readFile, readdir, realpath, rename, rm } = workspaceFiles;
const device = hostname().slice(0, 60);
const isDirectory = async (path) => {
  try { const info = await lstat(path); return info.isDirectory() && !info.isSymbolicLink(); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
};

export function syncedWorkspace() {
  const userData = app.getPath('userData');
  const configFile = join(userData, 'sync-workspace');
  const pendingFile = join(userData, 'sync-pending');
  const localBase = join(userData, 'sync-local');
  const home = process.env.CLIPY_HOME || join(homedir(), '.clipy');
  const projectsHome = process.env.CLIPY_WORKSPACE || join(homedir(), 'Clipy');
  let config = null;
  let pending = null;
  let executing = false;
  let selected;
  let state = { phase: 'idle', detail: '', savedAt: 0 };
  const status = () => ({ ...state, configured: !!config, active: !!selected, pending: !!pending,
    name: config?.name || pending?.name, folder: config?.folder || pending?.folder });
  const set = (phase, detail, savedAt = state.savedAt) => { state = { phase, detail, savedAt }; return status(); };

  function encryptionAvailable() {
    return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  }

  const vaultKey = /^[\w-]{43}$/;
  const vaultId = /^[a-f0-9]{32}$/;
  async function loadEncrypted(file) {
    try { return JSON.parse(safeStorage.decryptString(await readFile(file))); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The saved sync settings could not be unlocked.');
      return null;
    }
  }

  async function saveEncrypted(file, next) {
    if (!encryptionAvailable()) throw new Error('Secure storage is unavailable on this computer.');
    await atomicFile(file, safeStorage.encryptString(JSON.stringify(next)));
  }

  async function saveConfig(next) {
    await saveEncrypted(configFile, next);
    config = next;
  }

  async function savePending(next) {
    if (next) await saveEncrypted(pendingFile, next);
    else await rm(pendingFile, { force: true });
    pending = next;
  }

  async function defaultFolder() {
    for (const path of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial]) {
      if (path && await isDirectory(path).catch(() => false)) return path;
    }
    return null;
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
    try {
      config = await loadEncrypted(configFile);
      if (config && (!vaultId.test(config.id) || typeof config.folder !== 'string' || !isAbsolute(config.folder) || !vaultKey.test(config.code))) {
        config = null;
        throw new Error('The saved sync settings are invalid.');
      }
      pending = config ? null : await loadEncrypted(pendingFile);
      if (pending && typeof pending.folder === 'string' && isAbsolute(pending.folder) && typeof pending.name === 'string') {
        set(pending.retry ? 'waiting' : 'error', pending.retry ? 'Clipy will create the synced workspace as soon as active turns end.' : 'Workspace setup needs attention. Retry to continue.');
      } else pending = null;
    } catch (error) { set('error', error.message); return; }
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

  async function queueCreate(parent, rawName) {
    return exclusive(async () => {
      if (config) throw new Error('This computer already has a synced workspace.');
      if (pending) throw new Error('Workspace setup is already queued.');
      const baseName = typeof rawName === 'string' && vaultName(rawName);
      if (!baseName || typeof parent !== 'string' || !isAbsolute(parent) || !await isDirectory(parent)) {
        throw new Error('Choose a name and a sync folder.');
      }
      const folder = await realpath(parent);
      if (contains(resolve(home), folder) || contains(userData, folder)) throw new Error('Choose a sync folder outside Clipy’s local data.');
      const used = new Set((await readdir(folder)).map((entry) => entry.toLowerCase()));
      let name = baseName;
      for (let n = 2; used.has((name + '.clipy').toLowerCase()); n++) name = baseName + ' ' + n;
      await savePending({ name, folder, retry: true });
      return set('waiting', 'Clipy will create the synced workspace as soon as active turns end.');
    });
  }

  async function advanceCreation(snapshot) {
    if (!pending?.retry || config || executing) return status();
    const stamp = snapshot();
    if (stamp === null) return set('waiting', 'Waiting for active turns. Clipy will continue automatically.');
    return exclusive(async () => {
      set('preparing', 'Preparing all project folders and conversations…');
      try {
        const { folder, name, code } = pending;
        const seedState = await readLocalState(home);
        if (!seedState?.profile?.onboarded) throw new Error('Set up your local Clipy workspace first.');
        const vaultFolder = join(folder, name + '.clipy');
        const machineFolders = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'],
          process.env.APPDATA, process.env.LOCALAPPDATA].filter(Boolean);
        const { projects, unavailable } = await workspaceProjects({
          state: seedState, projectsHome, protectedFolders: [resolve(home), userData, vaultFolder, ...machineFolders],
        });
        const vault = code ? await openVault(vaultFolder, code) : await makeVault(folder, name + '.clipy');
        if (!code) await savePending({ ...pending, code: vault.key.toString('base64url') });
        const manifest = await collectRevision(vault, { home, projects }, { write: true });
        if (snapshot() !== stamp) return set('waiting', 'The workspace changed during setup. Clipy will retry once it is idle.');
        const { heads } = await readRevisions(vault);
        if (heads.length > 1) throw new Error('This folder contains conflicting versions.');
        const revision = heads[0]?.fingerprint === manifest.fingerprint ? heads[0] :
          await writeRevision(vault, manifest, heads.map((head) => head.id), device);
        await restoreRevision(vault, revision, replicaPath(vault.id), { seedState, originalProjects: projects });
        if (snapshot() !== stamp) return set('waiting', 'The workspace changed during setup. Clipy will retry once it is idle.');
        await saveConfig({ id: vault.id, folder: vault.folder, code: vault.key.toString('base64url'), name, active: false });
        await savePending(null).catch(() => { pending = null; });
        const skipped = unavailable.length ? ' ' + unavailable.length + ' unavailable or device-wide folder(s) were skipped.' : '';
        return set('ready', 'Saved to the sync folder.' + skipped, revision.createdAt);
      } catch (error) {
        if (error.code === 'CLIPY_PROJECT_CHANGED') return set('waiting', error.message);
        await savePending({ ...pending, retry: false }).catch(() => { pending.retry = false; });
        return set('error', error.message);
      }
    });
  }

  async function retryCreation() {
    return exclusive(async () => {
      if (!pending) throw new Error('There is no workspace setup to retry.');
      await savePending({ ...pending, retry: true });
      return set('waiting', 'Clipy will continue setup automatically.');
    });
  }

  async function cancelCreation() {
    return exclusive(async () => {
      await savePending(null);
      return set('idle', '');
    });
  }

  async function findVault(code) {
    const parent = await defaultFolder();
    if (!parent || typeof code !== 'string' || !vaultKey.test(code.trim())) throw new Error('Select the synced workspace folder and enter its key.');
    for (const item of await readdir(parent, { withFileTypes: true })) {
      if (!item.isDirectory() || !item.name.endsWith('.clipy')) continue;
      const vault = await openVault(join(parent, item.name), code).catch(() => null);
      if (vault) return vault;
    }
    throw new Error('The workspace is not in the default sync folder yet. Wait for it to arrive or choose its folder.');
  }

  async function connect(folder, code) {
    return exclusive(async () => {
      if (config) throw new Error('This computer already has a synced workspace.');
      if (pending) throw new Error('Cancel pending workspace setup before joining another workspace.');
      if (folder && (typeof folder !== 'string' || !isAbsolute(folder) || !await isDirectory(folder))) {
        throw new Error('Select the .clipy folder from your sync service.');
      }
      const vault = folder ? await openVault(await realpath(folder), code) : await findVault(code);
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

  return { bootstrap, defaultFolder, queueCreate, advanceCreation, retryCreation, cancelCreation, connect, activate,
    status, sync, key: () => config?.code, busy: () => executing, keyFile: join(home, 'keys.json') };
}

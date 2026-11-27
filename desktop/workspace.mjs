import { app, BrowserWindow, safeStorage, session } from 'electron';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { hostname } from 'node:os';

export function workspaceOrigin(value) {
  if (typeof value !== 'string' || value.length > 512) return null;
  const url = URL.parse(value.trim());
  if (!url || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (url.protocol === 'https:') return url.origin;
  const privateHost = isIPv4(url.hostname) &&
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(url.hostname);
  return url.protocol === 'http:' && privateHost && url.port === '8878' ? url.origin : null;
}

function accessOrigin(value, origin) {
  const url = URL.parse(value || '');
  return origin.startsWith('https:') && url?.protocol === 'https:' && !url.port && !url.username && !url.password &&
    /^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(url.hostname) && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
}

export function workspaceInvite(input) {
  if (typeof input !== 'string' || input.length > 1600) return null;
  let host = input.trim();
  let access = null;
  const url = URL.parse(host);
  if (url?.protocol === 'clipy:' && url.hostname === 'workspace' && !url.username && !url.password) {
    host = url.searchParams.get('host');
    access = url.searchParams.get('access');
  } else if (url?.origin === 'https://clipy-86f.pages.dev' && /^\/connect\/?$/.test(url.pathname)) {
    const params = new URLSearchParams(url.hash.slice(1));
    host = params.get('host');
    access = params.get('access');
  }
  const origin = workspaceOrigin(host);
  if (!origin) return null;
  const team = accessOrigin(access, origin);
  return access && !team ? null : { origin, access: team };
}

export function linkedWorkspace(configFile, oldConfig) {
  let active = null;
  let signingIn = null;
  let claimPending = false;
  const accessSession = session.fromPartition('persist:clipy-workspace');

  function readSaved() {
    try {
      const data = JSON.parse(safeStorage.decryptString(readFileSync(configFile)));
      const origin = workspaceOrigin(data.origin);
      if (!origin || !/^[\w-]{32}$/.test(data.token)) return null;
      return { origin, token: data.token, name: String(data.name || '').slice(0, 60), access: accessOrigin(data.access, origin) };
    } catch { return null; }
  }

  function description() {
    const saved = readSaved();
    if (saved) return { origin: saved.origin, name: saved.name, paired: true };
    try {
      const origin = workspaceOrigin(readFileSync(oldConfig, 'utf8'));
      return origin ? { origin, name: '', paired: false } : null;
    } catch { return null; }
  }

  async function cookies(origin) {
    const records = await accessSession.cookies.get({ url: origin });
    return records.filter((cookie) => ['CF_Authorization', 'CF_Binding'].includes(cookie.name) && /^[\w.-]+$/.test(cookie.value))
      .map((cookie) => cookie.name + '=' + cookie.value).join('; ');
  }

  async function request(link, path, payload) {
    const headers = { 'Content-Type': 'application/json', 'X-Clipy': '1', Cookie: link.access ? await cookies(link.origin) : '' };
    if (link.token) headers.Authorization = 'Bearer ' + link.token;
    try {
      return await fetch(link.origin + '/desktop/p/' + path, {
        method: payload ? 'POST' : 'GET', redirect: 'manual', headers,
        body: payload && JSON.stringify(payload), signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new Error('The other computer did not respond. Check that Clipy is open there and that your network can reach it.');
    }
  }

  function cloudflareSignIn(link, parent) {
    if (signingIn) return signingIn;
    const destination = link.origin + '/desktop/p/access';
    const auth = new BrowserWindow({
      title: 'Sign in to Cloudflare Access', parent, modal: !!parent, width: 560, height: 650,
      autoHideMenuBar: true,
      webPreferences: { session: accessSession, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    auth.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const allowed = (value) => {
      const next = URL.parse(value);
      return next?.origin === link.origin || (next?.origin === link.access && next.pathname.startsWith('/cdn-cgi/access/'));
    };
    for (const event of ['will-navigate', 'will-redirect']) {
      auth.webContents.on(event, (navigation, url) => { if (!allowed(url)) navigation.preventDefault(); });
    }
    signingIn = new Promise((resolve, reject) => {
      let complete = false;
      const timer = setTimeout(() => auth.close(), 270_000);
      auth.on('closed', () => {
        clearTimeout(timer);
        if (!complete) reject(new Error('Cloudflare sign-in was closed. Try again when you are ready.'));
      });
      auth.webContents.on('did-finish-load', async () => {
        if (auth.webContents.getURL() === destination && (await cookies(link.origin)).includes('CF_Authorization=') && !auth.isDestroyed()) {
          complete = true;
          resolve();
          auth.close();
        }
      });
      void auth.loadURL(destination).catch(() => { if (!auth.isDestroyed()) auth.close(); });
    }).finally(() => { signingIn = null; });
    return signingIn;
  }

  async function authenticated(link, path, payload, parent) {
    let response = await request(link, path, payload);
    const redirect = URL.parse(response.headers.get('location') || '', link.origin);
    if (link.access && ((response.status >= 300 && response.status < 400 && redirect?.origin === link.access) ||
        response.status === 403 && !(await cookies(link.origin)).includes('CF_Authorization='))) {
      await response.body?.cancel();
      await cloudflareSignIn(link, parent);
      response = await request(link, path, payload);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404) throw new Error('Update Clipy Desktop on the other computer, then create a new desktop invite.');
      if (response.status === 401) throw new Error('The saved link is no longer authorised. Create a new invite on the other computer.');
      throw new Error(typeof data.error === 'string' ? data.error.slice(0, 240) : 'Could not connect to the workspace.');
    }
    return data;
  }

  function save(link) {
    if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
      throw new Error('Secure storage is unavailable on this computer.');
    }
    const file = configFile + '.tmp';
    writeFileSync(file, safeStorage.encryptString(JSON.stringify(link)), { mode: 0o600 });
    renameSync(file, configFile);
  }

  async function pair(value, rawCode, parent) {
    const invite = workspaceInvite(value);
    const code = typeof rawCode === 'string' ? rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (!invite || code.length !== 8) throw new Error('Enter the desktop invite and the eight-character code.');
    if (claimPending) throw new Error('Already connecting to a workspace.');
    if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
      throw new Error('Secure storage is unavailable on this computer.');
    }
    claimPending = true;
    try {
      const result = await authenticated(invite, 'claim', { code, name: (app.getName() + ' Desktop · ' + hostname()).slice(0, 40) }, parent);
      if (result.device?.kind !== 'desktop' || typeof result.token !== 'string' || !/^[\w-]{32}$/.test(result.token)) throw new Error('The other computer did not issue a desktop session.');
      const link = { ...invite, token: result.token, name: String(result.computer || '').slice(0, 60) };
      save(link);
      active = link;
    } finally {
      claimPending = false;
    }
  }

  async function reconnect(parent) {
    const saved = readSaved();
    if (!saved) return false;
    await authenticated(saved, 'me', undefined, parent);
    active = saved;
    return true;
  }

  function restore() { active = readSaved(); return !!active; }
  function local() { active = null; }
  function forget() {
    active = null;
    writeFileSync(configFile, '', { mode: 0o600 });
    writeFileSync(oldConfig, '', { mode: 0o600 });
  }
  function transport() {
    const link = active;
    return link && { ...link, cookies: () => link.access ? cookies(link.origin) : Promise.resolve('') };
  }

  return { description, pair, reconnect, restore, forget, local, transport };
}

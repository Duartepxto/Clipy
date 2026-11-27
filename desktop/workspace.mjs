import { BrowserWindow, session } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';

export function workspaceOrigin(value) {
  if (typeof value !== 'string' || value.length > 512) return null;
  const url = URL.parse(value.trim());
  if (!url || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (url.protocol === 'https:') return url.origin;
  const privateHost = isIPv4(url.hostname) &&
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(url.hostname);
  return url.protocol === 'http:' && privateHost && url.port === '8878' ? url.origin : null;
}

function accessUrl(target) {
  const url = URL.parse(target);
  return url?.protocol === 'https:' && !url.port && !url.username && !url.password &&
    /^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(url.hostname) && url.pathname.startsWith('/cdn-cgi/access/');
}

export function linkedWorkspace(configFile, onClose) {
  let window = null;
  let activeOrigin = null;
  let identityOrigin = null;
  const isolated = session.fromPartition('persist:clipy-workspace');
  function allows(target) {
    const url = URL.parse(target);
    if (!url || !activeOrigin) return false;
    if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
    const origin = url.origin.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:');
    return origin === activeOrigin || (origin === identityOrigin && accessUrl(target));
  }
  isolated.webRequest.onBeforeRequest((details, done) => done({ cancel: !allows(details.url) }));
  isolated.setPermissionCheckHandler((_web, permission, origin) => origin === activeOrigin && ['media', 'notifications'].includes(permission));
  isolated.setPermissionRequestHandler((_web, permission, done, detail) => {
    done(allows(detail.requestingUrl || '') && (permission === 'notifications' || (permission === 'media' && detail.mediaTypes?.every((kind) => kind === 'audio'))));
  });

  function selected() {
    try { return workspaceOrigin(readFileSync(configFile, 'utf8')); } catch { return null; }
  }

  function show() {
    if (!window || window.isDestroyed()) return false;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    return true;
  }

  async function open(value) {
    const origin = workspaceOrigin(value);
    if (!origin) throw new Error('Use the workspace address shown on your other computer, including http:// or https://.');
    if (origin === activeOrigin && show()) return;
    window?.destroy();
    activeOrigin = origin;
    identityOrigin = null;
    const next = new BrowserWindow({
      title: 'Clipy · Linked workspace', width: 1136, height: 800, minWidth: 420, minHeight: 460,
      show: false, backgroundColor: '#0f0e0c',
      webPreferences: { session: isolated, contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false },
    });
    window = next;
    next.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    next.webContents.on('will-navigate', (event, target) => { if (!allows(target)) event.preventDefault(); });
    next.webContents.on('will-redirect', (event, target, _samePage, mainFrame) => {
      if (mainFrame && origin.startsWith('https:') && !identityOrigin && accessUrl(target)) identityOrigin = new URL(target).origin;
      if (!allows(target)) event.preventDefault();
    });
    next.on('page-title-updated', (event) => event.preventDefault());
    next.on('closed', () => {
      if (window !== next) return;
      window = null;
      activeOrigin = null;
      identityOrigin = null;
      onClose();
    });
    try {
      await next.loadURL(origin + '/?surface=desktop');
      if (window !== next) return;
      writeFileSync(configFile, origin, { mode: 0o600 });
      show();
    } catch {
      next.destroy();
      throw new Error('Could not reach the other computer. Check that Clipy is running there and that both computers are on your local or private network.');
    }
  }

  async function forget() {
    const origin = selected();
    window?.destroy();
    if (origin) await isolated.clearStorageData({ origin, storages: ['cookies', 'localstorage', 'serviceworkers', 'cachestorage'] });
    writeFileSync(configFile, '', { mode: 0o600 });
  }

  return { selected, show, open, forget };
}

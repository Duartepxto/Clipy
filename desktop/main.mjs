// Clipy — processo principal do Electron.
// Arranca o servidor local dentro da app e abre a janela do mapa.
import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const devUrl = process.env.CLIPY_DEV_URL || null;
const isMac = process.platform === 'darwin';

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('com.clipy.app');

let win = null;
let server = null;

async function startLocalServer() {
  const { startServer } = await import(pathToUrl(join(here, 'dist', 'server.mjs')));
  const appDir = join(here, 'dist', 'app');
  const preferred = Number(process.env.CLIPY_PORT) || 8877;
  try {
    return await startServer({ port: preferred, appDir: existsSync(appDir) ? appDir : null });
  } catch {
    // porta ocupada (outro Clipy, ou servidor de desenvolvimento): usa uma livre
    return startServer({ port: 0, appDir: existsSync(appDir) ? appDir : null });
  }
}

function pathToUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').replace(/^\/+/, '');
}

function createWindow(url) {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    backgroundColor: '#0f0e0c',
    title: 'Clipy',
    icon: join(here, 'build', isMac ? 'icon.png' : 'icon.ico'),
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 14 },
    titleBarOverlay: isMac ? undefined : { color: '#0f0e0c', symbolColor: '#a09a8d', height: 42 },
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  // CLIPY_CAPTURE=ficheiro.png grava a janela (testes, README e trailer)
  if (process.env.CLIPY_CAPTURE) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const { writeFileSync } = await import('node:fs');
        // CLIPY_CAPTURE_FRAMES=n grava n fotogramas (ficheiro com %03d) para GIFs
        const frames = Number(process.env.CLIPY_CAPTURE_FRAMES) || 1;
        const every = Number(process.env.CLIPY_CAPTURE_INTERVAL) || 80;
        for (let i = 0; i < frames; i++) {
          const img = await win.webContents.capturePage();
          const out = frames > 1 ? process.env.CLIPY_CAPTURE.replace('%03d', String(i).padStart(3, '0')) : process.env.CLIPY_CAPTURE;
          writeFileSync(out, img.toPNG());
          if (frames > 1) await new Promise((r) => setTimeout(r, every));
        }
        if (process.env.CLIPY_CAPTURE_QUIT) app.quit();
      }, Number(process.env.CLIPY_CAPTURE_DELAY) || 4000);
    });
  }
  // links externos abrem no browser; a janela nunca navega para fora do Clipy
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target) && !target.startsWith(url)) void shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, target) => {
    if (!target.startsWith(url)) { e.preventDefault(); if (/^https?:\/\//.test(target)) void shell.openExternal(target); }
  });
  void win.loadURL(url + (process.env.CLIPY_OPEN || ''));
}

function menu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'Ver', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── ponte para a interface (preload) ──
ipcMain.handle('clipy:pickFolder', async (_e, defaultPath) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('clipy:pickFiles', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('clipy:openPath', (_e, p) => (typeof p === 'string' ? shell.openPath(p) : null));
ipcMain.handle('clipy:revealPath', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
ipcMain.handle('clipy:openExternal', (_e, u) => { if (typeof u === 'string' && /^https?:\/\//.test(u)) return shell.openExternal(u); });

ipcMain.handle('clipy:launchAtLogin', (_e, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); });

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  menu();
  // "mostrar o ecrã": o pedido de captura usa o seletor do sistema
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0] })).catch(() => cb({}));
  }, { useSystemPicker: true });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['notifications', 'clipboard-sanitized-write', 'media', 'display-capture'].includes(permission)));

  server = await startLocalServer();
  createWindow(devUrl || server.url);
  // atalho global para trazer o Clipy para a frente
  globalShortcut.register('CommandOrControl+Shift+Space', () => { if (win) { win.show(); win.focus(); } });
});

app.on('window-all-closed', () => { if (!isMac) app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length && server) createWindow(devUrl || server.url); });
app.on('will-quit', () => { globalShortcut.unregisterAll(); server?.close(); });

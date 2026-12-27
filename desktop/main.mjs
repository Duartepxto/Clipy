// Clipy — processo principal do Electron.
// Arranca o servidor local dentro da app e abre a janela do mapa.
import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, safeStorage, screen, session, shell, Tray } from 'electron';
import { existsSync } from 'node:fs';
import { linkedWorkspace, workspaceInvite } from './workspace.mjs';
import { syncedWorkspace } from './sync-workspace.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const devUrl = process.env.CLIPY_DEV_URL || null;
const isMac = process.platform === 'darwin';

// a gravar, a janela nunca pode abrandar mesmo atrás de outras (o Windows pára de pintar janelas tapadas)
if (process.env.CLIPY_RECORD || process.env.CLIPY_CAPTURE) {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}
// as páginas que os agentes mostram usam a scroll bar do sistema: assim fica só a barrinha, sem calha nem setas
app.commandLine.appendSwitch('enable-features', 'OverlayScrollbar');
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('com.clipy.app');

let win = null;
let quick = null;       // a barra rápida: uma janela pequena, por cima de tudo
let quickUrl = '';
let quickTimer;
let pendingOpen = null; // o que a barra pediu para abrir enquanto a janela principal carregava
let server = null;
let tray = null;
let workspace = null;
let updater = null;
let pendingInvite = null;
let quitting = false;
let syncWorkspace = null;
let snapshotWorkspace = null;
let syncTimer;
let creationTimer;
let afterTurnTimer;
let stopTurnEvents;
let skipExitSync = false;
let queuedSyncOpen = false;
const showWindow = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };

async function startLocalServer(syncPaths) {
  const browserHelper = join(process.resourcesPath, 'optional', 'agent-browser.exe');
  if (process.platform === 'win32' && existsSync(browserHelper)) process.env.CLIPY_BROWSER_EXECUTABLE = browserHelper;
  const options = syncPaths && {
    CLIPY_HOME: syncPaths.home, CLIPY_WORKSPACE: syncPaths.projects,
    CLIPY_KEYS_FILE: syncWorkspace.keyFile, CLIPY_SYNCED: '1',
  };
  const original = Object.fromEntries(Object.keys(options || {}).map((key) => [key, process.env[key]]));
  Object.assign(process.env, options || {});
  let bundled;
  try { bundled = await import(pathToUrl(join(here, 'dist', 'server.mjs'))); }
  finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  const { startServer, createUpdater, workspaceSnapshotStamp, onWorkspaceTurnEnded } = bundled;
  snapshotWorkspace = workspaceSnapshotStamp;
  if (syncPaths) syncTimer = setInterval(() => void backgroundSync(), 60_000);
  creationTimer = setInterval(() => void continueSyncSetup(), 3000);
  stopTurnEvents = onWorkspaceTurnEnded(() => {
    clearTimeout(afterTurnTimer);
    afterTurnTimer = setTimeout(() => {
      void continueSyncSetup();
      if (syncPaths) void backgroundSync();
    }, 1300);
  });
  updater = createUpdater(app.getVersion());
  const appDir = join(here, 'dist', 'app');
  const preferred = Number(process.env.CLIPY_PORT) || 8877;
  if (process.platform === 'win32') {
    // npm/Node installed by Setup may not be in the environment inherited from Explorer yet.
    const additional = [process.env.ProgramFiles && join(process.env.ProgramFiles, 'nodejs'), process.env.APPDATA && join(process.env.APPDATA, 'npm')].filter(Boolean);
    process.env.Path += ';' + additional.join(';');
  }
  // o telemóvel pode ver o ecrã (se ligares em Definições → Telemóvel): fotografa-o o Electron
  const captureScreen = async () => {
    const [s] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1600, height: 1000 } });
    if (!s || s.thumbnail.isEmpty()) throw new Error('The system didn’t allow capturing the screen.');
    return s.thumbnail.toJPEG(72);
  };
  // palavras-passe guardadas: cifradas pelo sistema com a tua conta do computador
  const vault = safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
    ? { encrypt: (text) => safeStorage.encryptString(text).toString('base64'), decrypt: (data) => safeStorage.decryptString(Buffer.from(data, 'base64')) } : null;
  const opts = { vault, appDir: existsSync(appDir) ? appDir : null, captureScreen, workspace: () => workspace.transport() };
  try {
    return await startServer({ port: preferred, ...opts });
  } catch {
    // porta ocupada (outro Clipy, ou servidor de desenvolvimento): usa uma livre
    return startServer({ port: 0, ...opts });
  }
}

function pathToUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').replace(/^\/+/, '');
}

function createWindow(url) {
  const origin = new URL(process.env.CLIPY_LOAD || url).origin;
  win = new BrowserWindow({
    width: Number(process.env.CLIPY_SIZE?.split('x')[0]) || 1360,
    height: Number(process.env.CLIPY_SIZE?.split('x')[1]) || 860,
    minWidth: process.env.CLIPY_SIZE ? 320 : 960,
    minHeight: process.env.CLIPY_SIZE ? 320 : 620,
    show: false,
    backgroundColor: '#0a0908',
    title: 'Clipy',
    icon: join(here, 'assets', isMac ? 'icon.png' : 'icon.ico'),
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 16 },
    titleBarOverlay: isMac ? undefined : { color: '#0a0908', symbolColor: '#a09a8d', height: 45 },
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !(process.env.CLIPY_RECORD || process.env.CLIPY_CAPTURE),
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });
  // fechar a janela não pára os agentes nem as rotinas: o Clipy fica na bandeja (Windows/Linux)
  win.on('close', (e) => {
    if (quitting || isMac || process.env.CLIPY_CAPTURE || process.env.CLIPY_RECORD) return;
    e.preventDefault();
    win.hide();
    if (!tray) return;
    tray.displayBalloon?.({ title: 'Clipy is still running', content: 'Your agents and routines keep working. To quit, use the tray icon.', iconType: 'info' });
  });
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
    if (/^https?:\/\//.test(target) && URL.parse(target)?.origin !== origin) void shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, target) => {
    if (URL.parse(target)?.origin !== origin) { e.preventDefault(); if (/^https?:\/\//.test(target)) void shell.openExternal(target); }
  });
  // CLIPY_RECORD=pasta grava cada fotograma pintado (para vídeos do site e do trailer);
  // CLIPY_SCRIPT=ficheiro.json corre passos [ms, código] na página durante a gravação
  if (process.env.CLIPY_RECORD) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const { mkdirSync, readFileSync, promises: fsp } = await import('node:fs');
        const dir = process.env.CLIPY_RECORD;
        mkdirSync(dir, { recursive: true });
        const t0 = Date.now();
        let n = 0;
        win.webContents.beginFrameSubscription(false, (image) => {
          const ms = Date.now() - t0;
          void fsp.writeFile(join(dir, `${String(ms).padStart(7, '0')}-${String(n++).padStart(5, '0')}.jpg`), image.toJPEG(90));
        });
        // um fotograma de partida mesmo que nada mude
        win.webContents.invalidate();
        const steps = process.env.CLIPY_SCRIPT ? JSON.parse(readFileSync(process.env.CLIPY_SCRIPT, 'utf8')) : [];
        for (const [at, code] of steps) setTimeout(() => { win.webContents.executeJavaScript(code).catch(() => undefined); }, at);
        setTimeout(() => { win.webContents.endFrameSubscription(); if (process.env.CLIPY_CAPTURE_QUIT) { quitting = true; app.quit(); } }, Number(process.env.CLIPY_RECORD_MS) || 8000);
      }, Number(process.env.CLIPY_RECORD_DELAY) || 3000);
    });
  }
  void win.loadURL(process.env.CLIPY_LOAD || url + (process.env.CLIPY_OPEN || ''));
}

// ── barra rápida ──
// A mesma app com #quick, numa janela sem moldura. Nasce na primeira vez que a chamas e depois só
// se esconde, para abrir logo. Quem anima a entrada e a saída é a página.
function createQuick(url) {
  const origin = new URL(url).origin;
  quick = new BrowserWindow({
    width: 760, height: 600, show: false, frame: false, transparent: true, hasShadow: false, resizable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    title: 'Clipy', icon: join(here, 'assets', isMac ? 'icon.png' : 'icon.ico'),
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  quick.setAlwaysOnTop(true, 'pop-up-menu');
  if (isMac) quick.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  quick.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target) && URL.parse(target)?.origin !== origin) void shell.openExternal(target);
    return { action: 'deny' };
  });
  quick.webContents.on('will-navigate', (e) => e.preventDefault());
  quick.on('blur', leaveQuick);
  quick.on('closed', () => { clearTimeout(quickTimer); quick = null; });
}
function leaveQuick() {
  if (!quick || quick.isDestroyed() || !quick.isVisible()) return;
  quick.webContents.send('clipy:quickLeave');
  clearTimeout(quickTimer);
  quickTimer = setTimeout(hideQuick, 400); // se a página não responder, fecha na mesma
}
function hideQuick() {
  clearTimeout(quickTimer);
  if (quick && !quick.isDestroyed()) quick.hide();
}
async function toggleQuick() {
  if (!server || !workspace) return;
  if (quick?.isVisible()) { leaveQuick(); return; }
  const url = new URL(workspaceUrl(!!workspace.transport()));
  url.hash = 'quick&noopen&notour';
  if (!quick) createQuick(url.href);
  if (quickUrl !== url.href || quick.webContents.getURL() !== url.href) {
    quickUrl = url.href;
    try { await quick.loadURL(url.href); } catch { quickUrl = ''; showWindow(); return; }
  }
  if (!quick) return;
  // no ecrã onde está o rato
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const height = Math.min(600, area.height);
  quick.setBounds({ x: Math.round(area.x + (area.width - 760) / 2), y: Math.round(area.y + Math.min(area.height * 0.16, area.height - height)), width: 760, height });
  quick.show();
  quick.focus();
  quick.webContents.send('clipy:quickEnter');
}
const fromQuick = (event) => !!quick && !quick.isDestroyed() && event.sender === quick.webContents && event.senderFrame === quick.webContents.mainFrame;
ipcMain.handle('clipy:quickHide', (event) => { if (fromQuick(event)) hideQuick(); });
// abre na janela principal o que se escolheu na barra
ipcMain.handle('clipy:quickOpen', (event, target) => {
  if (!fromQuick(event)) return;
  pendingOpen = target && typeof target.agentId === 'string'
    ? { agentId: target.agentId, threadId: typeof target.threadId === 'string' ? target.threadId : null, call: target.call === true } : null;
  hideQuick();
  if (!win) createWindow(workspaceUrl(!!workspace.transport()));
  else {
    showWindow();
    if (pendingOpen && !win.webContents.isLoadingMainFrame()) win.webContents.send('clipy:open');
  }
});
ipcMain.handle('clipy:takeOpen', (event) => {
  if (!fromMainFrame(event)) return null;
  const target = pendingOpen;
  pendingOpen = null;
  return target;
});
// a barra de título do Windows acompanha o tema
ipcMain.handle('clipy:chrome', (event, color, symbolColor) => {
  if (!fromMainFrame(event) || ![color, symbolColor].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return;
  win.setBackgroundColor(color);
  if (!isMac) win.setTitleBarOverlay?.({ color, symbolColor, height: 45 });
});

function workspaceUrl(linked) {
  const url = new URL(linked ? server.url : devUrl || server.url);
  if (linked) { url.searchParams.set('workspace', 'linked'); url.hash = 'noopen'; }
  return url.href;
}
async function showWorkspace(linked) {
  if (win && !win.isDestroyed()) await win.loadURL(workspaceUrl(linked));
  showWindow();
}
function showLocalWorkspace() {
  if (syncWorkspace?.status().active) {
    void switchSyncedWorkspace(false).catch((error) => dialog.showErrorBox('Clipy workspace', error.message));
    return;
  }
  workspace.local();
  void showWorkspace(false);
}
function restartWorkspace() {
  skipExitSync = true;
  app.relaunch();
  app.quit();
}
async function backgroundSync() {
  if (!snapshotWorkspace || syncWorkspace.busy() || quitting) return;
  await syncWorkspace.sync(snapshotWorkspace).catch(() => {});
}
async function continueSyncSetup() {
  if (!snapshotWorkspace || quitting) return;
  if (queuedSyncOpen && !syncWorkspace.busy() && snapshotWorkspace() !== null) {
    queuedSyncOpen = false;
    restartWorkspace();
    return;
  }
  if (syncWorkspace.status().pending) await syncWorkspace.advanceCreation(snapshotWorkspace).catch(() => {});
}
async function openWorkspaceWindow() {
  if (syncWorkspace?.status().active && snapshotWorkspace && !syncWorkspace.busy() && !workspace.transport()) {
    const result = await syncWorkspace.sync(snapshotWorkspace).catch(() => null);
    if (result?.restart && snapshotWorkspace() !== null) { restartWorkspace(); return; }
  }
  showWindow();
}
async function switchSyncedWorkspace(active) {
  if (syncWorkspace.busy()) throw new Error('Wait for the workspace sync to finish.');
  if (active && syncWorkspace.status().active) {
    workspace.local();
    return showWorkspace(false);
  }
  if (!active) {
    if (snapshotWorkspace() === null) throw new Error('Wait for active agents to finish before switching workspaces.');
    await syncWorkspace.sync(snapshotWorkspace);
  }
  await syncWorkspace.activate(active);
  if (active && snapshotWorkspace() === null) { queuedSyncOpen = true; return; }
  queuedSyncOpen = false;
  setImmediate(restartWorkspace);
}
function openSavedWorkspace() {
  if (workspace.restore()) void showWorkspace(true);
  else receiveInvite(workspace.description()?.origin || '');
}
function receiveInvite(value) {
  pendingInvite = value || '';
  if (win && !win.isDestroyed()) {
    showWindow();
    if (!win.webContents.isLoadingMainFrame()) win.webContents.send('clipy:workspaceInvite', pendingInvite);
  }
}
const inviteIn = (args) => args.find((arg) => arg.startsWith('clipy://workspace') && workspaceInvite(arg));
if (app.isPackaged) app.setAsDefaultProtocolClient('clipy');
pendingInvite = inviteIn(process.argv) || null;
app.on('open-url', (event, value) => {
  event.preventDefault();
  if (value.startsWith('clipy://workspace') && workspaceInvite(value)) receiveInvite(value);
});

function menu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'Workspace', submenu: [
      { label: 'Local workspace', click: showLocalWorkspace },
      { label: 'Open synced workspace', click: () => {
        if (syncWorkspace.status().active) void showWorkspace(false);
        else if (syncWorkspace.status().configured) void switchSyncedWorkspace(true).catch((error) => dialog.showErrorBox('Clipy workspace', error.message));
        else dialog.showMessageBox(win, { message: 'Set up a synced workspace in Settings → Linked devices.' });
      } },
      { label: 'Open linked workspace', click: openSavedWorkspace },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── ponte para a interface (preload) ──
// Só a janela principal (o seu frame de topo) fala com o sistema; iframes, páginas mostradas
// pelos agentes e janelas de outras origens não. Abrir/mostrar ficheiros e o arranque com o
// sistema exigem ainda a origem do próprio Clipy (ver fromLocalWindow).
const fromMainFrame = (event) => !!win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame;
// Programas e scripts não se abrem com um clique: mostra-se a pasta em vez disso.
const RUNNABLE = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|pif|cpl|hta|lnk|url|reg|jar|app|command|sh|scpt)$/i;

ipcMain.handle('clipy:pickFolder', async (event, defaultPath) => {
  if (!fromMainFrame(event)) return null;
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('clipy:pickFiles', async (event) => {
  if (!fromMainFrame(event)) return [];
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('clipy:openPath', (event, p) => {
  if (typeof p !== 'string' || !fromLocalWindow(event)) return null;
  if (RUNNABLE.test(p)) { shell.showItemInFolder(p); return ''; }
  return shell.openPath(p);
});
ipcMain.handle('clipy:revealPath', (event, p) => { if (typeof p === 'string' && fromLocalWindow(event)) shell.showItemInFolder(p); });
ipcMain.handle('clipy:openExternal', (event, u) => { if (typeof u === 'string' && /^https?:\/\//.test(u) && fromMainFrame(event)) return shell.openExternal(u); });

ipcMain.handle('clipy:launchAtLogin', (event, on) => { if (fromLocalWindow(event)) app.setLoginItemSettings({ openAtLogin: !!on }); });

app.on('second-instance', (_event, args) => {
  const invite = inviteIn(args);
  if (invite) receiveInvite(invite);
  else void openWorkspaceWindow();
});

function fromLocalWindow(event) {
  if (!server || !win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return false;
  const origin = URL.parse(event.senderFrame.url)?.origin;
  return origin === new URL(server.url).origin || (devUrl && origin === new URL(devUrl).origin);
}
function updateClient(event) {
  if (!updater || !fromLocalWindow(event)) throw new Error('Open Clipy settings to manage updates.');
  return updater;
}

ipcMain.handle('clipy:checkUpdate', (event) => updateClient(event).check());
ipcMain.handle('clipy:downloadUpdate', (event) => updateClient(event).download());
ipcMain.handle('clipy:installUpdate', async (event) => {
  const path = await updateClient(event).installer();
  const error = await shell.openPath(path);
  if (error) throw new Error('Windows could not open the Clipy installer.');
  app.quit();
});

ipcMain.handle('clipy:linkedWorkspace', (event) => fromLocalWindow(event) ? workspace.description() : null);
ipcMain.handle('clipy:workspaceInvite', (event) => fromLocalWindow(event) ? pendingInvite : null);
ipcMain.handle('clipy:clearWorkspaceInvite', (event) => { if (fromLocalWindow(event)) pendingInvite = null; });
ipcMain.handle('clipy:openWorkspace', async (event, address, code) => {
  if (!fromLocalWindow(event)) throw new Error('Open linked workspaces from Clipy settings.');
  await workspace.pair(address, code, win);
  pendingInvite = null;
  setImmediate(() => void showWorkspace(true));
});
ipcMain.handle('clipy:reconnectWorkspace', async (event) => {
  if (!fromLocalWindow(event)) throw new Error('Open linked workspaces from Clipy settings.');
  if (!await workspace.reconnect(win)) throw new Error('Pair this computer with a desktop invite first.');
  setImmediate(() => void showWorkspace(true));
});
ipcMain.handle('clipy:localWorkspace', (event) => { if (fromLocalWindow(event)) showLocalWorkspace(); });
ipcMain.handle('clipy:forgetWorkspace', (event) => {
  if (!fromLocalWindow(event)) return;
  const wasLinked = !!workspace.transport();
  workspace.forget();
  if (wasLinked) setImmediate(showLocalWorkspace);
});

function syncClient(event) {
  if (!fromLocalWindow(event)) throw new Error('Open Clipy settings to manage workspace sync.');
  return syncWorkspace;
}
ipcMain.handle('clipy:syncStatus', (event) => {
  const status = syncClient(event).status();
  return queuedSyncOpen ? { ...status, opening: true, detail: 'Clipy will open this workspace when active turns finish.' } : status;
});
ipcMain.handle('clipy:syncDefaultFolder', (event) => syncClient(event).defaultFolder());
ipcMain.handle('clipy:syncFolder', async (event, kind) => {
  syncClient(event);
  const result = await dialog.showOpenDialog(win, {
    title: kind === 'join' ? 'Select the synced .clipy folder' : 'Select a sync folder',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: process.env.OneDrive,
  });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle('clipy:syncCreate', async (event, folder, name) => {
  const result = await syncClient(event).queueCreate(folder, name);
  void continueSyncSetup();
  return result;
});
ipcMain.handle('clipy:syncRetry', async (event) => {
  const result = await syncClient(event).retryCreation();
  void continueSyncSetup();
  return result;
});
ipcMain.handle('clipy:syncCancel', (event) => syncClient(event).cancelCreation());
ipcMain.handle('clipy:syncJoin', (event, folder, code) => syncClient(event).connect(folder, code));
ipcMain.handle('clipy:syncOpen', (event) => { syncClient(event); return switchSyncedWorkspace(true); });
ipcMain.handle('clipy:syncCancelOpen', async (event) => {
  const client = syncClient(event);
  if (!queuedSyncOpen) return;
  queuedSyncOpen = false;
  try { await client.activate(false); }
  catch (error) { queuedSyncOpen = true; throw error; }
});
ipcMain.handle('clipy:syncNow', async (event, preferLocal = false) => {
  const client = syncClient(event);
  const result = await client.sync(snapshotWorkspace, { preferLocal: preferLocal === true });
  if (result.restart && snapshotWorkspace() !== null) setImmediate(restartWorkspace);
  return result.status;
});
ipcMain.handle('clipy:syncCopyKey', (event) => {
  const code = syncClient(event).key();
  if (code) clipboard.writeText(code);
});

app.whenReady().then(async () => {
  workspace = linkedWorkspace(join(app.getPath('userData'), 'workspace-session'), join(app.getPath('userData'), 'workspace-address'));
  syncWorkspace = syncedWorkspace();
  const syncPaths = await syncWorkspace.bootstrap();
  menu();
  // "mostrar o ecrã": o pedido de captura usa o seletor do sistema
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0] })).catch(() => cb({}));
  }, { useSystemPicker: true });
  // Microfone, ecrã e notificações só para o frame de topo da janela do Clipy: nunca para iframes
  // (páginas que os agentes mostram) nem para outras janelas.
  const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-sanitized-write', 'media', 'display-capture']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const topFrame = !!win && !win.isDestroyed() && wc === win.webContents && details?.isMainFrame !== false;
    cb(topFrame && ALLOWED_PERMISSIONS.has(permission));
  });

  server = await startLocalServer(syncPaths);
  if (!isMac) {
    // tray.png e tray@2x.png: o Electron escolhe o tamanho certo para o ecrã
    tray = new Tray(nativeImage.createFromPath(join(here, 'assets', 'tray.png')));
    tray.setToolTip('Clipy');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Clipy', click: openWorkspaceWindow }, { label: 'Quick bar', accelerator: 'Ctrl+Shift+Space', click: () => void toggleQuick() }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
    tray.on('click', () => void openWorkspaceWindow());
  }
  const restore = !syncPaths && !process.env.CLIPY_CAPTURE && !process.env.CLIPY_RECORD && workspace.restore();
  createWindow(workspaceUrl(restore));
  // atalho global: a barra rápida, por cima da app onde estiveres
  globalShortcut.register('CommandOrControl+Shift+Space', () => void toggleQuick());
});

app.on('before-quit', (event) => {
  if (!skipExitSync && syncWorkspace?.status().active && snapshotWorkspace && !syncWorkspace.busy() && snapshotWorkspace() !== null) {
    event.preventDefault();
    skipExitSync = true;
    void syncWorkspace.sync(snapshotWorkspace).finally(() => app.quit());
    return;
  }
  quitting = true;
});
app.on('window-all-closed', () => { if (!isMac && quitting) app.quit(); });
app.on('activate', () => {
  if (!win && server) createWindow(workspaceUrl(!syncWorkspace.status().active && workspace.restore()));
});
app.on('will-quit', () => {
  clearInterval(syncTimer);
  clearInterval(creationTimer);
  clearTimeout(afterTurnTimer);
  stopTurnEvents?.();
  globalShortcut.unregisterAll();
  server?.close();
});

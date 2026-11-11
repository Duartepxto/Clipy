// Processo do Electron que grava o trailer fotograma a fotograma (offscreen, 1920×1080).
// Chamado por scripts/render-trailer.mjs com TRAILER_URL, TRAILER_OUT, TRAILER_FPS.
const { app, BrowserWindow } = require('electron');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const out = process.env.TRAILER_OUT;
  const fps = Number(process.env.TRAILER_FPS) || 60;
  const from = Number(process.env.TRAILER_FROM) || 0;
  const to = Number(process.env.TRAILER_TO) || 0;
  mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ width: 1920, height: 1080, show: false, useContentSize: true, webPreferences: { offscreen: true, backgroundThrottling: false } });
  win.webContents.setFrameRate(60);
  let last = null;
  win.webContents.on('paint', (_e, _dirty, image) => { last = image; });
  await win.loadURL(process.env.TRAILER_URL);
  const dur = to || (await win.webContents.executeJavaScript('window.__ready.then(() => window.__duration)'));
  const total = Math.round((dur - from) * fps);
  const nextPaint = () => new Promise((ok) => { last = null; const t0 = Date.now(); const check = () => (last ? ok(last) : Date.now() - t0 > 2000 ? ok(null) : setTimeout(check, 4)); win.webContents.invalidate(); check(); });
  for (let i = 0; i < total; i++) {
    const t = from + i / fps;
    await win.webContents.executeJavaScript(`window.__frame(${t.toFixed(5)}, false)`);
    const img = (await nextPaint()) || (await win.webContents.capturePage());
    writeFileSync(join(out, `${String(i).padStart(5, '0')}.jpg`), img.toJPEG(95));
    if (i % 120 === 0) process.stdout.write(`  ${Math.round((i / total) * 100)}%\n`);
  }
  app.quit();
});

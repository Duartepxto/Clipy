// Android no computador: encontra o SDK, lista telemóveis e emuladores, arranca emuladores
// sem janela e controla o ecrã por adb (toques, teclas, instalar a app do Clipy).
// Se não houver emulador, cria um (descarrega as ferramentas e a imagem do sistema da Google,
// só depois de o utilizador carregar em "Criar emulador").
import { execFile, spawn } from 'node:child_process';
import { closeSync, cpSync, createWriteStream, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { arch, homedir, platform, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HOME } from './store.ts';

const WIN = platform() === 'win32';
const MAC = platform() === 'darwin';
const exe = (n: string) => (WIN ? `${n}.exe` : n);
const bat = (n: string) => (WIN ? `${n}.bat` : n);

// ── onde está o SDK ──
export function sdkRoot(): string | null {
  const guess = [
    process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    WIN ? join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : MAC ? join(homedir(), 'Library', 'Android', 'sdk') : join(homedir(), 'Android', 'Sdk'),
  ].filter((x): x is string => !!x);
  return guess.find((p) => existsSync(join(p, 'platform-tools'))) || guess.find((p) => existsSync(p)) || null;
}
/** Só para testes: CLIPY_ADB_FAKE=ficheiro.mjs troca o adb por um script que finge um aparelho. */
const FAKE = process.env.CLIPY_ADB_FAKE || '';
const tools = () => {
  const sdk = sdkRoot();
  const adb = sdk && existsSync(join(sdk, 'platform-tools', exe('adb'))) ? join(sdk, 'platform-tools', exe('adb')) : 'adb';
  const emulator = sdk && existsSync(join(sdk, 'emulator', exe('emulator'))) ? join(sdk, 'emulator', exe('emulator')) : null;
  const cmd = (n: string) => (sdk && existsSync(join(sdk, 'cmdline-tools', 'latest', 'bin', bat(n))) ? join(sdk, 'cmdline-tools', 'latest', 'bin', bat(n)) : null);
  return { sdk, adb: FAKE ? process.execPath : adb, emulator, sdkmanager: cmd('sdkmanager'), avdmanager: cmd('avdmanager') };
};
/** O Java do Android Studio, se o sistema não tiver um. */
function javaEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  if (env.JAVA_HOME) return env;
  const jbr = WIN ? 'C:\\Program Files\\Android\\Android Studio\\jbr' : MAC ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home' : join(homedir(), 'android-studio', 'jbr');
  if (existsSync(jbr)) env.JAVA_HOME = jbr;
  return env;
}

interface RunOut { out: string; err: string; code: number }
function run(cmd: string, args: string[], o: { timeout?: number; input?: string; env?: NodeJS.ProcessEnv } = {}): Promise<RunOut> {
  return new Promise((ok) => {
    const p = execFile(cmd, cmd === process.execPath && FAKE ? [FAKE, ...args] : args, { timeout: o.timeout ?? 8000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: o.env, shell: WIN && cmd.endsWith('.bat') }, (e, out, err) => {
      ok({ out: String(out || ''), err: String(err || ''), code: e ? (typeof (e as { code?: unknown }).code === 'number' ? (e as { code: number }).code : 1) : 0 });
    });
    if (o.input) { p.stdin?.write(o.input); p.stdin?.end(); }
  });
}
const adbRaw = (serial: string | null, args: string[], timeout = 8000) =>
  new Promise<Buffer>((ok, bad) => {
    const a = tools().adb;
    execFile(a, [...(FAKE ? [FAKE] : []), ...(serial ? ['-s', serial] : []), ...args], { timeout, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer', windowsHide: true }, (e, out) => (e ? bad(e) : ok(out as unknown as Buffer)));
  });

// ── ler o que o adb e o emulador dizem (separado, para se poder testar) ──
export interface AdbDevice { serial: string; state: string; model: string; emulator: boolean }
export function parseDevices(text: string): AdbDevice[] {
  const out: AdbDevice[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith('*') || /^List of devices/i.test(l)) continue;
    const [serial, state, ...rest] = l.split(/\s+/);
    if (!serial || !state) continue;
    out.push({ serial, state, model: (rest.find((x) => x.startsWith('model:')) || '').slice(6).replace(/_/g, ' '), emulator: serial.startsWith('emulator-') });
  }
  return out;
}
export function parseAvds(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[\w.-]+$/.test(l) && !/^(INFO|WARNING|ERROR)$/i.test(l));
}
export interface SystemImage { id: string; api: number; variant: string; abi: string }
export function systemImages(): SystemImage[] {
  const sdk = sdkRoot();
  const base = sdk && join(sdk, 'system-images');
  if (!base || !existsSync(base)) return [];
  const out: SystemImage[] = [];
  for (const a of readdirSync(base)) for (const v of existsSync(join(base, a)) ? readdirSync(join(base, a)) : []) for (const abi of readdirSync(join(base, a, v))) {
    if (existsSync(join(base, a, v, abi, 'system.img')) || existsSync(join(base, a, v, abi, 'package.xml'))) out.push({ id: `system-images;${a};${v};${abi}`, api: Number(a.replace(/\D/g, '')) || 0, variant: v, abi });
  }
  return out.sort((x, y) => y.api - x.api);
}
/** A arquitetura do sistema que corre bem neste computador (Apple Silicon usa arm64). */
export const wantedAbi = () => (MAC && arch() === 'arm64' ? 'arm64-v8a' : 'x86_64');

// ── estado ──
export interface AndroidDevice extends AdbDevice { avd: string | null; booted: boolean }
export interface Job { step: string; log: string[]; done: boolean; error?: string; pct?: number; startedAt: number }
export interface AndroidStatus {
  sdk: string | null; adb: boolean; emulator: boolean; cmdline: boolean;
  accel: { ok: boolean; text: string } | null;
  avds: { name: string; serial: string | null; booting: boolean }[];
  /** o último arranque falhou: porquê */
  startError?: string | null;
  devices: AndroidDevice[];
  images: string[];
  job: Job | null;
}
let job: Job | null = null;
let accel: AndroidStatus['accel'] = null;
const starting = new Map<string, number>();
/** porque é que o último arranque de um emulador falhou (o painel mostra) */
let lastStartError: string | null = null;
let cache: { at: number; value: AndroidStatus } | null = null;

export async function status(force = false): Promise<AndroidStatus> {
  if (!force && cache && Date.now() - cache.at < 1200) return { ...cache.value, job };
  const t = tools();
  let adbOk = false;
  let devices: AndroidDevice[] = [];
  const dev = await run(t.adb, ['devices', '-l'], { timeout: 6000 });
  if (dev.code === 0 || /List of devices/.test(dev.out)) {
    adbOk = true;
    devices = await Promise.all(parseDevices(dev.out).map(async (d) => {
      let avd: string | null = null;
      let booted = d.state === 'device' && !d.emulator;
      if (d.emulator && d.state === 'device') {
        avd = parseAvds((await run(t.adb, ['-s', d.serial, 'emu', 'avd', 'name'], { timeout: 3000 })).out.replace(/\bOK\b/g, ''))[0] || null;
        booted = (await run(t.adb, ['-s', d.serial, 'shell', 'getprop', 'sys.boot_completed'], { timeout: 3000 })).out.trim() === '1';
      }
      return { ...d, avd, booted };
    }));
  }
  const names = t.emulator ? parseAvds((await run(t.emulator, ['-list-avds'], { timeout: 8000 })).out) : [];
  for (const [n, at] of starting) if (Date.now() - at > 180_000 || devices.some((d) => d.avd === n && d.booted)) starting.delete(n);
  const value: AndroidStatus = {
    sdk: t.sdk, adb: adbOk, emulator: !!t.emulator, cmdline: !!t.sdkmanager && !!t.avdmanager, accel,
    avds: names.map((name) => ({ name, serial: devices.find((d) => d.avd === name)?.serial || null, booting: starting.has(name) })),
    devices, images: systemImages().map((i) => i.id), job, startError: lastStartError,
  };
  cache = { at: Date.now(), value };
  return value;
}

/** Vê se o computador acelera emuladores (Hyper-V / WHPX no Windows, KVM no Linux). */
export async function checkAccel(): Promise<NonNullable<AndroidStatus['accel']>> {
  const t = tools();
  if (!t.emulator) return (accel = { ok: false, text: 'No emulator installed.' });
  const r = await run(t.emulator, ['-accel-check'], { timeout: 15000 });
  const lines = (r.out + r.err).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const text = lines.find((l) => /usable|installed|not |unable|error|WHPX|HAXM|KVM|Hyper/i.test(l)) || lines[lines.length - 1] || '';
  accel = { ok: r.code === 0, text };
  return accel;
}

// ── emuladores ──
export async function startAvd(name: string): Promise<void> {
  const t = tools();
  if (!t.emulator) throw new Error('The Android emulator isn’t installed.');
  if (!/^[\w.-]+$/.test(name)) throw new Error('Invalid emulator name.');
  if (starting.has(name)) return;
  const st = await status(true);
  if (st.avds.find((a) => a.name === name)?.serial) return;
  // o que o emulador escreve fica num registo: se parar durante o arranque, o painel mostra porquê
  const logFile = join(HOME, 'logs', 'emulator.log');
  mkdirSync(dirname(logFile), { recursive: true });
  const fd = openSync(logFile, 'w');
  const child = spawn(t.emulator, ['-avd', name, '-no-snapshot-save', '-no-boot-anim', '-no-audio', '-no-window', '-gpu', 'swiftshader_indirect'], { detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  child.unref();
  closeSync(fd);
  starting.set(name, Date.now());
  lastStartError = null;
  // no Windows o emulator.exe lança o qemu e sai; confirma ao fim de 20 s que o qemu continua vivo
  setTimeout(() => {
    void status(true).then((st) => {
      if (st.avds.find((a) => a.name === name)?.serial || !starting.has(name)) return;
      const text = existsSync(logFile) ? readFileSync(logFile, 'utf8').replace(/\x1b\[[0-9;]*m/g, '') : '';
      const err = text.split(/\r?\n/).filter((l) => /^(ERROR|FATAL|PANIC)|error:/i.test(l.trim())).pop();
      if (err || /shutdown gracefully|exiting|removeAll/i.test(text)) {
        starting.delete(name);
        lastStartError = err?.replace(/^(ERROR|FATAL|PANIC)\s*\|\s*/, '').slice(0, 300) || 'The emulator stopped while starting. See logs/emulator.log in Clipy’s folder.';
        cache = null;
      }
    }).catch(() => {});
  }, 20_000).unref();
  cache = null;
}
export async function stopEmulator(serial: string): Promise<void> {
  await run(tools().adb, ['-s', serial, 'emu', 'kill'], { timeout: 5000 });
  cache = null;
}

// ── ecrã e entrada ──
const need = async (serial: string) => {
  if (!/^[\w.:-]+$/.test(serial)) throw new Error('invalid device');
  const st = await status();
  const d = st.devices.find((x) => x.serial === serial && x.state === 'device');
  if (!d) throw new Error('device not found');
  return d;
};
export async function firstDevice(): Promise<string | null> {
  return (await status()).devices.find((d) => d.state === 'device' && d.booted)?.serial || null;
}
/**
 * O ecrã em PNG. Num emulador pede-se a imagem à consola do próprio emulador (~300 ms): o
 * screencap dentro do Android comprime no CPU emulado e pode levar 20–30 s. Telemóveis reais
 * usam o screencap, que lá é rápido.
 */
let shots = 0;
export async function screen(serial: string): Promise<Buffer> {
  const d = await need(serial);
  if (d.emulator && !FAKE) {
    const file = join(tmpdir(), `clipy-screen-${serial.replace(/[^\w-]/g, '')}-${process.pid}-${++shots}.png`);
    try {
      await adbRaw(serial, ['emu', 'screenrecord', 'screenshot', file], 8000);
      const png = readFileSync(file);
      rmSync(file, { force: true });
      if (png.length > 8 && png.readUInt32BE(0) === 0x89504e47) return png;
    } catch { /* volta ao screencap */ }
  }
  return adbRaw(serial, ['exec-out', 'screencap', '-p'], 30_000);
}
const KEYS: Record<string, number> = { home: 3, back: 4, recents: 187, power: 26, 'volume-up': 24, 'volume-down': 25, enter: 66, delete: 67, menu: 82 };
export type PhoneInput =
  | { type: 'tap'; x: number; y: number }
  | { type: 'swipe'; x: number; y: number; x2: number; y2: number; ms?: number }
  | { type: 'key'; key: string }
  | { type: 'text'; text: string };
export async function input(serial: string, i: PhoneInput): Promise<void> {
  await need(serial);
  const n = (v: unknown) => String(Math.max(0, Math.round(Number(v) || 0)));
  let args: string[];
  if (i.type === 'tap') args = ['input', 'tap', n(i.x), n(i.y)];
  else if (i.type === 'swipe') args = ['input', 'swipe', n(i.x), n(i.y), n(i.x2), n(i.y2), n(Math.min(2000, Math.max(50, i.ms ?? 250)))];
  else if (i.type === 'key') {
    const k = KEYS[i.key];
    if (!k) throw new Error('unknown key');
    args = ['input', 'keyevent', String(k)];
  } else {
    // só caracteres que o shell do telemóvel não interpreta
    if (!/^[A-Za-z0-9 .,_@:/-]{1,200}$/.test(i.text)) throw new Error('Only letters, numbers and . , _ @ : / - on the emulator keyboard.');
    args = ['input', 'text', i.text.replace(/ /g, '%s')];
  }
  await adbRaw(serial, ['shell', ...args], 6000);
}
export async function installApk(serial: string, apk: string): Promise<void> {
  await need(serial);
  if (!existsSync(apk)) throw new Error('The Android app isn’t on this computer. Run "pnpm android".');
  const r = await run(tools().adb, ['-s', serial, 'install', '-r', apk], { timeout: 90_000 });
  if (r.code !== 0 || !/Success/i.test(r.out)) throw new Error(`Couldn’t install: ${(r.out + r.err).trim().split(/\r?\n/).pop()}`);
}
/** Abre o Clipy no aparelho já emparelhado. O emulador vê o computador em 10.0.2.2; um telemóvel por USB usa adb reverse. */
export async function openClipy(serial: string, code: string, port: number): Promise<string> {
  const d = await need(serial);
  let url = `http://10.0.2.2:${port}`;
  if (!d.emulator) {
    await run(tools().adb, ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`], { timeout: 6000 });
    url = `http://127.0.0.1:${port}`;
  }
  const link = `clipy://pair?u=${encodeURIComponent(url)}&c=${code}`;
  await adbRaw(serial, ['shell', `am start -a android.intent.action.VIEW -d '${link}' app.clipy.phone`], 8000);
  return url;
}

// ── criar um emulador (descarrega ~1,6 GB da Google, só quando o utilizador pede) ──
const CMDLINE = (() => {
  const os = WIN ? 'win' : MAC ? 'mac' : 'linux';
  return `https://dl.google.com/android/repository/commandlinetools-${os}-11076708_latest.zip`;
})();
const log = (j: Job, line: string) => { const l = line.trim(); if (l) j.log = [...j.log.slice(-39), l]; };

async function sh(j: Job, cmd: string, args: string[], input?: string): Promise<void> {
  await new Promise<void>((ok, bad) => {
    const p = spawn(cmd, args, { env: javaEnv(), windowsHide: true, shell: WIN && cmd.endsWith('.bat') });
    const feed = (d: Buffer) => { for (const l of String(d).split(/\r?\n|\r/)) { log(j, l); const m = /(\d{1,3})%/.exec(l); if (m) j.pct = Number(m[1]); } };
    p.stdout.on('data', feed); p.stderr.on('data', feed);
    p.on('error', bad);
    p.on('close', (c) => (c === 0 ? ok() : bad(new Error(`${args[0] || cmd} terminou com erro ${c}`))));
    if (input) { p.stdin.write(input); p.stdin.end(); }
  });
}

export function createEmulator(): Job {
  if (job && !job.done) return job;
  const j: Job = { step: 'Getting ready', log: [], done: false, startedAt: Date.now() };
  job = j;
  void (async () => {
    try {
      const sdk = sdkRoot();
      if (!sdk) throw new Error('Couldn’t find the Android SDK. Install Android Studio and open it once.');
      let t = tools();
      if (!t.sdkmanager || !t.avdmanager) {
        j.step = 'Downloading the Android tools'; j.pct = 0;
        const zip = join(tmpdir(), 'clipy-cmdline-tools.zip');
        const r = await fetch(CMDLINE);
        if (!r.ok || !r.body) throw new Error(`O download das ferramentas falhou (${r.status}).`);
        const total = Number(r.headers.get('content-length')) || 0;
        let got = 0;
        const src = Readable.fromWeb(r.body as never);
        src.on('data', (c: Buffer) => { got += c.length; if (total) j.pct = Math.round((got / total) * 100); });
        await pipeline(src, createWriteStream(zip));
        j.step = 'Installing the tools'; j.pct = undefined;
        const tmp = join(tmpdir(), 'clipy-cmdline-x');
        rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
        // o tar do Windows (bsdtar) lê .zip; o do Git, se vier primeiro no PATH, confunde C:\ com um servidor
        if (WIN) await sh(j, join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', tmp]); else await sh(j, 'unzip', ['-q', zip, '-d', tmp]);
        mkdirSync(join(sdk, 'cmdline-tools'), { recursive: true });
        rmSync(join(sdk, 'cmdline-tools', 'latest'), { recursive: true, force: true });
        cpSync(join(tmp, 'cmdline-tools'), join(sdk, 'cmdline-tools', 'latest'), { recursive: true });
        rmSync(zip, { force: true });
        t = tools();
        if (!t.sdkmanager || !t.avdmanager) throw new Error('The tools didn’t end up in the right place.');
      }
      const abi = wantedAbi();
      const image = `system-images;android-35;google_apis;${abi}`;
      if (!systemImages().some((i) => i.id === image)) {
        j.step = 'Accepting the Android licences'; j.pct = undefined;
        await sh(j, t.sdkmanager, [`--sdk_root=${sdk}`, '--licenses'], 'y\n'.repeat(30));
        j.step = 'Downloading the Android system (~1.5 GB)'; j.pct = 0;
        await sh(j, t.sdkmanager, [`--sdk_root=${sdk}`, image]);
      }
      j.step = 'Creating the emulator'; j.pct = undefined;
      // o perfil mais recente que estas ferramentas conheçam (as versões antigas não têm o pixel_8)
      let made: Error | null = null;
      for (const dev of ['pixel_8', 'pixel_7', 'pixel_6', 'medium_phone', 'pixel']) {
        try { await sh(j, t.avdmanager!, ['create', 'avd', '-n', 'Clipy_Pixel', '-k', image, '-d', dev, '--force'], 'no\n'); made = null; break; } catch (e) { made = e as Error; }
      }
      if (made) throw made;
      j.step = 'Ready';
      j.done = true;
    } catch (e) {
      j.error = (e as Error).message;
      j.done = true;
    } finally { cache = null; }
  })();
  return j;
}

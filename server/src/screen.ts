// Fotografia do ecrã deste computador, para o telemóvel ver o que os agentes estão a fazer.
// Só corre quando o utilizador ligou "Ver o ecrã no telemóvel" (settings.phoneScreen).
// Na app instalada quem fotografa é o Electron (desktopCapturer), a via que o sistema conhece
// e autoriza; sem Electron, só no Mac (screencapture).
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type Capturer = () => Promise<Buffer>;
let capturer: Capturer | null = null;
/** A app do computador (Electron) dá aqui a sua forma de fotografar o ecrã. */
export function setCapturer(fn: Capturer | null) { capturer = fn; }

const run = (cmd: string, args: string[]) => new Promise<void>((ok, fail) => {
  execFile(cmd, args, { timeout: 15_000, windowsHide: true }, (e, _o, err) => (e ? fail(new Error(String(err || e.message).trim().slice(-400))) : ok()));
});

async function fallback(): Promise<Buffer> {
  if (process.platform !== 'darwin') throw new Error('The screen can only be seen with the Clipy app open on the computer.');
  const out = join(tmpdir(), `clipy-screen-${process.pid}.jpg`);
  await run('screencapture', ['-x', '-t', 'jpg', out]);
  const jpg = readFileSync(out);
  rmSync(out, { force: true });
  return jpg;
}

let busy: Promise<Buffer> | null = null;
let last: { at: number; jpg: Buffer } | null = null;

/** Devolve um JPEG do ecrã principal. Pedidos ao mesmo tempo partilham a mesma fotografia. */
export function captureScreen(): Promise<Buffer> {
  if (last && Date.now() - last.at < 600) return Promise.resolve(last.jpg);
  if (busy) return busy;
  busy = (capturer ? capturer() : fallback())
    .then((jpg) => { last = { at: Date.now(), jpg }; return jpg; })
    .finally(() => { busy = null; });
  return busy;
}

// Telemóveis emparelhados: códigos de uso único e uma chave por aparelho.
// A chave nunca é guardada (só o hash) e pode ser revogada a qualquer altura.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { PairedDevice } from '../../shared/types.ts';
import { db, save } from './store.ts';
import { id, now } from './util.ts';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
const CODE_TTL = 5 * 60_000;
const codes = new Map<string, number>();
const failures = new Map<string, number[]>();
let allFailures: number[] = [];
type AccessIdentity = { audience: string; subject: string };
export const clearPairingCodes = () => codes.clear();

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const publicDevice = ({ id: i, name, createdAt, lastSeen }: PairedDevice): PairedDevice => ({ id: i, name, createdAt, lastSeen });

export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

/** Código de 8 letras, válido durante 5 minutos e uma única vez. */
export function createPairingCode(): { code: string; expiresAt: number } {
  clearPairingCodes();
  let code = '';
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  const expiresAt = now() + CODE_TTL;
  codes.set(code, expiresAt);
  return { code, expiresAt };
}

/** Falhas por origem: 6 tentativas por minuto chegam para um humano e travam a força bruta. */
function tooMany(source: string): boolean {
  const cutoff = now() - 60_000;
  allFailures = allFailures.filter((t) => t > cutoff);
  for (const [key, attempts] of failures) {
    const recent = attempts.filter((t) => t > cutoff);
    if (recent.length) failures.set(key, recent);
    else failures.delete(key);
  }
  return allFailures.length >= 24 || (failures.get(source)?.length || 0) >= 6;
}

export class PairError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** Troca um código válido pela chave do aparelho. */
export function claimPairing(rawCode: string, name: string, source = 'local', access?: AccessIdentity): { token: string; device: PairedDevice } {
  if (tooMany(source)) throw new PairError('Too many attempts. Wait a minute.', 429);
  const code = normalizeCode(rawCode);
  const exp = codes.get(code);
  if (!exp || exp <= now()) {
    allFailures.push(now());
    failures.set(source, [...(failures.get(source) || []), now()]);
    throw new PairError('Invalid or expired code. Make a new one on your computer.', 403);
  }
  codes.delete(code);
  const token = randomBytes(24).toString('base64url');
  const device = { id: id('d_'), name: (name || 'Phone').trim().slice(0, 40) || 'Phone', createdAt: now(), lastSeen: now(), tokenHash: hash(token), access };
  db.devices.push(device);
  save(true);
  return { token, device: publicDevice(device) };
}

/** Devolve o aparelho dono da chave (e marca-o como visto). */
export function authenticate(token: string | null | undefined, access?: AccessIdentity): PairedDevice | null {
  if (!token || token.length < 20) return null;
  const h = hash(token);
  const d = db.devices.find((x) => x.tokenHash === h);
  if (!d || d.access?.audience !== access?.audience || d.access?.subject !== access?.subject) return null;
  if (!d.lastSeen || now() - d.lastSeen > 30_000) { d.lastSeen = now(); save(); }
  return publicDevice(d);
}

export const listDevices = (): PairedDevice[] => db.devices.map(publicDevice);

export function removeDevice(deviceId: string): boolean {
  const n = db.devices.length;
  db.devices = db.devices.filter((d) => d.id !== deviceId);
  if (db.devices.length === n) return false;
  save(true);
  return true;
}

export function resetPairingForTests() { clearPairingCodes(); failures.clear(); allFailures = []; }

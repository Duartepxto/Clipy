import type { ClipyRelease } from '../../shared/releases.ts';

// Ponte para o Electron (preload). No browser cai para alternativas simples.
interface DesktopBridge {
  platform: string;
  checkUpdate(): Promise<{ release: ClipyRelease; available: boolean; canInstall: boolean; ready: boolean }>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  linkedWorkspace(): Promise<string | null>;
  openWorkspace(address: string): Promise<void>;
  forgetWorkspace(): Promise<void>;
  pickFolder(defaultPath?: string): Promise<string | null>;
  pickFiles(): Promise<string[]>;
  openPath(p: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  revealPath(p: string): Promise<void>;
  setLaunchAtLogin?(on: boolean): Promise<void>;
}

declare global { interface Window { clipy?: DesktopBridge } }

export const desktop = window.clipy;
export const isDesktop = !!desktop;
export const isMac = (desktop?.platform || navigator.platform).toLowerCase().startsWith('mac') || desktop?.platform === 'darwin';

export async function pickFolder(current?: string): Promise<string | null> {
  if (desktop) return desktop.pickFolder(current);
  const p = window.prompt('Full path of the folder:', current || '');
  return p?.trim() || null;
}

export async function pickFiles(): Promise<string[]> {
  if (desktop) return desktop.pickFiles();
  const p = window.prompt('Full path of the file to attach:');
  return p?.trim() ? [p.trim()] : [];
}

export function openExternal(url: string) {
  if (desktop) void desktop.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export function revealPath(p: string) {
  if (desktop) void desktop.revealPath(p);
}

export function openPath(p: string) {
  if (desktop) void desktop.openPath(p);
}

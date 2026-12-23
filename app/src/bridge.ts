import type { ClipyRelease } from '../../shared/releases.ts';

export interface SyncWorkspaceStatus {
  configured: boolean;
  active: boolean;
  pending: boolean;
  opening?: boolean;
  name?: string;
  folder?: string;
  phase: string;
  detail: string;
  savedAt: number;
}

// Ponte para o Electron (preload). No browser cai para alternativas simples.
interface DesktopBridge {
  platform: string;
  checkUpdate(): Promise<{ release: ClipyRelease; available: boolean; canInstall: boolean; ready: boolean }>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  linkedWorkspace(): Promise<{ origin: string; name: string; paired: boolean } | null>;
  workspaceInvite(): Promise<string | null>;
  clearWorkspaceInvite(): Promise<void>;
  onWorkspaceInvite(callback: (value: string) => void): () => void;
  openWorkspace(address: string, code: string): Promise<void>;
  reconnectWorkspace(): Promise<void>;
  localWorkspace(): Promise<void>;
  forgetWorkspace(): Promise<void>;
  syncStatus(): Promise<SyncWorkspaceStatus>;
  syncDefaultFolder(): Promise<string | null>;
  syncFolder(kind: 'create' | 'join'): Promise<string | null>;
  syncCreate(folder: string, name: string): Promise<SyncWorkspaceStatus>;
  syncRetry(): Promise<SyncWorkspaceStatus>;
  syncCancel(): Promise<SyncWorkspaceStatus>;
  syncJoin(folder: string, code: string): Promise<SyncWorkspaceStatus>;
  syncOpen(): Promise<void>;
  syncCancelOpen(): Promise<void>;
  syncNow(preferLocal?: boolean): Promise<SyncWorkspaceStatus>;
  syncCopyKey(): Promise<void>;
  pickFolder(defaultPath?: string): Promise<string | null>;
  pickFiles(): Promise<string[]>;
  openPath(p: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  revealPath(p: string): Promise<void>;
  quickHide(): Promise<void>;
  quickOpen(target: { agentId: string; threadId?: string | null; call?: boolean }): Promise<void>;
  takeOpen(): Promise<{ agentId: string; threadId: string | null; call: boolean } | null>;
  on(name: 'open' | 'quickEnter' | 'quickLeave', callback: () => void): () => void;
  setChrome(color: string, symbol: string): Promise<void>;
  setLaunchAtLogin?(on: boolean): Promise<void>;
}

declare global { interface Window { clipy?: DesktopBridge } }

export const desktop = window.clipy;
export const isLinkedWorkspace = new URLSearchParams(location.search).get('workspace') === 'linked';
export const isDesktop = !!desktop;
/** esta janela é só a barra rápida */
export const isQuick = location.hash.slice(1).split('&').includes('quick');
export const workspacePath = (path: string) => isLinkedWorkspace ? '/linked' + path : path;
export const isMac = (desktop?.platform || navigator.platform).toLowerCase().startsWith('mac') || desktop?.platform === 'darwin';

export async function pickFolder(current?: string): Promise<string | null> {
  if (isLinkedWorkspace) return null;
  if (desktop) return desktop.pickFolder(current);
  const p = window.prompt('Full path of the folder:', current || '');
  return p?.trim() || null;
}

export async function pickFiles(): Promise<string[]> {
  if (isLinkedWorkspace) return [];
  if (desktop) return desktop.pickFiles();
  const p = window.prompt('Full path of the file to attach:');
  return p?.trim() ? [p.trim()] : [];
}

export function openExternal(url: string) {
  if (desktop) void desktop.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export function revealPath(p: string) {
  if (desktop && !isLinkedWorkspace) void desktop.revealPath(p);
}

export function openPath(p: string) {
  if (desktop && !isLinkedWorkspace) void desktop.openPath(p);
}

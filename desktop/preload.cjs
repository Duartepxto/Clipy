// Ponte mínima e segura entre a interface e o Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('clipy', {
  platform: process.platform,
  checkUpdate: () => ipcRenderer.invoke('clipy:checkUpdate'),
  downloadUpdate: () => ipcRenderer.invoke('clipy:downloadUpdate'),
  installUpdate: () => ipcRenderer.invoke('clipy:installUpdate'),
  linkedWorkspace: () => ipcRenderer.invoke('clipy:linkedWorkspace'),
  workspaceInvite: () => ipcRenderer.invoke('clipy:workspaceInvite'),
  clearWorkspaceInvite: () => ipcRenderer.invoke('clipy:clearWorkspaceInvite'),
  onWorkspaceInvite: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('clipy:workspaceInvite', listener);
    return () => ipcRenderer.removeListener('clipy:workspaceInvite', listener);
  },
  openWorkspace: (address, code) => ipcRenderer.invoke('clipy:openWorkspace', address, code),
  reconnectWorkspace: () => ipcRenderer.invoke('clipy:reconnectWorkspace'),
  localWorkspace: () => ipcRenderer.invoke('clipy:localWorkspace'),
  forgetWorkspace: () => ipcRenderer.invoke('clipy:forgetWorkspace'),
  syncStatus: () => ipcRenderer.invoke('clipy:syncStatus'),
  syncDefaultFolder: () => ipcRenderer.invoke('clipy:syncDefaultFolder'),
  syncFolder: (kind) => ipcRenderer.invoke('clipy:syncFolder', kind),
  syncCreate: (folder, name) => ipcRenderer.invoke('clipy:syncCreate', folder, name),
  syncRetry: () => ipcRenderer.invoke('clipy:syncRetry'),
  syncCancel: () => ipcRenderer.invoke('clipy:syncCancel'),
  syncJoin: (folder, code) => ipcRenderer.invoke('clipy:syncJoin', folder, code),
  syncOpen: () => ipcRenderer.invoke('clipy:syncOpen'),
  syncCancelOpen: () => ipcRenderer.invoke('clipy:syncCancelOpen'),
  syncNow: (preferLocal) => ipcRenderer.invoke('clipy:syncNow', preferLocal),
  syncCopyKey: () => ipcRenderer.invoke('clipy:syncCopyKey'),
  pickFolder: (defaultPath) => ipcRenderer.invoke('clipy:pickFolder', defaultPath),
  pickFiles: () => ipcRenderer.invoke('clipy:pickFiles'),
  openPath: (p) => ipcRenderer.invoke('clipy:openPath', p),
  revealPath: (p) => ipcRenderer.invoke('clipy:revealPath', p),
  openExternal: (u) => ipcRenderer.invoke('clipy:openExternal', u),
  quickHide: () => ipcRenderer.invoke('clipy:quickHide'),
  quickOpen: (target) => ipcRenderer.invoke('clipy:quickOpen', target),
  takeOpen: () => ipcRenderer.invoke('clipy:takeOpen'),
  on: (name, callback) => {
    if (!['open', 'quickEnter', 'quickLeave'].includes(name)) return () => {};
    const listener = () => callback();
    ipcRenderer.on('clipy:' + name, listener);
    return () => ipcRenderer.removeListener('clipy:' + name, listener);
  },
  setChrome: (color, symbol) => ipcRenderer.invoke('clipy:chrome', color, symbol),
  setLaunchAtLogin: (on) => ipcRenderer.invoke('clipy:launchAtLogin', !!on),
});

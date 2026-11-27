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
  pickFolder: (defaultPath) => ipcRenderer.invoke('clipy:pickFolder', defaultPath),
  pickFiles: () => ipcRenderer.invoke('clipy:pickFiles'),
  openPath: (p) => ipcRenderer.invoke('clipy:openPath', p),
  revealPath: (p) => ipcRenderer.invoke('clipy:revealPath', p),
  openExternal: (u) => ipcRenderer.invoke('clipy:openExternal', u),
  setLaunchAtLogin: (on) => ipcRenderer.invoke('clipy:launchAtLogin', !!on),
});

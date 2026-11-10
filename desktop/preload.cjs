// Ponte mínima e segura entre a interface e o Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('clipy', {
  platform: process.platform,
  pickFolder: (defaultPath) => ipcRenderer.invoke('clipy:pickFolder', defaultPath),
  pickFiles: () => ipcRenderer.invoke('clipy:pickFiles'),
  openPath: (p) => ipcRenderer.invoke('clipy:openPath', p),
  revealPath: (p) => ipcRenderer.invoke('clipy:revealPath', p),
  openExternal: (u) => ipcRenderer.invoke('clipy:openExternal', u),
  setLaunchAtLogin: (on) => ipcRenderer.invoke('clipy:launchAtLogin', !!on),
});

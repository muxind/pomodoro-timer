const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  showNotification: (opts) => ipcRenderer.invoke('show-notification', opts),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('set-always-on-top', flag)
});

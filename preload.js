const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('aero', {
  send: (command, value) => ipcRenderer.send('command', command, value),
  listen: (fn) => ipcRenderer.on('update', (_, type, data) => fn(type, data)),
})

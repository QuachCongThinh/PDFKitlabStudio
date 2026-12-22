const { contextBridge, ipcRenderer } = require('electron');

const electronAPI = {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  consumePendingPdfs: () => ipcRenderer.invoke('app:consumePendingPdfs'),
  onOpenExternalPdfs: (callback) => {
    if (typeof callback !== 'function') return () => { };
    const handler = (_event, payloads) => callback(payloads);
    ipcRenderer.on('app:open-external-pdfs', handler);
    return () => ipcRenderer.removeListener('app:open-external-pdfs', handler);
  },
  openPdfDialog: (options = { multiple: true }) =>
    ipcRenderer.invoke('dialog:openPdf', options),
  openImageDialog: () =>
    ipcRenderer.invoke('dialog:openImage'),
  savePdfDialog: (defaultName = 'output.pdf') =>
    ipcRenderer.invoke('dialog:savePdf', defaultName),
  readFileBase64: (filePath) =>
    ipcRenderer.invoke('fs:readFileBase64', filePath),
  writeFileBase64: (filePath, base64Data) =>
    ipcRenderer.invoke('fs:writeFileBase64', filePath, base64Data),
  compressPdfExternal: (inputBase64, preset) =>
    ipcRenderer.invoke('pdf:compressExternal', { inputBase64, preset }),
  readSystemFontBase64: (fontKey) =>
    ipcRenderer.invoke('font:readSystemBase64', fontKey),
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
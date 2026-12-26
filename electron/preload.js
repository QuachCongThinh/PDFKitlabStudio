const { contextBridge, ipcRenderer } = require('electron');

function createSubscription(channel) {
  return (callback) => {
    if (typeof callback !== 'function') return () => { };
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  };
}

const electronAPI = {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  consumePendingPdfs: () => ipcRenderer.invoke('app:consumePendingPdfs'),
  onOpenExternalPdfs: createSubscription('app:open-external-pdfs'),
  onRequestClose: createSubscription('app:request-close'),
  confirmClose: () => ipcRenderer.send('app:confirm-close'),
  openPdfDialog: (options = { multiple: true }) =>
    ipcRenderer.invoke('dialog:openPdf', options),
  openImageDialog: () => ipcRenderer.invoke('dialog:openImage'),
  savePdfDialog: (defaultName = 'output.pdf') =>
    ipcRenderer.invoke('dialog:savePdf', defaultName),
  readFileBase64: (filePath) =>
    ipcRenderer.invoke('fs:readFileBase64', filePath),
  writeFileBase64: (filePath, base64Data) =>
    ipcRenderer.invoke('fs:writeFileBase64', filePath, base64Data),
  overwritePdfFile: (payload) =>
    ipcRenderer.invoke('pdf:overwrite-file', payload),
  getPrinters: () => ipcRenderer.invoke('printer:list'),
  printPdfBytes: (payload) => ipcRenderer.invoke('printer:printPdf', payload),
  compressPdfExternal: (inputBase64, preset = 'ebook') =>
    ipcRenderer.invoke('pdf:compressExternal', { inputBase64, preset }),
  readSystemFontBase64: (fontKey) =>
    ipcRenderer.invoke('font:readSystemBase64', fontKey),
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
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
  compressPdfExternal: (inputBase64, preset = 'ebook') =>
    ipcRenderer.invoke('pdf:compressExternal', { inputBase64, preset }),
  readSystemFontBase64: (fontKey) =>
    ipcRenderer.invoke('font:readSystemBase64', fontKey),

  // Auto-update IPC (chỉ gọi khi main.js đã đăng ký handler tương ứng)
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdateNow: () => ipcRenderer.invoke('update:installNow'),
  onUpdateStatus: createSubscription('update:status'),
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
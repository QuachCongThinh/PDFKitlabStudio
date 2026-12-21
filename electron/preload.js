// const { contextBridge, ipcRenderer } = require('electron');

// const electronAPI = {
//   isElectron: true,
//   openPdfDialog: (options = { multiple: true }) =>
//     ipcRenderer.invoke('dialog:openPdf', options),
//   openImageDialog: () =>
//     ipcRenderer.invoke('dialog:openImage'),
//   savePdfDialog: (defaultName = 'output.pdf') =>
//     ipcRenderer.invoke('dialog:savePdf', defaultName),
//   readFileBase64: (filePath) =>
//     ipcRenderer.invoke('fs:readFileBase64', filePath),
//   writeFileBase64: (filePath, base64Data) =>
//     ipcRenderer.invoke('fs:writeFileBase64', filePath, base64Data),
//   compressPdfExternal: (inputBase64, preset) =>
//     ipcRenderer.invoke('pdf:compressExternal', { inputBase64, preset }),
//   readSystemFontBase64: (fontKey) =>
//     ipcRenderer.invoke('font:readSystemBase64', fontKey),
// };

// contextBridge.exposeInMainWorld('electronAPI', electronAPI);
const { contextBridge, ipcRenderer } = require('electron');

const electronAPI = {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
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
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

let mainWindow;

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, '../assets/icon.ico'),
    path.join(process.cwd(), 'assets/icon.ico'),
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../public/icon.ico'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow() {
  const appIcon = resolveAppIcon();

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../build/index.html'));
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Mở 1 hoặc nhiều file PDF
ipcMain.handle('dialog:openPdf', async (_event, options = {}) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Chọn file PDF',
    properties: options.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  return result.filePaths.map((p) => ({
    path: p,
    name: path.basename(p),
  }));
});

// Mở file ảnh (JPG/PNG) để chèn trang hoặc làm chữ ký
ipcMain.handle('dialog:openImage', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Chọn ảnh (PNG/JPG)',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  return {
    path: filePath,
    name: path.basename(filePath),
    mime: ext === '.png' ? 'image/png' : 'image/jpeg',
    base64: fs.readFileSync(filePath).toString('base64'),
  };
});

// Lưu file PDF
ipcMain.handle('dialog:savePdf', async (_event, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Lưu file PDF',
    defaultPath: defaultName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  return result.canceled ? null : result.filePath;
});

ipcMain.handle('fs:readFileBase64', async (_event, filePath) => {
  return fs.readFileSync(filePath).toString('base64');
});

ipcMain.handle('fs:writeFileBase64', async (_event, filePath, base64Data) => {
  fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
  return { ok: true, filePath };
});

// Nén PDF bằng Ghostscript nếu máy có cài
ipcMain.handle('pdf:compressExternal', async (_event, { inputBase64, preset = 'ebook' }) => {
  const tmpDir = os.tmpdir();
  const stamp = Date.now();
  const inPath = path.join(tmpDir, `pdf_in_${stamp}.pdf`);
  const outPath = path.join(tmpDir, `pdf_out_${stamp}.pdf`);
  const gsBin = process.platform === 'win32' ? 'gswin64c' : 'gs';

  try {
    fs.writeFileSync(inPath, Buffer.from(inputBase64, 'base64'));
    const args = [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=/${preset}`, // screen | ebook | printer | prepress
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      `-sOutputFile=${outPath}`,
      inPath,
    ];

    await new Promise((resolve, reject) => {
      execFile(gsBin, args, { windowsHide: true }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const outBase64 = fs.readFileSync(outPath).toString('base64');
    return { ok: true, engine: 'ghostscript', base64: outBase64 };
  } catch (error) {
    return { ok: false, engine: 'none', message: error.message };
  } finally {
    if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

// Đọc font hệ thống để nhúng tiếng Việt khi xuất PDF
const FONT_PATHS = {
  times: [
    'C:\\Windows\\Fonts\\times.ttf',
    '/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
  ],
  timesBold: [
    'C:\\Windows\\Fonts\\timesbd.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf',
  ],
  arial: [
    'C:\\Windows\\Fonts\\arial.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  ],
  calibri: ['C:\\Windows\\Fonts\\calibri.ttf'],
};

ipcMain.handle('font:readSystemBase64', async (_event, fontKey) => {
  const candidates = FONT_PATHS[fontKey] || FONT_PATHS.times;
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return { ok: true, base64: fs.readFileSync(p).toString('base64') };
    }
  }
  return { ok: false };
});
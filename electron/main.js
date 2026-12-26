const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { autoUpdater } = require('electron-updater');

const isTestMode =
  process.env.QCT_TEST_MODE === '1' ||
  process.argv.includes('--test') ||
  /test/i.test(app.getName());

if (isTestMode) {
  app.setName('PDF Kitlab Studio TEST');
  const testUserData = path.join(app.getPath('appData'), 'PDF Kitlab Studio TEST');
  app.setPath('userData', testUserData);
}

let mainWindow = null;
let rendererReady = false;
let pendingLaunchFiles = [];
let updateCheckInFlight = null;
let allowForceClose = false;

let updateState = {
  state: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
  version: null,
  percent: 0,
  message: '',
};

function extractPdfPathsFromArgv(argv = []) {
  const results = [];
  const seen = new Set();

  for (const arg of argv.slice(1)) {
    if (!arg || typeof arg !== 'string') continue;
    const cleaned = arg.replace(/^"+|"+$/g, '').trim();
    if (!cleaned || cleaned.startsWith('-')) continue;
    if (path.extname(cleaned).toLowerCase() !== '.pdf') continue;

    const resolved = path.resolve(cleaned);
    if (!seen.has(resolved) && fs.existsSync(resolved)) {
      seen.add(resolved);
      results.push(resolved);
    }
  }
  return results;
}

async function readPdfPayload(filePath) {
  const buf = await fs.promises.readFile(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    base64: buf.toString('base64'),
  };
}

async function dispatchExternalPdfPaths(filePaths = []) {
  if (!filePaths.length) return;
  const payloads = [];

  for (const p of filePaths) {
    try {
      payloads.push(await readPdfPayload(p));
    } catch {
      // Bỏ qua file không đọc được
    }
  }
  if (!payloads.length) return;

  if (mainWindow && !mainWindow.isDestroyed() && rendererReady) {
    mainWindow.webContents.send('app:open-external-pdfs', payloads);
  } else {
    pendingLaunchFiles.push(...payloads);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const pdfPaths = extractPdfPathsFromArgv(commandLine);
    dispatchExternalPdfPaths(pdfPaths);
  });
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (filePath && path.extname(filePath).toLowerCase() === '.pdf') {
    dispatchExternalPdfPaths([path.resolve(filePath)]);
  }
});

function resolveAppIcon() {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets/icon.ico'),
    path.join(__dirname, '../assets/icon.ico'),
    path.join(process.cwd(), 'assets/icon.ico'),
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../public/icon.ico'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function getTargetWindow(event) {
  return BrowserWindow.fromWebContents(event.sender) || mainWindow;
}

function emitUpdateStatus(patch = {}) {
  updateState = { ...updateState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed() && rendererReady) {
    mainWindow.webContents.send('update:status', updateState);
  }
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    emitUpdateStatus({
      state: 'checking',
      message: 'Đang kiểm tra bản cập nhật...',
    });
  });

  autoUpdater.on('update-available', (info) => {
    emitUpdateStatus({
      state: 'available',
      version: info?.version || null,
      percent: 0,
      message: `Phát hiện bản ${info?.version || 'mới'}, đang tải về...`,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    emitUpdateStatus({
      state: 'not-available',
      version: info?.version || app.getVersion(),
      percent: 0,
      message: 'Đang dùng phiên bản mới nhất.',
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    const percent = Math.max(0, Math.min(100, Math.round(progress?.percent || 0)));
    emitUpdateStatus({
      state: 'downloading',
      percent,
      message: `Đang tải bản cập nhật (${percent}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    emitUpdateStatus({
      state: 'downloaded',
      version: info?.version || null,
      percent: 100,
      message: `Đã tải xong bản ${info?.version || 'mới'}. Khởi động lại để cài đặt.`,
    });
  });

  autoUpdater.on('error', (err) => {
    emitUpdateStatus({
      state: 'error',
      message: err?.message || 'Lỗi kiểm tra/tải bản cập nhật.',
    });
  });
}

async function triggerUpdateCheck() {
  if (!app.isPackaged || isTestMode) {
    return {
      ok: false,
      skipped: true,
      status: {
        state: 'idle',
        message: isTestMode
          ? 'Đã tắt tự động cập nhật trong chế độ TEST.'
          : 'Chỉ kiểm tra tự động cập nhật trên bản đã đóng gói.',
      },
    };
  }

  if (updateCheckInFlight) {
    return updateCheckInFlight;
  }

  updateCheckInFlight = (async () => {
    try {
      const result = await autoUpdater.checkForUpdates();
      return {
        ok: true,
        version: result?.updateInfo?.version || null,
        status: updateState,
      };
    } catch (err) {
      const msg = err?.message || String(err);
      emitUpdateStatus({ state: 'error', message: msg });
      return { ok: false, error: msg, status: updateState };
    } finally {
      updateCheckInFlight = null;
    }
  })();

  return updateCheckInFlight;
}

function resolveGhostscriptBinary() {
  if (process.platform !== 'win32') return 'gs';

  const candidates = [
    path.join(process.resourcesPath || '', 'gs/gswin64c.exe'),
    path.join(__dirname, '../resources/gs/gswin64c.exe'),
  ];

  const programFilesDirs = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter(Boolean);

  for (const baseDir of programFilesDirs) {
    const gsRoot = path.join(baseDir, 'gs');
    if (!fs.existsSync(gsRoot)) continue;
    try {
      const entries = fs
        .readdirSync(gsRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse();

      for (const ver of entries) {
        candidates.push(path.join(gsRoot, ver, 'bin', 'gswin64c.exe'));
      }
    } catch {
      // Bỏ qua nếu không đọc được thư mục gs
    }
  }

  for (const bin of candidates) {
    if (bin && fs.existsSync(bin)) return bin;
  }

  return 'gswin64c';
}

function createWindow() {
  const appIcon = resolveAppIcon();
  rendererReady = false;
  allowForceClose = false;

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: isTestMode ? 'PDF Kitlab Studio [TEST]' : 'PDF Kitlab Studio',
    show: false,
    autoHideMenuBar: true,
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.on('page-title-updated', (e) => {
    if (isTestMode) {
      e.preventDefault();
      mainWindow?.setTitle('PDF Kitlab Studio [TEST]');
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    rendererReady = true;
    if (pendingLaunchFiles.length > 0) {
      const batch = [...pendingLaunchFiles];
      pendingLaunchFiles = [];
      mainWindow?.webContents.send('app:open-external-pdfs', batch);
    }
    if (updateState.state !== 'idle') {
      mainWindow?.webContents.send('update:status', updateState);
    }
  });

  mainWindow.on('close', (e) => {
    if (allowForceClose) return;
    if (mainWindow && !mainWindow.webContents.isDestroyed()) {
      e.preventDefault();
      mainWindow.webContents.send('app:request-close');
    }
  });

  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../build/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

app.whenReady().then(async () => {
  const initialLaunchFiles = await Promise.all(
    extractPdfPathsFromArgv(process.argv).map(async (p) => {
      try {
        return await readPdfPayload(p);
      } catch {
        return null;
      }
    })
  );
  pendingLaunchFiles.push(...initialLaunchFiles.filter(Boolean));

  createWindow();
  setupAutoUpdater();

  if (app.isPackaged && !isTestMode) {
    setTimeout(() => {
      triggerUpdateCheck().catch(() => { });
    }, 2500);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('app:confirm-close', () => {
  allowForceClose = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.removeAllListeners('close');
    mainWindow.destroy();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('update:check', async () => {
  return triggerUpdateCheck();
});

ipcMain.handle('update:installNow', async () => {
  if (!app.isPackaged || isTestMode) {
    return { ok: false, error: 'Không thể cài đặt update ở chế độ dev/test.' };
  }
  if (updateState.state !== 'downloaded') {
    return { ok: false, error: 'Bản cập nhật chưa tải xong.' };
  }

  allowForceClose = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.removeAllListeners('close');
  }
  setImmediate(() => {
    autoUpdater.quitAndInstall(false, true);
  });
  return { ok: true };
});

ipcMain.handle('app:consumePendingPdfs', () => {
  const batch = [...pendingLaunchFiles];
  pendingLaunchFiles = [];
  return batch;
});

ipcMain.handle('app:getInfo', () => ({
  name: app.getName(),
  version: app.getVersion(),
  isPackaged: app.isPackaged,
  isTestMode,
  platform: process.platform,
  arch: process.arch,
}));

ipcMain.handle('dialog:openPdf', async (event, options = {}) => {
  const win = getTargetWindow(event);
  const result = await dialog.showOpenDialog(win, {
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

ipcMain.handle('dialog:openImage', async (event) => {
  const win = getTargetWindow(event);
  const result = await dialog.showOpenDialog(win, {
    title: 'Chọn ảnh (PNG/JPG)',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  const buf = await fs.promises.readFile(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    mime: ext === '.png' ? 'image/png' : 'image/jpeg',
    base64: buf.toString('base64'),
  };
});

ipcMain.handle('dialog:savePdf', async (event, defaultName) => {
  const win = getTargetWindow(event);
  const result = await dialog.showSaveDialog(win, {
    title: 'Lưu file PDF',
    defaultPath: defaultName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  return result.canceled ? null : result.filePath;
});

ipcMain.handle('fs:readFileBase64', async (_event, filePath) => {
  const buf = await fs.promises.readFile(filePath);
  return buf.toString('base64');
});

ipcMain.handle('fs:writeFileBase64', async (_event, filePath, base64Data) => {
  const dir = path.dirname(filePath);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(filePath, Buffer.from(base64Data, 'base64'));
  return { ok: true, filePath };
});

ipcMain.handle('pdf:overwrite-file', async (_event, payload = {}) => {
  const rawPath = String(payload.filePath || '').trim();
  const base64Data = String(payload.base64 || '');

  if (!rawPath) {
    return { ok: false, error: 'Thiếu đường dẫn file PDF cần lưu đè.' };
  }

  const targetPath = path.resolve(rawPath);
  if (path.extname(targetPath).toLowerCase() !== '.pdf') {
    return { ok: false, error: 'Đường dẫn không phải file .pdf hợp lệ.' };
  }
  if (!base64Data) {
    return { ok: false, error: 'Dữ liệu PDF rỗng.' };
  }

  const tempPath = `${targetPath}.qct-tmp-${process.pid}-${Date.now()}`;
  try {
    const buffer = Buffer.from(base64Data, 'base64');
    await fs.promises.writeFile(tempPath, buffer);
    await fs.promises.rename(tempPath, targetPath);
    return { ok: true, filePath: targetPath };
  } catch (err) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => { });
    const code = err?.code ? ` (${err.code})` : '';
    return {
      ok: false,
      error: `${err?.message || String(err)}${code}`,
    };
  }
});

ipcMain.handle('printer:list', async (event) => {
  const win = getTargetWindow(event);
  if (!win || win.isDestroyed()) return [];
  if (typeof win.webContents.getPrintersAsync === 'function') {
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: Boolean(p.isDefault),
      status: p.status,
    }));
  }
  return [];
});

ipcMain.handle('printer:printPdf', async (_event, payload = {}) => {
  const {
    base64,
    deviceName = '',
    copies = 1,
    landscape = false,
    silent = false,
  } = payload;

  if (!base64) {
    return { ok: false, error: 'Thiếu dữ liệu PDF để in.' };
  }

  const tmpPath = path.join(os.tmpdir(), `qct_print_${Date.now()}_${process.pid}.pdf`);
  const printWin = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  try {
    await fs.promises.writeFile(tmpPath, Buffer.from(base64, 'base64'));
    await printWin.loadFile(tmpPath);

    return await new Promise((resolve) => {
      printWin.webContents.print(
        {
          silent: Boolean(silent),
          printBackground: true,
          deviceName: deviceName || undefined,
          copies: Math.max(1, Math.min(99, Number(copies) || 1)),
          landscape: Boolean(landscape),
        },
        (success, failureReason) => {
          resolve({ ok: success, error: failureReason || null });
        }
      );
    });
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    if (!printWin.isDestroyed()) printWin.destroy();
    await fs.promises.rm(tmpPath, { force: true }).catch(() => { });
  }
});

ipcMain.handle('pdf:compressExternal', async (_event, { inputBase64, preset = 'ebook' }) => {
  const allowedPresets = new Set(['screen', 'ebook', 'printer', 'prepress']);
  const safePreset = allowedPresets.has(preset) ? preset : 'ebook';

  const tmpDir = os.tmpdir();
  const stamp = `${Date.now()}_${process.pid}`;
  const inPath = path.join(tmpDir, `pdf_in_${stamp}.pdf`);
  const outPath = path.join(tmpDir, `pdf_out_${stamp}.pdf`);
  const gsBin = resolveGhostscriptBinary();

  try {
    await fs.promises.writeFile(inPath, Buffer.from(inputBase64, 'base64'));
    const args = [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=/${safePreset}`,
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      `-sOutputFile=${outPath}`,
      inPath,
    ];

    await new Promise((resolve, reject) => {
      execFile(gsBin, args, { windowsHide: true, timeout: 60000 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const outBuf = await fs.promises.readFile(outPath);
    return { ok: true, engine: 'ghostscript', base64: outBuf.toString('base64') };
  } catch (error) {
    return { ok: false, engine: 'none', message: error.message };
  } finally {
    await fs.promises.rm(inPath, { force: true }).catch(() => { });
    await fs.promises.rm(outPath, { force: true }).catch(() => { });
  }
});

const winFontsDir = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
const FONT_PATHS = {
  times: [
    path.join(winFontsDir, 'times.ttf'),
    '/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
  ],
  timesBold: [
    path.join(winFontsDir, 'timesbd.ttf'),
    '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf',
  ],
  arial: [
    path.join(winFontsDir, 'arial.ttf'),
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  ],
  calibri: [
    path.join(winFontsDir, 'calibri.ttf'),
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  ],
};

ipcMain.handle('font:readSystemBase64', async (_event, fontKey) => {
  const candidates = FONT_PATHS[fontKey] || FONT_PATHS.times;
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      const buf = await fs.promises.readFile(p);
      return { ok: true, base64: buf.toString('base64') };
    }
  }
  return { ok: false };
});
import { base64ToUint8Array, uint8ArrayToBase64 } from './pdfEngine';

export function isElectronApp() {
    return Boolean(window.electronAPI?.isElectron);
}

function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = String(reader.result || '');
            const commaIdx = result.indexOf(',');
            resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(reader.error || new Error('Không đọc được file'));
        reader.readAsDataURL(file);
    });
}

function pickFilesViaInput({ accept, multiple = false }) {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.multiple = multiple;
        input.style.display = 'none';

        let settled = false;
        const finish = (files) => {
            if (settled) return;
            settled = true;
            input.remove();
            resolve(files);
        };

        input.addEventListener('change', () => {
            finish(Array.from(input.files || []));
        });
        window.addEventListener(
            'focus',
            () => {
                setTimeout(() => {
                    if (!input.files?.length) finish([]);
                }, 300);
            },
            { once: true }
        );

        document.body.appendChild(input);
        input.click();
    });
}

export async function openPdfSources({ multiple = true } = {}) {
    if (isElectronApp()) {
        const files = await window.electronAPI.openPdfDialog({ multiple });
        if (!files?.length) return [];
        const out = [];
        for (const f of files) {
            if (!f?.path) continue;
            const base64 = await window.electronAPI.readFileBase64(f.path);
            out.push({
                name: f.name,
                path: f.path,
                bytes: base64ToUint8Array(base64),
            });
        }
        return out;
    }

    const files = await pickFilesViaInput({
        accept: 'application/pdf,.pdf',
        multiple,
    });
    if (!files.length) return [];

    const out = [];
    for (const file of files) {
        const buffer = await file.arrayBuffer();
        out.push({
            name: file.name,
            path: null,
            bytes: new Uint8Array(buffer),
        });
    }
    return out;
}

export async function openImageSource() {
    if (isElectronApp()) {
        const img = await window.electronAPI.openImageDialog();
        if (!img) return null;
        return {
            path: img.path || null,
            name: img.name,
            mime: img.mime || 'image/png',
            base64: img.base64,
            bytes: base64ToUint8Array(img.base64),
        };
    }

    const files = await pickFilesViaInput({
        accept: 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp',
        multiple: false,
    });
    const file = files[0];
    if (!file) return null;

    const base64 = await readFileAsBase64(file);
    return {
        name: file.name,
        mime: file.type || 'image/png',
        base64,
        bytes: base64ToUint8Array(base64),
    };
}

export async function overwritePdfFile(filePath, bytes) {
    if (!isElectronApp() || !filePath) {
        return { ok: false, error: 'Không hỗ trợ lưu đè trực tiếp trên môi trường này.' };
    }

    const finalBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const base64 = uint8ArrayToBase64(finalBytes);
    const api = window.electronAPI;

    if (typeof api.overwritePdfFile === 'function') {
        return api.overwritePdfFile({ filePath, base64 });
    }

    if (typeof api.writeFileBase64 === 'function') {
        const res = await api.writeFileBase64(filePath, base64);
        return { ok: true, filePath: res?.filePath || filePath };
    }

    return { ok: false, error: 'Chưa cấu hình IPC overwritePdfFile trong Electron.' };
}

export async function savePdfBytes(bytes, defaultName = 'pdf-edited.pdf') {
    const finalBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const base64 = uint8ArrayToBase64(finalBytes);

    if (isElectronApp()) {
        const savePath = await window.electronAPI.savePdfDialog(defaultName);
        if (!savePath) return { saved: false, cancelled: true };
        await window.electronAPI.writeFileBase64(savePath, base64);
        return { saved: true, target: savePath };
    }

    const blob = new Blob([finalBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { saved: true, target: defaultName };
}

export async function listSystemPrinters() {
    if (!isElectronApp() || typeof window.electronAPI?.getPrinters !== 'function') {
        return [];
    }
    return window.electronAPI.getPrinters();
}

export async function printPdfBytes(bytes, options = {}) {
    const finalBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const base64 = uint8ArrayToBase64(finalBytes);

    if (isElectronApp() && typeof window.electronAPI?.printPdfBytes === 'function') {
        return window.electronAPI.printPdfBytes({
            base64,
            deviceName: options.deviceName || '',
            copies: options.copies || 1,
            landscape: Boolean(options.landscape),
            silent: Boolean(options.silent),
        });
    }

    const blob = new Blob([finalBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
            iframe.remove();
            URL.revokeObjectURL(url);
        }, 3000);
    };
    return { ok: true, mode: 'browser' };
}

export async function compressExternalWithGhostscript(base64, preset = 'ebook') {
    const api = window.electronAPI;
    if (!isElectronApp() || !api?.compressPdfExternal) {
        return null;
    }
    if (api.compressPdfExternal.length >= 2) {
        return api.compressPdfExternal(base64, preset);
    }
    return api.compressPdfExternal({ inputBase64: base64, preset });
}

export async function readElectronFont(key) {
    if (!isElectronApp() || !window.electronAPI?.readSystemFontBase64) {
        return null;
    }
    return window.electronAPI.readSystemFontBase64(key);
}
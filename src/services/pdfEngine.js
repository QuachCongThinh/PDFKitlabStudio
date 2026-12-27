import { PDFDocument, degrees, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { renderHighResPage } from './blankDetector';

const BASE_STAGE_WIDTH = 780;

export function base64ToUint8Array(base64) {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

function normalizeAngle(deg = 0) {
  return ((deg % 360) + 360) % 360;
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function getEffectiveBox(pdfPage) {
  const crop = pdfPage.getCropBox?.();
  if (crop && crop.width > 0 && crop.height > 0) {
    return { x: crop.x, y: crop.y, width: crop.width, height: crop.height };
  }
  const { width, height } = pdfPage.getSize();
  return { x: 0, y: 0, width, height };
}

function getOverlays(item) {
  return Array.isArray(item.overlays)
    ? item.overlays
    : item.overlay
      ? [item.overlay]
      : [];
}

function hasPageEdits(item) {
  return getOverlays(item).length > 0 || normalizeAngle(item.rotation || 0) !== 0;
}

async function renderOverlaysOnlyPng(item, canvasWidth, canvasHeight) {
  const overlays = getOverlays(item);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(canvasWidth));
  canvas.height = Math.max(1, Math.round(canvasHeight));
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const stageScale = canvas.width / BASE_STAGE_WIDTH;

  for (const layer of overlays) {
    const x = (layer.xPercent ?? 0.1) * canvas.width;
    const y = (layer.yPercent ?? 0.1) * canvas.height;

    if (layer.type === 'redact') {
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.fillStyle = layer.fillHex || '#ffffff';
      ctx.fillRect(
        x,
        y,
        (layer.wPercent ?? 0.25) * canvas.width,
        (layer.hPercent ?? 0.04) * canvas.height
      );
      ctx.restore();
    } else if (
      (layer.type === 'signature' || layer.type === 'crop') &&
      layer.signatureBase64
    ) {
      const imgEl = await loadImageElement(
        `data:${layer.signatureMime || 'image/png'};base64,${layer.signatureBase64}`
      );
      const w = (layer.wPercent ?? 0.22) * canvas.width;
      const ratio = imgEl.width > 0 ? imgEl.height / imgEl.width : 1;
      const h =
        layer.type === 'crop' && layer.hPercent
          ? layer.hPercent * canvas.height
          : ratio * w;
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.drawImage(imgEl, x, y, w, h);
      ctx.restore();
    } else if (layer.type === 'text' && layer.text) {
      const fontSize = (Number(layer.fontSize) || 14) * stageScale;
      const sx = Number(layer.scaleX) || 1;
      const sy = Number(layer.scaleY) || 1;
      const fontFamily =
        layer.fontFamily === 'times'
          ? '"Times New Roman", Times, serif'
          : layer.fontFamily === 'calibri'
            ? 'Calibri, sans-serif'
            : 'Arial, sans-serif';

      const rotDeg =
        layer.rotation !== undefined &&
          layer.rotation !== null &&
          !Number.isNaN(Number(layer.rotation))
          ? Number(layer.rotation)
          : layer.watermark
            ? -38
            : 0;

      ctx.save();
      ctx.translate(x, y);
      if (rotDeg) {
        ctx.rotate((rotDeg * Math.PI) / 180);
      }
      ctx.scale(sx, sy);
      ctx.globalAlpha = layer.watermark ? 0.25 : layer.opacity ?? 1;
      ctx.fillStyle = layer.colorHex || '#0f172a';
      ctx.font = `${layer.bold ? 700 : 400} ${fontSize}px ${fontFamily}`;
      ctx.textBaseline = 'top';

      const lines = String(layer.text).split('\n');
      const lineHeight = fontSize * 1.2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, idx * lineHeight);
      });
      ctx.restore();
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  return base64ToUint8Array(dataUrl.split(',')[1] || '');
}

async function renderNormalizedPagePng(
  item,
  sourceBuffers,
  targetWidth,
  targetHeight,
  scale = 2.5
) {
  const userRot = normalizeAngle(item.rotation || 0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth * scale));
  canvas.height = Math.max(1, Math.round(targetHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const srcBytes = sourceBuffers.get(item.sourceKey);
  let bgSrc = item.thumbnail;
  if (item.sourceType === 'image' && srcBytes) {
    bgSrc = `data:${item.mime || 'image/png'};base64,${uint8ArrayToBase64(srcBytes)}`;
  } else if (srcBytes) {
    bgSrc = await renderHighResPage(srcBytes, item.pageIndex, scale);
  }

  if (bgSrc) {
    const bgImg = await loadImageElement(bgSrc);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((userRot * Math.PI) / 180);

    const isSwapped = userRot === 90 || userRot === 270;
    const drawW = isSwapped ? canvas.height : canvas.width;
    const drawH = isSwapped ? canvas.width : canvas.height;
    ctx.drawImage(bgImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  const overlays = getOverlays(item);
  if (overlays.length > 0) {
    const overlayPng = await renderOverlaysOnlyPng(item, canvas.width, canvas.height);
    const overlayImg = await loadImageElement(
      `data:image/png;base64,${uint8ArrayToBase64(overlayPng)}`
    );
    ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
  }

  const dataUrl = canvas.toDataURL('image/png');
  return base64ToUint8Array(dataUrl.split(',')[1] || '');
}

async function renderCompressedPageJpeg(
  item,
  sourceBuffers,
  targetWidth,
  targetHeight,
  options = {}
) {
  const { scale = 1.5, quality = 0.76, maxDim = 1650 } = options;
  const userRot = normalizeAngle(item.rotation || 0);

  const rawW = Math.max(1, targetWidth * scale);
  const rawH = Math.max(1, targetHeight * scale);
  const fitRatio = Math.min(1, maxDim / Math.max(rawW, rawH));
  const effectiveScale = Math.max(0.5, scale * fitRatio);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth * effectiveScale));
  canvas.height = Math.max(1, Math.round(targetHeight * effectiveScale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const srcBytes = sourceBuffers.get(item.sourceKey);
  let bgSrc = item.thumbnail;
  if (item.sourceType === 'image' && srcBytes) {
    bgSrc = `data:${item.mime || 'image/jpeg'};base64,${uint8ArrayToBase64(srcBytes)}`;
  } else if (srcBytes) {
    bgSrc = await renderHighResPage(srcBytes, item.pageIndex, effectiveScale);
  }

  if (bgSrc) {
    const bgImg = await loadImageElement(bgSrc);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((userRot * Math.PI) / 180);

    const isSwapped = userRot === 90 || userRot === 270;
    const drawW = isSwapped ? canvas.height : canvas.width;
    const drawH = isSwapped ? canvas.width : canvas.height;
    ctx.drawImage(bgImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  const overlays = getOverlays(item);
  if (overlays.length > 0) {
    const overlayPng = await renderOverlaysOnlyPng(item, canvas.width, canvas.height);
    const overlayImg = await loadImageElement(
      `data:image/png;base64,${uint8ArrayToBase64(overlayPng)}`
    );
    ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return base64ToUint8Array(dataUrl.split(',')[1] || '');
}

async function embedOptionalFonts(outDoc, fontBuffers) {
  await outDoc.embedFont(StandardFonts.TimesRoman);
  if (!fontBuffers || typeof fontBuffers.entries !== 'function') return;

  for (const [, bytes] of fontBuffers.entries()) {
    if (!bytes || !bytes.byteLength) continue;
    try {
      await outDoc.embedFont(bytes, { subset: true });
    } catch {
      // Bỏ qua font không tương thích để không làm hỏng luồng xuất PDF
    }
  }
}

export async function buildPdfFromPages(pages, sourceBuffers, options = {}) {
  const outDoc = await PDFDocument.create();
  outDoc.registerFontkit(fontkit);

  const loadedDocs = new Map();
  await embedOptionalFonts(outDoc, options.fontBuffers);

  for (const item of pages) {
    const overlays = getOverlays(item);
    const userRot = normalizeAngle(item.rotation || 0);

    if (item.sourceType === 'image') {
      const imgBytes = sourceBuffers.get(item.sourceKey);
      const image =
        item.mime === 'image/png'
          ? await outDoc.embedPng(imgBytes)
          : await outDoc.embedJpg(imgBytes);
      const dims = image.scale(1);
      const userSwapped = userRot === 90 || userRot === 270;
      const finalW = userSwapped ? dims.height : dims.width;
      const finalH = userSwapped ? dims.width : dims.height;

      if (overlays.length > 0 || userRot !== 0) {
        const pngBytes = await renderNormalizedPagePng(
          item,
          sourceBuffers,
          finalW,
          finalH,
          2.5
        );
        const png = await outDoc.embedPng(pngBytes);
        const page = outDoc.addPage([finalW, finalH]);
        page.drawImage(png, { x: 0, y: 0, width: finalW, height: finalH });
      } else {
        const page = outDoc.addPage([dims.width, dims.height]);
        page.drawImage(image, { x: 0, y: 0, width: dims.width, height: dims.height });
      }
      continue;
    }

    let srcDoc = loadedDocs.get(item.sourceKey);
    if (!srcDoc) {
      const srcBytes = sourceBuffers.get(item.sourceKey);
      srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
      loadedDocs.set(item.sourceKey, srcDoc);
    }

    const [copiedPage] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    const origRot = normalizeAngle(copiedPage.getRotation().angle || 0);
    const box = getEffectiveBox(copiedPage);

    const origSwapped = origRot === 90 || origRot === 270;
    const baseW = origSwapped ? box.height : box.width;
    const baseH = origSwapped ? box.width : box.height;

    const userSwapped = userRot === 90 || userRot === 270;
    const finalW = userSwapped ? baseH : baseW;
    const finalH = userSwapped ? baseW : baseH;

    if (overlays.length > 0) {
      const pngBytes = await renderNormalizedPagePng(
        item,
        sourceBuffers,
        finalW,
        finalH,
        2.5
      );
      const png = await outDoc.embedPng(pngBytes);
      const outPage = outDoc.addPage([finalW, finalH]);
      outPage.drawImage(png, { x: 0, y: 0, width: finalW, height: finalH });
    } else {
      const totalRot = normalizeAngle(origRot + userRot);
      copiedPage.setRotation(degrees(totalRot));
      outDoc.addPage(copiedPage);
    }
  }

  return outDoc.save({ useObjectStreams: options.optimize !== false });
}

export async function compressPdfPages(pages, sourceBuffers, preset = 'balanced') {
  const config =
    preset === 'light'
      ? { scale: 1.75, quality: 0.84, maxDim: 2000, rasterizeClean: false }
      : preset === 'strong'
        ? { scale: 1.25, quality: 0.65, maxDim: 1350, rasterizeClean: true }
        : { scale: 1.5, quality: 0.75, maxDim: 1650, rasterizeClean: false };

  const outDoc = await PDFDocument.create();
  const loadedDocs = new Map();

  for (const item of pages) {
    const overlays = getOverlays(item);
    const userRot = normalizeAngle(item.rotation || 0);

    if (item.sourceType === 'image') {
      const imgBytes = sourceBuffers.get(item.sourceKey);
      const isPng = item.mime === 'image/png';
      const tmpImg = isPng
        ? await outDoc.embedPng(imgBytes)
        : await outDoc.embedJpg(imgBytes);
      const dims = tmpImg.scale(1);
      const isSwapped = userRot === 90 || userRot === 270;
      const finalW = isSwapped ? dims.height : dims.width;
      const finalH = isSwapped ? dims.width : dims.height;

      if (overlays.length > 0 || config.rasterizeClean || userRot !== 0) {
        const jpgBytes = await renderCompressedPageJpeg(
          item,
          sourceBuffers,
          finalW,
          finalH,
          config
        );
        const jpg = await outDoc.embedJpg(jpgBytes);
        const page = outDoc.addPage([finalW, finalH]);
        page.drawImage(jpg, { x: 0, y: 0, width: finalW, height: finalH });
      } else {
        const page = outDoc.addPage([dims.width, dims.height]);
        page.drawImage(tmpImg, { x: 0, y: 0, width: dims.width, height: dims.height });
      }
      continue;
    }

    let srcDoc = loadedDocs.get(item.sourceKey);
    if (!srcDoc) {
      const srcBytes = sourceBuffers.get(item.sourceKey);
      srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
      loadedDocs.set(item.sourceKey, srcDoc);
    }

    const [copiedPage] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    const origRot = normalizeAngle(copiedPage.getRotation().angle || 0);
    const box = getEffectiveBox(copiedPage);
    const origSwapped = origRot === 90 || origRot === 270;
    const baseW = origSwapped ? box.height : box.width;
    const baseH = origSwapped ? box.width : box.height;
    const userSwapped = userRot === 90 || userRot === 270;
    const finalW = userSwapped ? baseH : baseW;
    const finalH = userSwapped ? baseW : baseH;

    if (overlays.length > 0 || config.rasterizeClean) {
      const jpgBytes = await renderCompressedPageJpeg(
        item,
        sourceBuffers,
        finalW,
        finalH,
        config
      );
      const jpg = await outDoc.embedJpg(jpgBytes);
      const page = outDoc.addPage([finalW, finalH]);
      page.drawImage(jpg, { x: 0, y: 0, width: finalW, height: finalH });
    } else {
      const totalRot = normalizeAngle(origRot + userRot);
      copiedPage.setRotation(degrees(totalRot));
      outDoc.addPage(copiedPage);
    }
  }

  return outDoc.save({ useObjectStreams: true });
}

export async function compressPdfWithFallback(pages, sourceBuffers, preset = 'balanced') {
  const compressed = await compressPdfPages(pages, sourceBuffers, preset);
  const originalTotal = Array.from(sourceBuffers.values()).reduce(
    (sum, buf) => sum + (buf?.byteLength || 0),
    0
  );

  const hasEdits = pages.some((p) => hasPageEdits(p));

  if (!hasEdits && originalTotal > 0 && compressed.byteLength >= originalTotal) {
    const firstBuf = sourceBuffers.values().next().value;
    if (firstBuf && sourceBuffers.size === 1) {
      return { bytes: firstBuf, keptOriginal: true, originalTotal };
    }
  }

  return {
    bytes: compressed,
    keptOriginal: false,
    originalTotal,
  };
}

export function parsePageRanges(rangeText, totalPages) {
  const parts = String(rangeText || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const groups = [];
  for (const part of parts) {
    const match = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (match) {
      const start = Math.max(1, Number(match[1]));
      const end = Math.min(totalPages, Number(match[2]));
      if (start <= end) {
        const indices = [];
        for (let i = start - 1; i <= end - 1; i++) indices.push(i);
        groups.push({ label: `${start}-${end}`, indices });
      }
      continue;
    }

    const single = Number(part);
    if (Number.isInteger(single) && single >= 1 && single <= totalPages) {
      groups.push({ label: `p${single}`, indices: [single - 1] });
    }
  }
  return groups;
}

export async function splitPdfPages(pages, sourceBuffers, groups, options = {}) {
  const {
    compress = false,
    preset = 'balanced',
    optimize = true,
    fontBuffers,
    preserveOriginalWhenClean = true,
  } = options;

  const results = [];

  for (const group of groups) {
    const slice = (group.indices || []).map((idx) => pages[idx]).filter(Boolean);
    if (!slice.length) continue;

    const sliceSourceKeys = new Set(slice.map((p) => p.sourceKey));
    const singleCleanPdf =
      preserveOriginalWhenClean &&
      !compress &&
      sliceSourceKeys.size === 1 &&
      slice.every((p) => p.sourceType === 'pdf' && !hasPageEdits(p));

    let bytes;
    if (singleCleanPdf) {
      const sourceKey = sliceSourceKeys.values().next().value;
      const srcBytes = sourceBuffers.get(sourceKey);
      const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
      const outDoc = await PDFDocument.create();
      const pageIndices = slice.map((p) => p.pageIndex);
      const copied = await outDoc.copyPages(srcDoc, pageIndices);
      copied.forEach((p) => outDoc.addPage(p));
      bytes = await outDoc.save({ useObjectStreams: true });
    } else if (compress) {
      const res = await compressPdfWithFallback(slice, sourceBuffers, preset);
      bytes = res.bytes;
    } else {
      bytes = await buildPdfFromPages(slice, sourceBuffers, { optimize, fontBuffers });
    }

    results.push({
      label: group.label,
      pageCount: slice.length,
      bytes,
    });
  }

  return results;
}
import * as pdfjsLib from 'pdfjs-dist';

const publicBase = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
pdfjsLib.GlobalWorkerOptions.workerSrc = `${publicBase}/pdf.worker.min.mjs`;

export async function analyzePdfPage(pdfDoc, pageIndex, scale = 0.4) {
  const page = await pdfDoc.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
  } catch (err) {
    console.warn(`[blankDetector] Lỗi render trang ${pageIndex + 1}:`, err);
  }

  const marginX = Math.floor(canvas.width * 0.04);
  const marginY = Math.floor(canvas.height * 0.04);
  const innerW = Math.max(1, canvas.width - marginX * 2);
  const innerH = Math.max(1, canvas.height - marginY * 2);

  const imageData = ctx.getImageData(marginX, marginY, innerW, innerH).data;
  let darkPixels = 0;
  const totalPixels = innerW * innerH;

  for (let i = 0; i < imageData.length; i += 4) {
    const gray =
      0.299 * imageData[i] + 0.587 * imageData[i + 1] + 0.114 * imageData[i + 2];
    if (gray < 245) {
      darkPixels++;
    }
  }

  const inkRatio = darkPixels / totalPixels;
  const textContent = await page.getTextContent().catch(() => ({ items: [] }));
  const textLength = textContent.items.reduce(
    (sum, it) => sum + (it.str?.trim().length || 0),
    0
  );

  return {
    thumbnail: canvas.toDataURL('image/jpeg', 0.72),
    width: viewport.width / scale,
    height: viewport.height / scale,
    orientation: viewport.width >= viewport.height ? 'landscape' : 'portrait',
    inkRatio,
    textLength,
  };
}

export async function renderHighResPage(uint8Bytes, pageIndex, scale = 2.0) {
  const pdfDoc = await loadPdfDocument(uint8Bytes);
  const page = await pdfDoc.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;

  try {
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    pdfDoc.destroy?.();
  }
}

export function isBlankPage(page, inkThreshold = 0.0015) {
  if (page.sourceType === 'image') return false;
  return page.inkRatio < inkThreshold && (page.textLength || 0) === 0;
}

export async function loadPdfDocument(uint8Bytes) {
  const loadingTask = pdfjsLib.getDocument({ data: uint8Bytes.slice() });
  return loadingTask.promise;
}

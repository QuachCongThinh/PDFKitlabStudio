import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCw } from 'lucide-react';
import { renderHighResPage } from '../services/blankDetector';
import { uint8ArrayToBase64 } from '../services/pdfEngine';
import '../styles/PagePreviewModal.scss';

const BASE_PREVIEW_WIDTH = 780;

export default function PagePreviewModal({
  pages,
  pageId,
  sourceBuffers,
  onClose,
  onSelectPageId,
  onRotatePage,
  theme = 'light',
}) {
  const [zoom, setZoom] = useState(1);
  const [hiResSrc, setHiResSrc] = useState(null);
  const [isRendering, setIsRendering] = useState(false);
  const [imgRatio, setImgRatio] = useState(null); // naturalWidth / naturalHeight
  const cacheRef = useRef(new Map());

  const index = pages.findIndex((p) => p.id === pageId);
  const page = index >= 0 ? pages[index] : null;

  useEffect(() => {
    setZoom(1);
    setImgRatio(null);
  }, [pageId]);

  useEffect(() => {
    if (!page) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetScale = Math.max(2, Math.min(3.5, zoom * dpr * 1.4));
    const cacheKey = `${page.id}_${page.rotation || 0}_${targetScale.toFixed(1)}`;

    if (cacheRef.current.has(cacheKey)) {
      setHiResSrc(cacheRef.current.get(cacheKey));
      return undefined;
    }

    let cancelled = false;
    setIsRendering(true);

    (async () => {
      try {
        const srcBytes = sourceBuffers?.get(page.sourceKey);
        let nextSrc = null;

        if (page.sourceType === 'image' && srcBytes) {
          nextSrc = `data:${page.mime || 'image/png'};base64,${uint8ArrayToBase64(srcBytes)}`;
        } else if (srcBytes) {
          nextSrc = await renderHighResPage(srcBytes, page.pageIndex, targetScale);
        }

        if (!cancelled && nextSrc) {
          cacheRef.current.set(cacheKey, nextSrc);
          setHiResSrc(nextSrc);
        }
      } catch {
        if (!cancelled) setHiResSrc(null);
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, zoom, sourceBuffers]);

  useEffect(() => {
    if (!page) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        onSelectPageId?.(pages[index - 1].id);
      } else if (e.key === 'ArrowRight' && index < pages.length - 1) {
        onSelectPageId?.(pages[index + 1].id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, index, pages, onClose, onSelectPageId]);

  if (!page) return null;

  const layers = Array.isArray(page.overlays)
    ? page.overlays
    : page.overlay
      ? [page.overlay]
      : [];

  const rotation = (((page.rotation || 0) % 360) + 360) % 360;
  const isSwapped = rotation === 90 || rotation === 270;

  const baseRatio =
    imgRatio ||
    (page.width && page.height ? page.width / page.height : 0.75);
  const effectiveRatio = isSwapped && baseRatio ? 1 / baseRatio : baseRatio;

  const scaledWidth = Math.round(BASE_PREVIEW_WIDTH * zoom);
  const scaledHeight = Math.round(scaledWidth / (effectiveRatio || 0.75));
  const stageScale = scaledWidth / 780;
  const displaySrc = hiResSrc || page.thumbnail;

  return (
    <div
      className="page-preview-backdrop"
      data-theme={theme}
      onClick={onClose}
    >
      <div className="page-preview" onClick={(e) => e.stopPropagation()}>
        <div className="page-preview__header">
          <div className="page-preview__title">
            <strong>Xem trước Trang #{index + 1} / {pages.length}</strong>
            <span> — {page.fileName} (gốc p.{page.pageIndex + 1})</span>
            {isRendering && <span className="page-preview__hint"> • Đang nét hóa...</span>}
          </div>
          <div className="page-preview__actions">
            <button
              type="button"
              className="page-preview__btn"
              disabled={index <= 0}
              onClick={() => onSelectPageId?.(pages[index - 1].id)}
              title="Trang trước (←)"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="page-preview__btn"
              disabled={index >= pages.length - 1}
              onClick={() => onSelectPageId?.(pages[index + 1].id)}
              title="Trang sau (→)"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className="page-preview__btn"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))}
              title="Thu nhỏ"
            >
              <ZoomOut size={15} />
            </button>
            <span className="page-preview__zoom">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="page-preview__btn"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              title="Phóng to"
            >
              <ZoomIn size={15} />
            </button>
            {onRotatePage && (
              <button
                type="button"
                className="page-preview__btn"
                onClick={() => onRotatePage(page.id)}
                title="Xoay 90°"
              >
                <RotateCw size={15} /> Xoay 90°
              </button>
            )}
            <button
              type="button"
              className="page-preview__btn page-preview__btn--close"
              onClick={onClose}
              title="Đóng (Esc)"
            >
              <X size={16} /> Đóng
            </button>
          </div>
        </div>

        <div className="page-preview__body">
          <div
            className="page-preview__stage"
            style={{
              width: `${scaledWidth}px`,
              height: `${scaledHeight}px`,
              position: 'relative',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            <div
              className="page-preview__rotator"
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: isSwapped ? `${scaledHeight}px` : `${scaledWidth}px`,
                height: isSwapped ? `${scaledWidth}px` : `${scaledHeight}px`,
                transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                transformOrigin: 'center center',
              }}
            >
              <img
                src={displaySrc}
                alt={`Xem trước Trang ${index + 1}`}
                className="page-preview__img"
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  objectFit: 'contain',
                }}
                onLoad={(e) => {
                  const { naturalWidth, naturalHeight } = e.currentTarget;
                  if (naturalWidth && naturalHeight) {
                    setImgRatio(naturalWidth / naturalHeight);
                  }
                }}
                draggable={false}
              />

              {layers.map((layer) => {
                if (layer.type === 'redact') {
                  return (
                    <div
                      key={layer.id}
                      className="page-preview__layer"
                      style={{
                        left: `${(layer.xPercent ?? 0.1) * 100}%`,
                        top: `${(layer.yPercent ?? 0.1) * 100}%`,
                        width: `${(layer.wPercent ?? 0.25) * 100}%`,
                        height: `${(layer.hPercent ?? 0.04) * 100}%`,
                        background: layer.fillHex || '#ffffff',
                        opacity: layer.opacity ?? 1,
                      }}
                    />
                  );
                }

                if (layer.type === 'signature' && layer.signatureBase64) {
                  return (
                    <img
                      key={layer.id}
                      src={`data:${layer.signatureMime || 'image/png'};base64,${layer.signatureBase64}`}
                      alt="Chữ ký"
                      className="page-preview__layer"
                      style={{
                        left: `${(layer.xPercent ?? 0.1) * 100}%`,
                        top: `${(layer.yPercent ?? 0.1) * 100}%`,
                        width: `${(layer.wPercent ?? 0.22) * 100}%`,
                        opacity: layer.opacity ?? 1,
                      }}
                      draggable={false}
                    />
                  );
                }

                const transforms = [];
                if (layer.watermark) transforms.push('rotate(-38deg)');
                const sx = layer.scaleX ?? 1;
                const sy = layer.scaleY ?? 1;
                if (sx !== 1 || sy !== 1) transforms.push(`scale(${sx}, ${sy})`);

                return (
                  <div
                    key={layer.id}
                    className="page-preview__layer page-preview__layer--text"
                    style={{
                      left: `${(layer.xPercent ?? 0.1) * 100}%`,
                      top: `${(layer.yPercent ?? 0.1) * 100}%`,
                      color: layer.colorHex || '#0f172a',
                      fontSize: `${(Number(layer.fontSize) || 14) * stageScale}px`,
                      fontWeight: layer.bold ? 700 : 400,
                      fontFamily:
                        layer.fontFamily === 'times'
                          ? '"Times New Roman", Times, serif'
                          : layer.fontFamily === 'calibri'
                            ? 'Calibri, sans-serif'
                            : 'Arial, sans-serif',
                      opacity: layer.watermark ? 0.25 : layer.opacity ?? 1,
                      transform: transforms.length ? transforms.join(' ') : 'none',
                      transformOrigin: 'top left',
                    }}
                  >
                    {layer.text}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

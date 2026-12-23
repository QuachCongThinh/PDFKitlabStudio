import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Check,
  Pencil,
  Undo2,
  Redo2,
  Crop,
  RotateCcw,
} from 'lucide-react';
import InlineEditorBar from './InlineEditorBar';
import InlineTextStage from './InlineTextStage';
import '../styles/InlineEditor.scss';
import '../styles/InlinePageEditor.scss';

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const BASE_STAGE_WIDTH = 780;
const CROP_HANDLES = ['nw', 'ne', 'se', 'sw'];
const MIN_CROP_SIZE = 0.04;
const DEFAULT_CROP_RECT = {
  x: 0.08,
  y: 0.08,
  w: 0.84,
  h: 0.84,
  drawing: false,
};

export default function InlinePageEditor({
  page,
  pageIndex,
  previewSrc,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onClose,
  onRotate,
  onAddLayer,
  onUpdateLayer,
  onRemoveLayer,
  onPickSignature,
  onCropPage,
  theme = 'light',
}) {
  const viewportRef = useRef(null);
  const stageRef = useRef(null);
  const stageImgRef = useRef(null);
  const dragStateRef = useRef(null);
  const cropActionRef = useRef(null);
  const cropRectRef = useRef(null);
  const panStateRef = useRef(null);
  const zoomRef = useRef(1);
  const zoomAtRef = useRef(null);

  const [toolMode, setToolMode] = useState('text'); // 'text' | 'redact' | 'signature' | 'crop' | 'pan'
  const [textStyle, setTextStyle] = useState({
    fontFamily: 'times',
    fontSize: 14,
    colorHex: '#0f172a',
    bold: false,
    watermark: false,
  });
  const [redactFill, setRedactFill] = useState('#ffffff');

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [stageSize, setStageSize] = useState({
    width: BASE_STAGE_WIDTH,
    height: 1040,
  });
  const [isPanning, setIsPanning] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [editingLayerId, setEditingLayerId] = useState(null);
  const [draggingLayerId, setDraggingLayerId] = useState(null);
  const [draftRect, setDraftRect] = useState(null);
  const [cropRect, setCropRect] = useState(null);
  const [cropActionType, setCropActionType] = useState(null); // null | 'move' | 'resize'

  const layers = useMemo(() => page.overlays || [], [page.overlays]);
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || null;

  zoomRef.current = zoom;
  cropRectRef.current = cropRect;

  const handleChangeToolMode = (nextMode) => {
    setToolMode(nextMode);
    if (nextMode === 'crop') {
      setSelectedLayerId(null);
      setEditingLayerId(null);
      const initial = { ...DEFAULT_CROP_RECT };
      cropRectRef.current = initial;
      setCropRect(initial);
    } else {
      cropRectRef.current = null;
      setCropRect(null);
      setCropActionType(null);
      cropActionRef.current = null;
    }
  };

  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;

  useEffect(() => {
    setSelectedLayerId(null);
    setEditingLayerId(null);
    const initial = toolModeRef.current === 'crop' ? { ...DEFAULT_CROP_RECT } : null;
    cropRectRef.current = initial;
    setCropRect(initial);
    setCropActionType(null);
    cropActionRef.current = null;
    setDraftRect(null);
  }, [page.id]);

  useEffect(() => {
    if (selectedLayerId && !layers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(null);
    }
    if (editingLayerId && !layers.some((l) => l.id === editingLayerId)) {
      setEditingLayerId(null);
    }
  }, [layers, selectedLayerId, editingLayerId]);

  useEffect(() => {
    const img = stageImgRef.current;
    if (!img) return undefined;

    const updateSize = () => {
      const currentZoom = zoomRef.current || 1;
      const rect = img.getBoundingClientRect();
      const baseH =
        rect.width > 0
          ? rect.height / (rect.width / currentZoom)
          : img.naturalHeight && img.naturalWidth
            ? (BASE_STAGE_WIDTH * img.naturalHeight) / img.naturalWidth
            : 1040;

      setStageSize({
        width: Math.round(BASE_STAGE_WIDTH * currentZoom),
        height: Math.round(baseH * currentZoom),
      });
    };

    updateSize();
    img.addEventListener('load', updateSize);
    window.addEventListener('resize', updateSize);
    return () => {
      img.removeEventListener('load', updateSize);
      window.removeEventListener('resize', updateSize);
    };
  }, [previewSrc, page.thumbnail, page.rotation, zoom]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) onRedo?.();
        } else if (canUndo) {
          onUndo?.();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (canRedo) onRedo?.();
      } else if (e.key === 'Escape' && toolMode === 'crop') {
        setToolMode('pan');
        cropRectRef.current = null;
        setCropRect(null);
        setCropActionType(null);
        cropActionRef.current = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndo, canRedo, onUndo, onRedo, toolMode]);

  useEffect(() => {
    return () => {
      if (cropActionRef.current?.cleanup) {
        cropActionRef.current.cleanup();
      }
    };
  }, []);

  const clampZoom = (val) =>
    Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(val.toFixed(2))));

  const applyZoomAtClientPoint = (nextZoomRaw, clientX, clientY) => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    const prevZoom = zoomRef.current;
    const nextZoom = clampZoom(nextZoomRaw);
    if (nextZoom === prevZoom) return;

    if (nextZoom <= 1) {
      setPan({ x: 0, y: 0 });
      setZoom(nextZoom);
      if (viewport) {
        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;
      }
      return;
    }

    if (viewport && stage) {
      const vpRect = viewport.getBoundingClientRect();
      const stRect = stage.getBoundingClientRect();
      const focusX =
        typeof clientX === 'number' ? clientX - vpRect.left : vpRect.width / 2;
      const focusY =
        typeof clientY === 'number' ? clientY - vpRect.top : vpRect.height / 2;

      const relX =
        stRect.width > 0 ? (focusX - (stRect.left - vpRect.left)) / stRect.width : 0.5;
      const relY =
        stRect.height > 0 ? (focusY - (stRect.top - vpRect.top)) / stRect.height : 0.5;
      const scaleRatio = nextZoom / prevZoom;

      requestAnimationFrame(() => {
        viewport.scrollLeft = Math.max(
          0,
          (viewport.scrollLeft + focusX) * scaleRatio - focusX + (relX - 0.5) * 24
        );
        viewport.scrollTop = Math.max(
          0,
          (viewport.scrollTop + focusY) * scaleRatio - focusY + (relY - 0.5) * 24
        );
      });
    }

    setZoom(nextZoom);
  };

  zoomAtRef.current = applyZoomAtClientPoint;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      zoomAtRef.current?.(zoomRef.current + delta, e.clientX, e.clientY);
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  const selectLayer = (layer) => {
    setSelectedLayerId(layer.id);
    if (layer.type === 'text') {
      setToolMode('text');
      cropRectRef.current = null;
      setCropRect(null);
      setTextStyle({
        fontFamily: layer.fontFamily || 'times',
        fontSize: Number(layer.fontSize) || 14,
        colorHex: layer.colorHex || '#0f172a',
        bold: Boolean(layer.bold),
        watermark: Boolean(layer.watermark),
      });
    }
  };

  const handleChangeTextStyle = (patch) => {
    setTextStyle((prev) => ({ ...prev, ...patch }));
    if (selectedLayer && selectedLayer.type === 'text') {
      const nextPatch = { ...patch };
      if (patch.watermark !== undefined) {
        nextPatch.opacity = patch.watermark ? 0.25 : 1;
      }
      onUpdateLayer(page.id, selectedLayer.id, nextPatch, { recordHistory: true });
    }
  };

  const handleApplySelectedText = () => {
    if (!selectedLayer || selectedLayer.type !== 'text') return;
    const isWm = Boolean(textStyle.watermark);
    onUpdateLayer(
      page.id,
      selectedLayer.id,
      {
        fontFamily: textStyle.fontFamily,
        bold: textStyle.bold,
        colorHex: textStyle.colorHex,
        fontSize: Math.max(8, Math.min(72, Number(textStyle.fontSize) || 14)),
        watermark: isWm,
        opacity: isWm ? 0.25 : 1,
        locked: true,
      },
      { recordHistory: true }
    );
    setEditingLayerId(null);
    setSelectedLayerId(null);
  };

  const handleCreateTextAt = (xPercent, yPercent) => {
    const newId = `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isWm = Boolean(textStyle.watermark);
    onAddLayer(page.id, {
      id: newId,
      type: 'text',
      text: '',
      fontFamily: textStyle.fontFamily,
      bold: Boolean(textStyle.bold),
      colorHex: textStyle.colorHex,
      fontSize: Math.max(8, Math.min(72, Number(textStyle.fontSize) || 14)),
      watermark: isWm,
      opacity: isWm ? 0.25 : 1,
      xPercent: Math.max(0, Math.min(0.95, xPercent)),
      yPercent: Math.max(0, Math.min(0.95, yPercent)),
      scaleX: 1,
      scaleY: 1,
      locked: false,
    });
    setSelectedLayerId(newId);
    setEditingLayerId(newId);
  };

  const handleUpdateLayerInline = (layerId, patch) => {
    const recordHistory = patch.text === undefined;
    onUpdateLayer(page.id, layerId, patch, { recordHistory });
  };

  const handleFinishEditLayer = (layerId) => {
    const target = layers.find((l) => l.id === layerId);
    if (target && target.type === 'text' && !String(target.text || '').trim()) {
      onRemoveLayer(page.id, layerId);
      if (selectedLayerId === layerId) setSelectedLayerId(null);
    } else if (target) {
      onUpdateLayer(page.id, layerId, { text: target.text }, { recordHistory: true });
    }
    setEditingLayerId((cur) => (cur === layerId ? null : cur));
  };

  const handlePickSignatureLayer = async () => {
    const img = await onPickSignature?.();
    if (!img) return;
    const newId = `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onAddLayer(page.id, {
      id: newId,
      type: 'signature',
      signatureBase64: img.base64,
      signatureMime: img.mime,
      name: img.name,
      xPercent: 0.55,
      yPercent: 0.72,
      wPercent: 0.22,
      opacity: 1,
    });
    setSelectedLayerId(newId);
    setToolMode('pan');
  };

  const handleApplyCrop = () => {
    const img = stageImgRef.current;
    const currentCrop = cropRectRef.current || cropRect;
    if (
      !img ||
      !currentCrop ||
      currentCrop.w <= MIN_CROP_SIZE ||
      currentCrop.h <= MIN_CROP_SIZE
    ) {
      return;
    }

    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const rot = (((page.rotation || 0) % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const srcW = swap ? natH : natW;
    const srcH = swap ? natW : natH;

    const sx = Math.max(0, Math.floor(currentCrop.x * srcW));
    const sy = Math.max(0, Math.floor(currentCrop.y * srcH));
    const sw = Math.max(1, Math.min(srcW - sx, Math.floor(currentCrop.w * srcW)));
    const sh = Math.max(1, Math.min(srcH - sy, Math.floor(currentCrop.h * srcH)));

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = srcW;
    fullCanvas.height = srcH;
    const fctx = fullCanvas.getContext('2d');
    if (!fctx) return;

    fctx.save();
    fctx.translate(srcW / 2, srcH / 2);
    fctx.rotate((rot * Math.PI) / 180);
    fctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
    fctx.restore();

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cctx = cropCanvas.getContext('2d');
    if (!cctx) return;

    cctx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const dataUrl = cropCanvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) return;

    const remappedOverlays = layers
      .map((layer) => {
        const lx = layer.xPercent ?? 0;
        const ly = layer.yPercent ?? 0;
        const lw = layer.wPercent ?? 0;
        const lh = layer.hPercent ?? 0;
        const cx = lx + lw / 2;
        const cy = ly + lh / 2;

        const inside =
          cx >= currentCrop.x &&
          cx <= currentCrop.x + currentCrop.w &&
          cy >= currentCrop.y &&
          cy <= currentCrop.y + currentCrop.h;
        if (!inside) return null;

        return {
          ...layer,
          xPercent: Math.max(0, Math.min(0.95, (lx - currentCrop.x) / currentCrop.w)),
          yPercent: Math.max(0, Math.min(0.95, (ly - currentCrop.y) / currentCrop.h)),
          ...(lw ? { wPercent: Math.min(1, lw / currentCrop.w) } : {}),
          ...(lh ? { hPercent: Math.min(1, lh / currentCrop.h) } : {}),
        };
      })
      .filter(Boolean);

    if (onCropPage) {
      onCropPage(page.id, {
        base64,
        mime: 'image/png',
        dataUrl,
        width: sw,
        height: sh,
        overlays: remappedOverlays,
      });
    } else {
      onAddLayer(page.id, {
        id: `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'crop',
        signatureBase64: base64,
        signatureMime: 'image/png',
        name: `Crop ${sw}×${sh}`,
        xPercent: currentCrop.x,
        yPercent: currentCrop.y,
        wPercent: currentCrop.w,
        hPercent: currentCrop.h,
        opacity: 1,
      });
    }

    cropRectRef.current = null;
    setCropRect(null);
    setCropActionType(null);
    cropActionRef.current = null;
    setToolMode('pan');
  };

  const getRelPoint = (e) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 0.1, y: 0.1 };
    }
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const startCropInteraction = (e, mode, handle = null) => {
    const baseRect = cropRectRef.current || cropRect;
    if (!baseRect || toolMode !== 'crop') return;
    e.preventDefault();
    e.stopPropagation();

    if (cropActionRef.current?.cleanup) {
      cropActionRef.current.cleanup();
    }

    const snapshot = {
      mode,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origX: baseRect.x,
      origY: baseRect.y,
      origW: baseRect.w,
      origH: baseRect.h,
    };

    const onMove = (moveEvent) => {
      const act = cropActionRef.current;
      const rect = stageRef.current?.getBoundingClientRect();
      if (!act || !rect || !rect.width || !rect.height) return;

      const dx = (moveEvent.clientX - act.startX) / rect.width;
      const dy = (moveEvent.clientY - act.startY) / rect.height;

      if (act.mode === 'move') {
        const nextX = Math.max(0, Math.min(1 - act.origW, act.origX + dx));
        const nextY = Math.max(0, Math.min(1 - act.origH, act.origY + dy));
        setCropRect((prev) => {
          const next = prev
            ? { ...prev, x: nextX, y: nextY, drawing: false }
            : { x: nextX, y: nextY, w: act.origW, h: act.origH, drawing: false };
          cropRectRef.current = next;
          return next;
        });
        return;
      }

      if (act.mode === 'resize') {
        const right = act.origX + act.origW;
        const bottom = act.origY + act.origH;
        let x = act.origX;
        let y = act.origY;
        let w = act.origW;
        let h = act.origH;

        if (act.handle.includes('w')) {
          x = Math.max(0, Math.min(right - MIN_CROP_SIZE, act.origX + dx));
          w = right - x;
        }
        if (act.handle.includes('e')) {
          w = Math.max(MIN_CROP_SIZE, Math.min(1 - act.origX, act.origW + dx));
        }
        if (act.handle.includes('n')) {
          y = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, act.origY + dy));
          h = bottom - y;
        }
        if (act.handle.includes('s')) {
          h = Math.max(MIN_CROP_SIZE, Math.min(1 - act.origY, act.origH + dy));
        }

        setCropRect((prev) => {
          const next = prev
            ? { ...prev, x, y, w, h, drawing: false }
            : { x, y, w, h, drawing: false };
          cropRectRef.current = next;
          return next;
        });
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    const onUp = () => {
      cleanup();
      cropActionRef.current = null;
      setCropActionType(null);
    };

    cropActionRef.current = { ...snapshot, cleanup };
    setCropActionType(mode);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleLayerMouseDown = (e, layer) => {
    if (toolMode === 'pan' || toolMode === 'crop' || editingLayerId === layer.id) return;
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    if (!layer.locked) {
      selectLayer(layer);
    }

    setDraggingLayerId(layer.id);
    dragStateRef.current = {
      layerId: layer.id,
      startX: e.clientX,
      startY: e.clientY,
      origXPercent: layer.xPercent ?? 0.1,
      origYPercent: layer.yPercent ?? 0.1,
      rectWidth: rect.width,
      rectHeight: rect.height,
    };
  };

  const handleStageMouseDown = (e) => {
    if (toolMode === 'pan' || e.button === 1 || e.altKey) {
      e.preventDefault();
      const viewport = viewportRef.current;
      setIsPanning(true);
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origScrollLeft: viewport?.scrollLeft || 0,
        origScrollTop: viewport?.scrollTop || 0,
      };
      return;
    }

    if (
      e.target.closest('.inline-editor__layer') ||
      e.target.closest('.inline-editor__crop-box') ||
      e.target.closest('.inline-editor__crop-handle') ||
      toolMode === 'crop'
    ) {
      return;
    }

    if (editingLayerId) {
      handleFinishEditLayer(editingLayerId);
    }

    if (e.target.closest('.inline-stage')) {
      return;
    }

    const pt = getRelPoint(e);
    setSelectedLayerId(null);
    if (toolMode === 'redact') {
      setDraftRect({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    }
  };

  useEffect(() => {
    if (!draggingLayerId) return undefined;

    const onWindowMouseMove = (e) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      onUpdateLayer(
        page.id,
        drag.layerId,
        {
          xPercent: Math.max(
            0,
            Math.min(0.95, drag.origXPercent + (e.clientX - drag.startX) / drag.rectWidth)
          ),
          yPercent: Math.max(
            0,
            Math.min(0.95, drag.origYPercent + (e.clientY - drag.startY) / drag.rectHeight)
          ),
        },
        { recordHistory: false }
      );
    };

    const onWindowMouseUp = () => {
      const dragInfo = dragStateRef.current;
      if (dragInfo) {
        const currentLayer = (page.overlays || []).find((l) => l.id === dragInfo.layerId);
        if (currentLayer) {
          onUpdateLayer(
            page.id,
            dragInfo.layerId,
            {
              xPercent: currentLayer.xPercent,
              yPercent: currentLayer.yPercent,
            },
            { recordHistory: true }
          );
        }
      }

      dragStateRef.current = null;
      setDraggingLayerId(null);
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, [draggingLayerId, onUpdateLayer, page.id, page.overlays]);

  const handleStageMouseMove = (e) => {
    if (panStateRef.current) {
      const viewport = viewportRef.current;
      const { startX, startY, origScrollLeft, origScrollTop } = panStateRef.current;
      if (viewport) {
        viewport.scrollLeft = origScrollLeft - (e.clientX - startX);
        viewport.scrollTop = origScrollTop - (e.clientY - startY);
      }
      return;
    }

    if (draftRect) {
      const pt = getRelPoint(e);
      setDraftRect({
        ...draftRect,
        x: Math.min(draftRect.startX, pt.x),
        y: Math.min(draftRect.startY, pt.y),
        w: Math.abs(pt.x - draftRect.startX),
        h: Math.abs(pt.y - draftRect.startY),
      });
    }
  };

  const handleStageMouseUp = () => {
    if (panStateRef.current) {
      panStateRef.current = null;
      setIsPanning(false);
    }
    if (draftRect) {
      if (draftRect.w > 0.02 && draftRect.h > 0.01) {
        onAddLayer(page.id, {
          id: `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'redact',
          xPercent: draftRect.x,
          yPercent: draftRect.y,
          wPercent: draftRect.w,
          hPercent: draftRect.h,
          fillHex: redactFill,
          opacity: 1,
        });
      }
      setDraftRect(null);
    }
  };

  const canApplyCrop = Boolean(
    cropRect && cropRect.w > MIN_CROP_SIZE && cropRect.h > MIN_CROP_SIZE
  );

  return (
    <section className="inline-editor" data-theme={theme}>
      <div className="inline-editor__header">
        <div>
          <strong>Đang mở rộng chỉnh sửa Trang #{pageIndex + 1}</strong>
          <span className="inline-editor__sub">
            {' '}
            — {page.fileName} (gốc p.{page.pageIndex + 1})
          </span>
        </div>
        <div className="inline-editor__header-actions">
          <div className="inline-editor__zoom-group">
            <button
              type="button"
              className="inline-editor__btn"
              onClick={(e) => applyZoomAtClientPoint(zoom - ZOOM_STEP, e.clientX, e.clientY)}
              title="Thu nhỏ trang"
            >
              <ZoomOut size={15} />
            </button>
            <span className="inline-editor__zoom-label">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="inline-editor__btn"
              onClick={(e) => applyZoomAtClientPoint(zoom + ZOOM_STEP, e.clientX, e.clientY)}
              title="Phóng to trang"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="inline-editor__btn"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoom(1);
                if (viewportRef.current) {
                  viewportRef.current.scrollTop = 0;
                  viewportRef.current.scrollLeft = 0;
                }
              }}
              title="Vừa khung 100%"
            >
              <Maximize2 size={14} />
            </button>
          </div>
          <button
            type="button"
            className="inline-editor__btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Hoàn tác (Ctrl + Z)"
          >
            <Undo2 size={15} /> Undo
          </button>
          <button
            type="button"
            className="inline-editor__btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="Làm lại (Ctrl + Y)"
          >
            <Redo2 size={15} /> Redo
          </button>
          <button type="button" className="inline-editor__btn" onClick={() => onRotate(page.id)}>
            <RotateCw size={15} /> Xoay 90°
          </button>
          <button
            type="button"
            className="inline-editor__btn inline-editor__btn--close"
            onClick={onClose}
          >
            <X size={15} /> Thu gọn
          </button>
        </div>
      </div>

      <InlineEditorBar
        toolMode={toolMode}
        onChangeToolMode={handleChangeToolMode}
        textStyle={textStyle}
        onChangeTextStyle={handleChangeTextStyle}
        selectedLayer={selectedLayer}
        onPickSignature={handlePickSignatureLayer}
        onDeleteSelectedLayer={(id) => {
          if (selectedLayerId === id) setSelectedLayerId(null);
          if (editingLayerId === id) setEditingLayerId(null);
          onRemoveLayer(page.id, id);
        }}
      />

      {toolMode === 'crop' && (
        <div className="inline-editor__tools">
          <span>
            Kéo 4 góc để cắt bỏ phần thừa, kéo giữa khung để dịch chuyển (Esc để hủy).
          </span>
          <button
            type="button"
            className="inline-editor__btn inline-editor__btn--apply"
            disabled={!canApplyCrop}
            onClick={handleApplyCrop}
          >
            <Crop size={14} /> Áp dụng crop
          </button>
          <button
            type="button"
            className="inline-editor__btn"
            onClick={() => {
              const reset = { ...DEFAULT_CROP_RECT };
              cropRectRef.current = reset;
              setCropRect(reset);
            }}
          >
            <RotateCcw size={13} /> Đặt lại khung
          </button>
        </div>
      )}

      {toolMode === 'redact' && (
        <div className="inline-editor__tools">
          <label className="inline-editor__check">
            Màu nền tẩy:
            <input type="color" value={redactFill} onChange={(e) => setRedactFill(e.target.value)} />
            <span>Kéo chuột khoanh vùng chữ cần xóa</span>
          </label>
        </div>
      )}

      {selectedLayer?.type === 'text' && (
        <div className="inline-editor__tools">
          <span className="inline-editor__selected-hint">
            Đang chọn lớp #{layers.findIndex((l) => l.id === selectedLayer.id) + 1} — nhấp đúp để sửa chữ, kéo góc/cạnh để giãn
          </span>
          <button
            type="button"
            className="inline-editor__btn inline-editor__btn--apply"
            onClick={handleApplySelectedText}
          >
            <Check size={14} /> Apply
          </button>
        </div>
      )}

      <div className="inline-editor__body">
        <div
          ref={viewportRef}
          className={`inline-editor__viewport ${isPanning || toolMode === 'pan' ? 'is-panning' : ''} ${toolMode === 'crop' ? 'is-cropping' : ''
            }`}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          onMouseLeave={handleStageMouseUp}
        >
          <div
            className="inline-editor__canvas-spacer"
            style={{
              width: `${Math.max(stageSize.width, BASE_STAGE_WIDTH)}px`,
              height: `${stageSize.height}px`,
            }}
          >
            <div
              ref={stageRef}
              className="inline-editor__stage"
              style={{
                width: `${BASE_STAGE_WIDTH}px`,
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'top center',
              }}
            >
              <img
                ref={stageImgRef}
                src={previewSrc || page.thumbnail}
                alt={`Trang ${pageIndex + 1}`}
                className="inline-editor__img"
                style={{ transform: `rotate(${page.rotation || 0}deg)` }}
                draggable={false}
              />

              <InlineTextStage
                pageSrc={null}
                rotation={0}
                zoom={1}
                toolMode={toolMode}
                layers={layers.filter((l) => l.type === 'text')}
                selectedLayerId={selectedLayerId}
                editingLayerId={editingLayerId}
                onSelectLayer={(id) => {
                  const found = layers.find((l) => l.id === id);
                  if (found) selectLayer(found);
                }}
                onStartEditLayer={(id) => {
                  const found = layers.find((l) => l.id === id);
                  if (found && !found.locked) {
                    selectLayer(found);
                    setEditingLayerId(id);
                  }
                }}
                onCreateTextAt={handleCreateTextAt}
                onUpdateLayer={handleUpdateLayerInline}
                onFinishEditLayer={handleFinishEditLayer}
              />

              {layers.map((layer) => {
                if (layer.type === 'text') return null;
                const isSelected = layer.id === selectedLayerId;
                const isDragging = layer.id === draggingLayerId;

                if (layer.type === 'redact') {
                  return (
                    <div
                      key={layer.id}
                      className={`inline-editor__layer inline-editor__layer--redact ${isSelected ? 'is-selected' : ''
                        } ${isDragging ? 'is-dragging' : ''}`}
                      style={{
                        left: `${layer.xPercent * 100}%`,
                        top: `${layer.yPercent * 100}%`,
                        width: `${layer.wPercent * 100}%`,
                        height: `${layer.hPercent * 100}%`,
                        background: layer.fillHex || '#ffffff',
                      }}
                      onMouseDown={(e) => handleLayerMouseDown(e, layer)}
                    />
                  );
                }

                if (layer.type === 'signature' || layer.type === 'crop') {
                  return (
                    <img
                      key={layer.id}
                      src={`data:${layer.signatureMime};base64,${layer.signatureBase64}`}
                      alt={layer.type === 'crop' ? 'Ảnh crop' : 'Chữ ký'}
                      className={`inline-editor__layer inline-editor__layer--sig ${isSelected ? 'is-selected' : ''
                        } ${isDragging ? 'is-dragging' : ''}`}
                      style={{
                        left: `${layer.xPercent * 100}%`,
                        top: `${layer.yPercent * 100}%`,
                        width: `${(layer.wPercent || 0.22) * 100}%`,
                      }}
                      onMouseDown={(e) => handleLayerMouseDown(e, layer)}
                      draggable={false}
                    />
                  );
                }

                return null;
              })}

              {toolMode === 'crop' && cropRect && (
                <div
                  className="inline-editor__draft-rect inline-editor__crop-box"
                  onMouseDown={(e) => startCropInteraction(e, 'move')}
                  style={{
                    position: 'absolute',
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.w * 100}%`,
                    height: `${cropRect.h * 100}%`,
                    border: '2px solid #2563eb',
                    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.35)',
                    background: 'transparent',
                    pointerEvents: 'auto',
                    cursor: cropActionType === 'move' ? 'grabbing' : 'grab',
                    zIndex: 50,
                  }}
                >
                  {CROP_HANDLES.map((handle) => (
                    <span
                      key={handle}
                      className={`inline-editor__crop-handle inline-editor__crop-handle--${handle}`}
                      onMouseDown={(e) => startCropInteraction(e, 'resize', handle)}
                      style={{
                        position: 'absolute',
                        width: '16px',
                        height: '16px',
                        background: '#ffffff',
                        border: '2px solid #2563eb',
                        borderRadius: '3px',
                        boxShadow: '0 1px 4px rgba(0, 0, 0, 0.3)',
                        pointerEvents: 'auto',
                        zIndex: 60,
                        ...(handle.includes('n') ? { top: '-8px' } : { bottom: '-8px' }),
                        ...(handle.includes('w') ? { left: '-8px' } : { right: '-8px' }),
                        cursor:
                          handle === 'nw' || handle === 'se'
                            ? 'nwse-resize'
                            : 'nesw-resize',
                      }}
                    />
                  ))}
                </div>
              )}

              {draftRect && (
                <div
                  className="inline-editor__draft-rect"
                  style={{
                    left: `${draftRect.x * 100}%`,
                    top: `${draftRect.y * 100}%`,
                    width: `${draftRect.w * 100}%`,
                    height: `${draftRect.h * 100}%`,
                  }}
                />
              )}
            </div>
          </div>
        </div>

        <aside className="inline-editor__layers">
          <div className="inline-editor__layers-title">Lớp đã chỉnh sửa ({layers.length})</div>
          {layers.length === 0 && (
            <div className="inline-editor__empty">Chưa có lớp chữ, vùng tẩy hay chữ ký nào.</div>
          )}
          {layers.map((layer, i) => (
            <div
              key={layer.id}
              className={`inline-editor__layer-item ${layer.id === selectedLayerId ? 'is-selected' : ''}`}
              onClick={() => selectLayer(layer)}
            >
              <span>
                #{i + 1} [
                {layer.type === 'redact'
                  ? 'Xóa chữ'
                  : layer.type === 'signature'
                    ? 'Chữ ký'
                    : layer.type === 'crop'
                      ? 'Crop ảnh'
                      : 'Chữ'}
                ] {layer.text || layer.name || ''}
              </span>
              {layer.type === 'text' && layer.locked && (
                <button
                  type="button"
                  className="inline-editor__icon-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateLayer(page.id, layer.id, { locked: false }, { recordHistory: true });
                    selectLayer({ ...layer, locked: false });
                  }}
                  title="Mở khóa để sửa lại"
                >
                  <Pencil size={13} />
                </button>
              )}
              <button
                type="button"
                className="inline-editor__icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (selectedLayerId === layer.id) setSelectedLayerId(null);
                  if (editingLayerId === layer.id) setEditingLayerId(null);
                  onRemoveLayer(page.id, layer.id);
                }}
                title="Xóa lớp này"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </aside>
      </div>
    </section>
  );
}
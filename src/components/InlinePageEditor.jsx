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
} from 'lucide-react';
import InlineEditorBar from './InlineEditorBar';
import InlineTextStage from './InlineTextStage';
import '../styles/InlineEditor.scss';
import '../styles/InlinePageEditor.scss';

const RESIZE_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const BASE_STAGE_WIDTH = 780;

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
  theme = 'light',
}) {
  const viewportRef = useRef(null);
  const stageRef = useRef(null);
  const stageImgRef = useRef(null);
  const dragStateRef = useRef(null);
  const resizeStateRef = useRef(null);
  const panStateRef = useRef(null);
  const zoomRef = useRef(1);
  const zoomAtRef = useRef(null);

  const [toolMode, setToolMode] = useState('text'); // 'text' | 'redact' | 'signature' | 'pan'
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
  const [resizingHandle, setResizingHandle] = useState(null);
  const [draftRect, setDraftRect] = useState(null);

  const layers = useMemo(() => page.overlays || [], [page.overlays]);
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || null;

  zoomRef.current = zoom;

  useEffect(() => {
    setSelectedLayerId(null);
    setEditingLayerId(null);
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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndo, canRedo, onUndo, onRedo]);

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

  const handleResizeMouseDown = (e, layer, handle) => {
    if (toolMode === 'pan' || layer.locked) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    selectLayer(layer);
    setResizingHandle(handle);
    resizeStateRef.current = {
      layerId: layer.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.xPercent ?? 0.1,
      origY: layer.yPercent ?? 0.1,
      origScaleX: layer.scaleX ?? 1,
      origScaleY: layer.scaleY ?? 1,
      rectWidth: rect.width,
      rectHeight: rect.height,
    };
  };

  const handleLayerMouseDown = (e, layer) => {
    if (toolMode === 'pan' || editingLayerId === layer.id) return;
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
      e.target.closest('.inline-stage')
    ) {
      return;
    }

    if (editingLayerId) {
      handleFinishEditLayer(editingLayerId);
    }
    setSelectedLayerId(null);

    const pt = getRelPoint(e);
    if (toolMode === 'redact') {
      setDraftRect({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    }
  };

  useEffect(() => {
    if (!draggingLayerId && !resizingHandle) return undefined;

    const onWindowMouseMove = (e) => {
      if (resizeStateRef.current) {
        const {
          layerId,
          handle,
          startX,
          startY,
          origX,
          origY,
          origScaleX,
          origScaleY,
          rectWidth,
          rectHeight,
        } = resizeStateRef.current;

        const dx = e.clientX - startX;
        const dy = e.clientY - startY;

        let nextScaleX = origScaleX;
        let nextScaleY = origScaleY;
        let nextX = origX;
        let nextY = origY;

        if (handle.includes('e')) nextScaleX = origScaleX + dx / 90;
        if (handle.includes('w')) {
          nextScaleX = origScaleX - dx / 90;
          nextX = origX + dx / rectWidth;
        }
        if (handle.includes('s')) nextScaleY = origScaleY + dy / 45;
        if (handle.includes('n')) {
          nextScaleY = origScaleY - dy / 45;
          nextY = origY + dy / rectHeight;
        }

        if (handle.length === 2 && !e.shiftKey) {
          const delta = Math.abs(dx) >= Math.abs(dy) ? dx / 90 : dy / 45;
          const uniform = Math.max(0.35, Math.min(5, Number((origScaleX + delta).toFixed(2))));
          onUpdateLayer(
            page.id,
            layerId,
            {
              xPercent: Math.max(0, Math.min(0.95, nextX)),
              yPercent: Math.max(0, Math.min(0.95, nextY)),
              scaleX: uniform,
              scaleY: uniform,
            },
            { recordHistory: false }
          );
          return;
        }

        onUpdateLayer(
          page.id,
          layerId,
          {
            xPercent: Math.max(0, Math.min(0.95, nextX)),
            yPercent: Math.max(0, Math.min(0.95, nextY)),
            scaleX: Math.max(0.35, Math.min(6, Number(nextScaleX.toFixed(2)))),
            scaleY: Math.max(0.35, Math.min(6, Number(nextScaleY.toFixed(2)))),
          },
          { recordHistory: false }
        );
        return;
      }

      if (dragStateRef.current) {
        const {
          layerId,
          startX,
          startY,
          origXPercent,
          origYPercent,
          rectWidth,
          rectHeight,
        } = dragStateRef.current;

        onUpdateLayer(
          page.id,
          layerId,
          {
            xPercent: Math.max(
              0,
              Math.min(0.95, origXPercent + (e.clientX - startX) / rectWidth)
            ),
            yPercent: Math.max(
              0,
              Math.min(0.95, origYPercent + (e.clientY - startY) / rectHeight)
            ),
          },
          { recordHistory: false }
        );
      }
    };

    const onWindowMouseUp = () => {
      const resizeInfo = resizeStateRef.current;
      const dragInfo = dragStateRef.current;

      if (resizeInfo) {
        const currentLayer = (page.overlays || []).find((l) => l.id === resizeInfo.layerId);
        if (currentLayer) {
          onUpdateLayer(
            page.id,
            resizeInfo.layerId,
            {
              xPercent: currentLayer.xPercent,
              yPercent: currentLayer.yPercent,
              scaleX: currentLayer.scaleX,
              scaleY: currentLayer.scaleY,
            },
            { recordHistory: true }
          );
        }
      } else if (dragInfo) {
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

      resizeStateRef.current = null;
      dragStateRef.current = null;
      setResizingHandle(null);
      setDraggingLayerId(null);
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, [draggingLayerId, resizingHandle, onUpdateLayer, page.id, page.overlays]);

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
        onChangeToolMode={setToolMode}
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
          className={`inline-editor__viewport ${isPanning || toolMode === 'pan' ? 'is-panning' : ''}`}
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

                if (layer.type === 'signature') {
                  return (
                    <img
                      key={layer.id}
                      src={`data:${layer.signatureMime};base64,${layer.signatureBase64}`}
                      alt="Chữ ký"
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

              {/* {selectedLayer?.type === 'text' && !selectedLayer.locked && editingLayerId !== selectedLayer.id && (
                <div
                  className="inline-editor__layer inline-editor__layer--text is-selected"
                  style={{
                    position: 'absolute',
                    left: `${selectedLayer.xPercent * 100}%`,
                    top: `${selectedLayer.yPercent * 100}%`,
                    color: 'transparent',
                    fontSize: `${selectedLayer.fontSize || 14}px`,
                    fontWeight: selectedLayer.bold ? 700 : 400,
                    pointerEvents: 'none',
                    transform: [
                      selectedLayer.watermark ? 'rotate(-38deg)' : '',
                      selectedLayer.scaleX || selectedLayer.scaleY
                        ? `scale(${selectedLayer.scaleX ?? 1}, ${selectedLayer.scaleY ?? 1})`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || 'none',
                    transformOrigin: 'top left',
                  }}
                >
                  {selectedLayer.text || ' '}
                  {RESIZE_HANDLES.map((handle) => (
                    <span
                      key={handle}
                      className={`inline-editor__handle inline-editor__handle--${handle}`}
                      style={{ pointerEvents: 'auto' }}
                      onMouseDown={(e) => handleResizeMouseDown(e, selectedLayer, handle)}
                    />
                  ))}
                </div>
              )} */}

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
                {layer.type === 'redact' ? 'Xóa chữ' : layer.type === 'signature' ? 'Chữ ký' : 'Chữ'}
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
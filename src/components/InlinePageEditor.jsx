import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Type,
  Eraser,
  Stamp,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Hand,
  Check,
  Pencil,
  Undo2,
  Redo2,
} from 'lucide-react';
import '../styles/InlinePageEditor.scss';

const FONT_OPTIONS = [
  { value: 'times', label: 'Times New Roman' },
  { value: 'arial', label: 'Arial' },
  { value: 'calibri', label: 'Calibri' },
];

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
}) {
  const viewportRef = useRef(null);
  const stageRef = useRef(null);
  const stageImgRef = useRef(null);
  const dragStateRef = useRef(null);
  const resizeStateRef = useRef(null);
  const panStateRef = useRef(null);
  const zoomRef = useRef(1);
  const zoomAtRef = useRef(null);

  const [tool, setTool] = useState('text'); // 'text' | 'redact' | 'signature' | 'pan'
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState('times');
  const [bold, setBold] = useState(false);
  const [colorHex, setColorHex] = useState('#0f172a');
  const [fontSize, setFontSize] = useState(14);
  const [watermark, setWatermark] = useState(false);
  const [redactFill, setRedactFill] = useState('#ffffff');

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [stageSize, setStageSize] = useState({
    width: BASE_STAGE_WIDTH,
    height: 1040,
  });
  const [isPanning, setIsPanning] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [draggingLayerId, setDraggingLayerId] = useState(null);
  const [resizingHandle, setResizingHandle] = useState(null);
  const [draftRect, setDraftRect] = useState(null);

  const layers = useMemo(() => page.overlays || [], [page.overlays]);
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || null;

  zoomRef.current = zoom;

  useEffect(() => {
    if (selectedLayerId && !layers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(null);
    }
  }, [layers, selectedLayerId]);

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
      setTool('text');
      setText(layer.text || '');
      setFontFamily(layer.fontFamily || 'times');
      setFontSize(Number(layer.fontSize) || 14);
      setColorHex(layer.colorHex || '#0f172a');
      setBold(Boolean(layer.bold));
      setWatermark(Boolean(layer.watermark));
    }
  };

  const updateSelectedTextPatch = (patch, options = {}) => {
    if (!selectedLayer || selectedLayer.type !== 'text') return;
    onUpdateLayer(page.id, selectedLayer.id, patch, options);
  };

  const handleFontChange = (nextFont) => {
    setFontFamily(nextFont);
    updateSelectedTextPatch({ fontFamily: nextFont }, { recordHistory: true });
  };

  const handleColorChange = (nextColor) => {
    setColorHex(nextColor);
    updateSelectedTextPatch({ colorHex: nextColor }, { recordHistory: true });
  };

  const handleFontSizeChange = (rawVal) => {
    const parsed = Math.max(8, Math.min(72, Number(rawVal) || 14));
    setFontSize(rawVal);
    updateSelectedTextPatch({ fontSize: parsed }, { recordHistory: true });
  };

  const handleBoldChange = (checked) => {
    setBold(checked);
    updateSelectedTextPatch({ bold: checked }, { recordHistory: true });
  };

  const handleWatermarkChange = (checked) => {
    setWatermark(checked);
    updateSelectedTextPatch(
      {
        watermark: checked,
        opacity: checked ? 0.25 : 1,
      },
      { recordHistory: true }
    );
  };

  const handleTextInputChange = (val) => {
    setText(val);
    if (selectedLayer?.type === 'text') {
      onUpdateLayer(page.id, selectedLayer.id, { text: val }, { recordHistory: false });
    }
  };

  const handleApplySelectedText = () => {
    if (!selectedLayer || selectedLayer.type !== 'text') return;
    const isWm = Boolean(watermark);
    const nextText = (text || selectedLayer.text || '').trim() || selectedLayer.text;

    onUpdateLayer(
      page.id,
      selectedLayer.id,
      {
        text: nextText,
        fontFamily,
        bold,
        colorHex,
        fontSize: Math.max(8, Math.min(72, Number(fontSize) || 14)),
        watermark: isWm,
        opacity: isWm ? 0.25 : 1,
        locked: true,
      },
      { recordHistory: true }
    );

    setSelectedLayerId(null);
    setDraggingLayerId(null);
    setResizingHandle(null);
    dragStateRef.current = null;
    resizeStateRef.current = null;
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
    if (tool === 'pan' || layer.locked) return;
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
    if (tool === 'pan') return;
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

  const handleStageMouseDown = async (e) => {
    if (tool === 'pan' || e.button === 1 || e.altKey) {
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

    if (e.target.closest('.inline-editor__layer')) return;
    setSelectedLayerId(null);

    const pt = getRelPoint(e);

    if (tool === 'text') {
      if (!text.trim()) return;
      const newId = `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const isWm = Boolean(watermark);
      onAddLayer(page.id, {
        id: newId,
        type: 'text',
        text: text.trim(),
        fontFamily,
        bold,
        colorHex,
        fontSize: Number(fontSize) || 14,
        watermark: isWm,
        opacity: isWm ? 0.25 : 1,
        xPercent: pt.x,
        yPercent: pt.y,
        scaleX: 1,
        scaleY: 1,
        locked: false,
      });
      setSelectedLayerId(newId);
    } else if (tool === 'redact') {
      setDraftRect({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    } else if (tool === 'signature') {
      const img = await onPickSignature();
      if (!img) return;
      const newId = `lyr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      onAddLayer(page.id, {
        id: newId,
        type: 'signature',
        signatureBase64: img.base64,
        signatureMime: img.mime,
        name: img.name,
        xPercent: pt.x,
        yPercent: pt.y,
        wPercent: 0.22,
        opacity: 1,
      });
      setSelectedLayerId(newId);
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
    <section className="inline-editor">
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

      <div className="inline-editor__tools">
        <button
          type="button"
          className={`inline-editor__tool ${tool === 'text' ? 'is-active' : ''}`}
          onClick={() => setTool('text')}
        >
          <Type size={15} /> Thêm chữ
        </button>
        <button
          type="button"
          className={`inline-editor__tool ${tool === 'redact' ? 'is-active' : ''}`}
          onClick={() => setTool('redact')}
        >
          <Eraser size={15} /> Xóa chữ (vùng tẩy)
        </button>
        <button
          type="button"
          className={`inline-editor__tool ${tool === 'signature' ? 'is-active' : ''}`}
          onClick={() => setTool('signature')}
        >
          <Stamp size={15} /> Chèn chữ ký
        </button>
        <button
          type="button"
          className={`inline-editor__tool ${tool === 'pan' ? 'is-active' : ''}`}
          onClick={() => setTool('pan')}
          title="Kéo dịch trang (hoặc giữ Alt + kéo)"
        >
          <Hand size={15} /> Kéo trang
        </button>

        {tool === 'text' && (
          <>
            <input
              className="inline-editor__input"
              value={text}
              onChange={(e) => handleTextInputChange(e.target.value)}
              placeholder={
                selectedLayer?.type === 'text'
                  ? 'Đang sửa chữ đã chọn...'
                  : 'Nhập chữ rồi click vào trang...'
              }
            />
            <select
              className="inline-editor__select"
              value={fontFamily}
              onChange={(e) => handleFontChange(e.target.value)}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <input
              type="color"
              value={colorHex}
              onChange={(e) => handleColorChange(e.target.value)}
              title="Màu chữ"
            />
            <input
              type="number"
              min="8"
              max="72"
              className="inline-editor__num"
              value={fontSize}
              onChange={(e) => handleFontSizeChange(e.target.value)}
              title="Cỡ chữ"
            />
            <label className="inline-editor__check">
              <input type="checkbox" checked={bold} onChange={(e) => handleBoldChange(e.target.checked)} />
              Đậm
            </label>
            <label className="inline-editor__check">
              <input
                type="checkbox"
                checked={watermark}
                onChange={(e) => handleWatermarkChange(e.target.checked)}
              />
              Watermark
            </label>
            {selectedLayer?.type === 'text' && (
              <button
                type="button"
                className="inline-editor__btn inline-editor__btn--apply"
                onClick={handleApplySelectedText}
                title="Chốt chữ để không bị đổi nhầm khi kéo hoặc thu phóng"
              >
                <Check size={14} /> Apply
              </button>
            )}
          </>
        )}

        {tool === 'redact' && (
          <label className="inline-editor__check">
            Màu nền tẩy:
            <input type="color" value={redactFill} onChange={(e) => setRedactFill(e.target.value)} />
            <span>Kéo chuột khoanh vùng chữ cần xóa</span>
          </label>
        )}

        {selectedLayer?.type === 'text' && (
          <span className="inline-editor__selected-hint">
            Đang chọn lớp #{layers.findIndex((l) => l.id === selectedLayer.id) + 1} — kéo góc/cạnh để giãn chữ
          </span>
        )}
      </div>

      <div className="inline-editor__body">
        <div
          ref={viewportRef}
          className={`inline-editor__viewport ${isPanning || tool === 'pan' ? 'is-panning' : ''}`}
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

              {layers.map((layer) => {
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

                const transforms = [];
                if (layer.watermark) transforms.push('rotate(-38deg)');
                const sx = layer.scaleX ?? 1;
                const sy = layer.scaleY ?? 1;
                if (sx !== 1 || sy !== 1) transforms.push(`scale(${sx}, ${sy})`);

                return (
                  <div
                    key={layer.id}
                    className={`inline-editor__layer inline-editor__layer--text ${isSelected ? 'is-selected' : ''
                      } ${layer.locked ? 'is-locked' : ''} ${isDragging ? 'is-dragging' : ''
                      }`}
                    style={{
                      left: `${layer.xPercent * 100}%`,
                      top: `${layer.yPercent * 100}%`,
                      color: layer.colorHex,
                      fontSize: `${layer.fontSize || 14}px`,
                      fontWeight: layer.bold ? 700 : 400,
                      fontFamily:
                        layer.fontFamily === 'times'
                          ? '"Times New Roman", Times, serif'
                          : layer.fontFamily === 'calibri'
                            ? 'Calibri, sans-serif'
                            : 'Arial, sans-serif',
                      opacity: layer.opacity ?? 1,
                      transform: transforms.length ? transforms.join(' ') : 'none',
                      transformOrigin: 'top left',
                    }}
                    onMouseDown={(e) => handleLayerMouseDown(e, layer)}
                  >
                    {layer.text}
                    {isSelected &&
                      !layer.locked &&
                      RESIZE_HANDLES.map((handle) => (
                        <span
                          key={handle}
                          className={`inline-editor__handle inline-editor__handle--${handle}`}
                          onMouseDown={(e) => handleResizeMouseDown(e, layer, handle)}
                        />
                      ))}
                  </div>
                );
              })}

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
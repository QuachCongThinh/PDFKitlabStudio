import React, { useEffect, useRef, useState } from 'react';

const BASE_STAGE_WIDTH = 780;
const CORNER_HANDLES = ['nw', 'ne', 'se', 'sw'];

function getLayerRotationDeg(layer) {
  if (
    layer.rotation !== undefined &&
    layer.rotation !== null &&
    !Number.isNaN(Number(layer.rotation))
  ) {
    return Number(layer.rotation);
  }
  return layer.watermark ? -38 : 0;
}

export default function InlineTextStage({
  pageSrc = null,
  rotation = 0,
  zoom = 1,
  toolMode = 'pan',
  layers = [],
  selectedLayerId = null,
  editingLayerId = null,
  onSelectLayer,
  onStartEditLayer,
  onCreateTextAt,
  onUpdateLayer,
  onFinishEditLayer,
}) {
  const overlayRef = useRef(null);
  const editorRef = useRef(null);
  const actionRef = useRef(null);
  const layersRef = useRef(layers);
  const justCreatedRef = useRef(false);
  const [activeAction, setActiveAction] = useState(null);

  layersRef.current = layers;

  useEffect(() => {
    if (!editingLayerId) return undefined;
    const raf = requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
    return () => cancelAnimationFrame(raf);
  }, [editingLayerId]);

  useEffect(() => {
    if (!activeAction) return undefined;

    const handleMouseMove = (e) => {
      const act = actionRef.current;
      const parentEl = overlayRef.current?.parentElement;
      if (!act || !parentEl) return;
      const rect = parentEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (act.mode === 'drag') {
        const dx = (e.clientX - act.startX) / rect.width;
        const dy = (e.clientY - act.startY) / rect.height;
        onUpdateLayer?.(
          act.id,
          {
            xPercent: Math.max(0, Math.min(0.95, act.origX + dx)),
            yPercent: Math.max(0, Math.min(0.95, act.origY + dy)),
          },
          { recordHistory: false }
        );
        return;
      }

      if (act.mode === 'resize') {
        const distNow = Math.hypot(e.clientX - act.centerX, e.clientY - act.centerY);
        const ratio = act.startDist > 6 ? distNow / act.startDist : 1;
        const nextScale = Math.max(
          0.35,
          Math.min(5, Number((act.origScale * ratio).toFixed(2)))
        );

        onUpdateLayer?.(
          act.id,
          {
            scaleX: nextScale,
            scaleY: nextScale,
          },
          { recordHistory: false }
        );
        return;
      }

      if (act.mode === 'rotate') {
        const angleRad = Math.atan2(e.clientY - act.centerY, e.clientX - act.centerX);
        const angleDeg = (angleRad * 180) / Math.PI + 90;
        const deltaDeg = angleDeg - act.startAngleDeg;
        let nextRot = Math.round((act.origRotation + deltaDeg) % 360);
        if (nextRot < 0) nextRot += 360;
        if (e.shiftKey) nextRot = Math.round(nextRot / 15) * 15;
        onUpdateLayer?.(act.id, { rotation: nextRot }, { recordHistory: false });
      }
    };

    const handleMouseUp = () => {
      const act = actionRef.current;
      actionRef.current = null;
      setActiveAction(null);

      if (!act) return;
      const current = layersRef.current.find((l) => l.id === act.id);
      if (!current) return;

      if (act.mode === 'drag') {
        onUpdateLayer?.(
          act.id,
          { xPercent: current.xPercent, yPercent: current.yPercent },
          { recordHistory: true }
        );
      } else if (act.mode === 'resize') {
        onUpdateLayer?.(
          act.id,
          { scaleX: current.scaleX, scaleY: current.scaleY },
          { recordHistory: true }
        );
      } else if (act.mode === 'rotate') {
        onUpdateLayer?.(
          act.id,
          { rotation: current.rotation },
          { recordHistory: true }
        );
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [activeAction, onUpdateLayer]);

  const handleOverlayMouseDown = (e) => {
    if (toolMode !== 'text' || e.button !== 0) return;
    if (
      e.target.closest('.inline-stage__editor') ||
      e.target.closest('.inline-stage__text') ||
      e.target.closest('.inline-stage__handle') ||
      e.target.closest('.inline-stage__rotate-handle')
    ) {
      return;
    }

    const parentEl = overlayRef.current?.parentElement;
    if (!parentEl) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = parentEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const xPercent = Math.max(0, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const yPercent = Math.max(0, Math.min(0.95, (e.clientY - rect.top) / rect.height));

    justCreatedRef.current = true;
    setTimeout(() => {
      justCreatedRef.current = false;
    }, 120);

    onCreateTextAt?.(xPercent, yPercent);
  };

  const beginDragLayer = (e, layer) => {
    if (editingLayerId === layer.id || toolMode === 'pan' || layer.locked) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectLayer?.(layer.id);

    actionRef.current = {
      mode: 'drag',
      id: layer.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.xPercent ?? 0.1,
      origY: layer.yPercent ?? 0.1,
    };
    setActiveAction('drag');
  };

  const beginResizeLayer = (e, layer, handle) => {
    if (toolMode === 'pan' || layer.locked) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectLayer?.(layer.id);

    const boxEl = e.currentTarget.closest('.inline-stage__text');
    const boxRect = boxEl?.getBoundingClientRect();
    const centerX = boxRect ? boxRect.left + boxRect.width / 2 : e.clientX;
    const centerY = boxRect ? boxRect.top + boxRect.height / 2 : e.clientY;
    const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY);

    actionRef.current = {
      mode: 'resize',
      id: layer.id,
      handle,
      centerX,
      centerY,
      startDist,
      origScale: layer.scaleX ?? 1,
    };
    setActiveAction('resize');
  };

  const beginRotateLayer = (e, layer) => {
    if (toolMode === 'pan' || layer.locked) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectLayer?.(layer.id);

    const boxEl = e.currentTarget.closest('.inline-stage__text');
    const boxRect = boxEl?.getBoundingClientRect();
    const centerX = boxRect ? boxRect.left + boxRect.width / 2 : e.clientX;
    const centerY = boxRect ? boxRect.top + boxRect.height / 2 : e.clientY;
    const startAngleDeg =
      (Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180) / Math.PI + 90;

    actionRef.current = {
      mode: 'rotate',
      id: layer.id,
      centerX,
      centerY,
      startAngleDeg,
      origRotation: getLayerRotationDeg(layer),
    };
    setActiveAction('rotate');
  };

  const stageScale = (BASE_STAGE_WIDTH * zoom) / 780;
  const isTextMode = toolMode === 'text';

  return (
    <div
      ref={overlayRef}
      className={`inline-stage inline-stage--mode-${toolMode}`}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        cursor: isTextMode ? 'crosshair' : 'inherit',
        pointerEvents: isTextMode ? 'auto' : 'none',
        zIndex: isTextMode ? 25 : 10,
      }}
      onMouseDown={handleOverlayMouseDown}
    >
      {pageSrc && (
        <img
          src={pageSrc}
          alt="Trang PDF"
          className="inline-stage__img"
          style={{
            transform: `rotate(${rotation || 0}deg)`,
            width: '100%',
            display: 'block',
            userSelect: 'none',
          }}
          draggable={false}
        />
      )}

      {layers.map((layer) => {
        if (layer.type !== 'text') return null;

        const isEditing = editingLayerId === layer.id;
        const isSelected = selectedLayerId === layer.id;
        const isDragging = activeAction === 'drag' && isSelected;

        const fontFamily =
          layer.fontFamily === 'times'
            ? '"Times New Roman", Times, serif'
            : layer.fontFamily === 'calibri'
              ? 'Calibri, sans-serif'
              : 'Arial, sans-serif';

        const layerRot = getLayerRotationDeg(layer);
        const sx = layer.scaleX ?? 1;
        const sy = layer.scaleY ?? 1;
        const invSx = 1 / (sx || 1);
        const invSy = 1 / (sy || 1);

        const transforms = [];
        if (layerRot) transforms.push(`rotate(${layerRot}deg)`);
        if (sx !== 1 || sy !== 1) transforms.push(`scale(${sx}, ${sy})`);

        const baseStyle = {
          position: 'absolute',
          left: `${(layer.xPercent ?? 0.1) * 100}%`,
          top: `${(layer.yPercent ?? 0.1) * 100}%`,
          color: layer.colorHex || '#0f172a',
          fontSize: `${(Number(layer.fontSize) || 14) * stageScale}px`,
          fontWeight: layer.bold ? 700 : 400,
          fontFamily,
          opacity: layer.watermark ? 0.25 : layer.opacity ?? 1,
          transform: transforms.length ? transforms.join(' ') : 'none',
          transformOrigin: 'center center',
          pointerEvents: 'auto',
        };

        if (isEditing) {
          const lineCount = Math.max(1, String(layer.text || '').split('\n').length);
          return (
            <textarea
              key={layer.id}
              ref={editorRef}
              className="inline-stage__editor"
              value={layer.text || ''}
              placeholder="Gõ nội dung..."
              rows={lineCount}
              style={{
                ...baseStyle,
                minWidth: '140px',
                background: 'rgba(255, 255, 255, 0.96)',
                border: '1px dashed #2563eb',
                borderRadius: '3px',
                outline: 'none',
                resize: 'both',
                padding: '2px 6px',
                lineHeight: 1.2,
                zIndex: 40,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                onUpdateLayer?.(layer.id, { text: e.target.value }, { recordHistory: false })
              }
              onBlur={() => {
                if (justCreatedRef.current) return;
                onFinishEditLayer?.(layer.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onFinishEditLayer?.(layer.id);
                }
              }}
            />
          );
        }

        return (
          <div
            key={layer.id}
            className={`inline-stage__text ${isSelected ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''
              }`}
            style={{
              ...baseStyle,
              whiteSpace: 'pre-wrap',
              padding: '2px 6px',
              lineHeight: 1.2,
              cursor: isDragging ? 'grabbing' : 'grab',
              border: isSelected ? `${1.5 * invSx}px solid #2563eb` : '1px solid transparent',
              borderRadius: '0px',
              outline: 'none',
              borderRadius: '3px',
              zIndex: isSelected ? 32 : 26,
            }}
            onMouseDown={(e) => beginDragLayer(e, layer)}
            onClick={(e) => {
              e.stopPropagation();
              onSelectLayer?.(layer.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onSelectLayer?.(layer.id);
              onStartEditLayer?.(layer.id);
            }}
          >
            {layer.text}

            {isSelected && !layer.locked && (
              <>
                <span
                  className="inline-stage__rotate-stem"
                  style={{
                    position: 'absolute',
                    top: `${-16 * invSy}px`,
                    left: '50%',
                    width: '1px',
                    height: `${16 * invSy}px`,
                    background: '#2563eb',
                    transform: 'translateX(-50%)',
                    pointerEvents: 'none',
                  }}
                />
                <button
                  type="button"
                  className="inline-stage__rotate-handle"
                  title="Kéo để xoay toàn bộ khối chữ (giữ Shift để snap 15°)"
                  onMouseDown={(e) => beginRotateLayer(e, layer)}
                  style={{
                    position: 'absolute',
                    top: `${-23 * invSy}px`,
                    left: '50%',
                    transform: `translate(-50%, 0) scale(${invSx}, ${invSy})`,
                    width: '10px',
                    height: '10px',
                    borderRadius: '999px',
                    border: '1.5px solid #2563eb',
                    background: '#ffffff',
                    cursor: activeAction === 'rotate' ? 'grabbing' : 'grab',
                    padding: 0,
                  }}
                />
                {CORNER_HANDLES.map((handle) => (
                  <span
                    key={handle}
                    className={`inline-stage__handle inline-stage__handle--${handle}`}
                    onMouseDown={(e) => beginResizeLayer(e, layer, handle)}
                    style={{
                      position: 'absolute',
                      width: '6px',
                      height: '6px',
                      background: '#ffffff',
                      border: '1.5px solid #2563eb',
                      borderRadius: '1px',
                      transform: `scale(${invSx}, ${invSy})`,
                      ...(handle.includes('n') ? { top: '-3px' } : {}),
                      ...(handle.includes('s') ? { bottom: '-3px' } : {}),
                      ...(handle.includes('w') ? { left: '-3px' } : {}),
                      ...(handle.includes('e') ? { right: '-3px' } : {}),
                      ...(handle === 'nw' || handle === 'se' ? { cursor: 'nwse-resize' } : {}),
                      ...(handle === 'ne' || handle === 'sw' ? { cursor: 'nesw-resize' } : {}),
                    }}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
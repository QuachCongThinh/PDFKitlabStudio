import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import '../styles/PageGrid.scss';

function PageCardVisual({
  page,
  index,
  isSelected,
  isBlank,
  isEditing,
  isDragging,
  isOverlay,
  unfoldIndex,
  onSelect,
  onPreview,
}) {
  const layerCount = Array.isArray(page.overlays)
    ? page.overlays.length
    : page.overlay
      ? 1
      : 0;

  const cardClassName = [
    'page-card',
    isSelected ? 'page-card--selected' : '',
    isEditing ? 'page-card--editing' : '',
    isBlank ? 'page-card--blank' : '',
    isDragging ? 'page-card--dragging' : '',
    isOverlay ? 'page-card--overlay' : '',
    unfoldIndex !== null && unfoldIndex !== undefined ? 'page-card--unfold' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const cardStyle =
    unfoldIndex !== null && unfoldIndex !== undefined
      ? { '--unfold-index': unfoldIndex }
      : undefined;

  return (
    <div className={cardClassName} style={cardStyle}>
      <div className="page-card__top">
        <span className="page-card__badge">#{index + 1}</span>
        {isBlank && (
          <span className="page-card__badge page-card__badge--blank">TRẮNG</span>
        )}
        {layerCount > 0 && (
          <span className="page-card__badge page-card__badge--edited">
            {layerCount} LỚP
          </span>
        )}
      </div>

      <div className="page-card__thumb-wrap">
        <img
          src={page.thumbnail}
          alt={`Trang ${index + 1}`}
          className="page-card__thumb"
          style={{ transform: `rotate(${page.rotation || 0}deg)` }}
        />
      </div>

      <div className="page-card__meta">
        <div className="page-card__filename" title={page.fileName}>
          {page.fileName}
        </div>
        <div className="page-card__sub">
          Gốc: p.{page.pageIndex + 1} • Mực: {((page.inkRatio || 0) * 100).toFixed(2)}%
        </div>
      </div>
    </div>
  );
}

function SortablePageCard({
  page,
  index,
  isSelected,
  isBlank,
  isEditing,
  isDragging,
  unfoldIndex,
  onSelect,
  onPreview,
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: page.id });
  const dndStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={dndStyle}
      {...attributes}
      {...listeners}
      onClick={(e) => onSelect(page.id, index, e)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onPreview?.(page.id);
      }}
    >
      <PageCardVisual
        page={page}
        index={index}
        isSelected={isSelected}
        isBlank={isBlank}
        isEditing={isEditing}
        isDragging={isDragging}
        unfoldIndex={unfoldIndex}
      />
    </div>
  );
}

export default function PageGrid({
  pages,
  selectedIds,
  blankIdSet,
  editingPageId,
  onSelectPage,
  onPreviewPage,
  onReorderMulti,
}) {
  const [activeId, setActiveId] = useState(null);
  const [overlayPhase, setOverlayPhase] = useState('idle'); // 'idle' | 'collapsing' | 'gathered'
  const [unfoldMap, setUnfoldMap] = useState(new Map());

  const phaseTimerRef = useRef(null);
  const unfoldTimerRef = useRef(null);
  const pendingUnfoldIdsRef = useRef(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  useEffect(() => {
    return () => {
      clearTimeout(phaseTimerRef.current);
      clearTimeout(unfoldTimerRef.current);
    };
  }, []);

  // Kích hoạt hiệu ứng bung ra sau khi mảng pages đã cập nhật thứ tự mới
  useEffect(() => {
    const movingIds = pendingUnfoldIdsRef.current;
    if (!movingIds || movingIds.size === 0) return;
    pendingUnfoldIdsRef.current = null;

    const nextUnfold = new Map();
    let idx = 0;
    pages.forEach((p) => {
      if (movingIds.has(p.id)) {
        nextUnfold.set(p.id, idx++);
      }
    });
    setUnfoldMap(nextUnfold);

    clearTimeout(unfoldTimerRef.current);
    unfoldTimerRef.current = setTimeout(() => {
      setUnfoldMap(new Map());
    }, 520);
  }, [pages]);

  const clearDragVisual = () => {
    clearTimeout(phaseTimerRef.current);
    setActiveId(null);
    setOverlayPhase('idle');
  };

  const handleDragStart = (event) => {
    setActiveId(event.active.id);
    setOverlayPhase('collapsing');

    clearTimeout(phaseTimerRef.current);
    phaseTimerRef.current = setTimeout(() => {
      setOverlayPhase('gathered');
    }, 90);
  };

  const handleDragCancel = () => {
    clearDragVisual();
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    const movingIds =
      active?.id && selectedIds.has(active.id)
        ? new Set(selectedIds)
        : active?.id
          ? new Set([active.id])
          : new Set();

    clearDragVisual();

    if (!over || active.id === over.id) return;

    const activeIndex = pages.findIndex((p) => p.id === active.id);
    const overIndex = pages.findIndex((p) => p.id === over.id);
    if (activeIndex === -1 || overIndex === -1) return;

    // Truyền rõ insertAfter theo hướng kéo để kéo ngược về trang đầu (#1) luôn chèn trước thẻ 0
    const insertAfter = overIndex === 0 ? false : activeIndex < overIndex;

    pendingUnfoldIdsRef.current = movingIds;
    onReorderMulti(active.id, over.id, activeIndex, overIndex, insertAfter);
  };

  if (pages.length === 0) {
    return (
      <div className="page-grid__empty">
        Bấm <strong>Mở / Gộp PDF</strong> để bắt đầu. Hỗ trợ chọn nhiều trang bằng{' '}
        <code>Ctrl</code> / <code>Shift</code> và kéo thả cả nhóm.
      </div>
    );
  }

  const movingIds =
    activeId && selectedIds.has(activeId)
      ? selectedIds
      : activeId
        ? new Set([activeId])
        : new Set();
  const overlayPages = pages.filter((p) => movingIds.has(p.id));
  const stackSlice = overlayPages.slice(0, 4);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
        <div className="page-grid">
          {pages.map((page, index) => (
            <SortablePageCard
              key={page.id}
              page={page}
              index={index}
              isSelected={selectedIds.has(page.id)}
              isBlank={blankIdSet.has(page.id)}
              isEditing={editingPageId === page.id}
              isDragging={movingIds.has(page.id) && activeId !== null}
              unfoldIndex={unfoldMap.get(page.id) ?? null}
              onSelect={onSelectPage}
              onPreview={onPreviewPage}
            />
          ))}
        </div>
      </SortableContext>

      <DragOverlay dropAnimation={null}>
        {stackSlice.length > 0 && (
          <div className="page-grid__overlay-stack">
            {stackSlice.map((p, idx) => {
              const centerOffset = idx - (stackSlice.length - 1) / 2;
              const phaseClass =
                overlayPhase === 'gathered'
                  ? 'page-grid__overlay-card--gathered'
                  : 'page-grid__overlay-card--collapsing';

              return (
                <div
                  key={p.id}
                  className={`page-grid__overlay-card ${phaseClass}`}
                  style={{
                    '--fan-index': centerOffset,
                    '--stack-index': idx,
                    '--stack-offset': centerOffset,
                    zIndex: 50 - idx,
                  }}
                >
                  <PageCardVisual
                    page={p}
                    index={pages.findIndex((item) => item.id === p.id)}
                    isSelected
                    isBlank={blankIdSet.has(p.id)}
                    isOverlay
                  />
                </div>
              );
            })}
            {overlayPages.length > 4 && (
              <span className="page-grid__overlay-count">
                +{overlayPages.length - 4} trang
              </span>
            )}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
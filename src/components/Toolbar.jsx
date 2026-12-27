import React, { useState, useRef, useEffect } from 'react';
import {
  FilePlus2,
  FolderOpen,
  ImagePlus,
  RotateCw,
  Trash2,
  Sparkles,
  PenTool,
  Scissors,
  Minimize2,
  Eye,
  Printer,
  Save,
  Download,
  Sun,
  Moon,
  ChevronDown,
  Undo2,
  Redo2,
  CheckCheck,
  Square,
} from 'lucide-react';
import '../styles/Toolbar.scss';

export default function Toolbar({
  selectedCount,
  totalPages = 0,
  blankCount,
  inkThreshold,
  onInkThresholdChange,
  onOpenFiles,
  onInsertFiles,
  onInsertImage,
  onRotateSelected,
  onToggleSelectAll,
  onDeleteSelected,
  onAutoDeleteBlank,
  onOpenFullPreview,
  onOpenEditor,
  onSplit,
  onCompress,
  onOpenPrint,
  onExport,
  canSaveInPlace = false,
  hasDirtyChanges = false,
  hasOverlayEdits = false,
  targetSavePath = null,
  isElectron = false,
  onSaveInPlace,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  busy,
  theme = 'light',
  onToggleTheme,
}) {
  const isDark = theme === 'dark';
  const [blankOpen, setBlankOpen] = useState(false);
  const blankWrapRef = useRef(null);

  useEffect(() => {
    if (!blankOpen) return undefined;

    const onDocClick = (e) => {
      if (blankWrapRef.current && !blankWrapRef.current.contains(e.target)) {
        setBlankOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setBlankOpen(false);
    };

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [blankOpen]);

  const saveTitle = !isElectron
    ? 'Chỉ khả dụng trên bản Electron'
    : !targetSavePath
      ? 'Không có đường dẫn file gốc (kiểm tra path trả về từ dialog)'
      : hasOverlayEdits
        ? `Lưu đè (kèm lớp chữ/ký) vào: ${targetSavePath} (Ctrl + S)`
        : hasDirtyChanges
          ? `Lưu đè thẳng vào: ${targetSavePath} (Ctrl + S)`
          : `Đã lưu đồng bộ: ${targetSavePath}`;

  return (
    <div className="pdf-toolbar">
      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--open"
          onClick={onOpenFiles}
          disabled={busy}
          title="Mở file PDF mới"
        >
          <FolderOpen size={15} /> Mở
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onInsertFiles}
          disabled={busy}
        >
          <FilePlus2 size={15} /> Chèn PDF
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onInsertImage}
          disabled={busy}
        >
          <ImagePlus size={15} /> Chèn ảnh
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onUndo}
          disabled={busy || !canUndo}
          title="Hoàn tác thao tác / kéo thả trang (Ctrl + Z)"
        >
          <Undo2 size={15} /> Undo
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onRedo}
          disabled={busy || !canRedo}
          title="Làm lại thao tác (Ctrl + Y / Ctrl + Shift + Z)"
        >
          <Redo2 size={15} /> Redo
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onToggleSelectAll}
          disabled={busy || totalPages === 0}
          title={
            selectedCount > 0 && selectedCount === totalPages
              ? 'Bỏ chọn tất cả trang (Ctrl + A)'
              : 'Chọn tất cả trang (Ctrl + A)'
          }
          aria-pressed={totalPages > 0 && selectedCount === totalPages}
        >
          {selectedCount > 0 && selectedCount === totalPages ? (
            <>
              <Square size={15} /> Bỏ chọn
            </>
          ) : (
            <>
              <CheckCheck size={15} /> Chọn hết
            </>
          )}
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onRotateSelected}
          disabled={busy || selectedCount === 0}
          title="Xoay các trang đang chọn"
        >
          <RotateCw size={15} /> Xoay{' '}
          <span className="pdf-toolbar__num">({selectedCount})</span>
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onOpenEditor}
          disabled={busy || selectedCount === 0}
          title="Chèn chữ / Watermark / Chữ ký"
        >
          <PenTool size={15} /> Sửa
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--danger"
          onClick={onDeleteSelected}
          disabled={busy || selectedCount === 0}
        >
          <Trash2 size={15} /> Xóa
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group blank-filter-wrap" ref={blankWrapRef}>
        <button
          type="button"
          className={`pdf-toolbar__btn pdf-toolbar__btn--ghost ${blankOpen ? 'is-open' : ''}`}
          onClick={() => setBlankOpen((prev) => !prev)}
          disabled={busy}
          aria-expanded={blankOpen}
          aria-haspopup="dialog"
          title="Điều chỉnh ngưỡng mực và xóa trang trắng"
        >
          <Sparkles size={15} />
          Trắng &lt;{' '}
          <span className="pdf-toolbar__num">
            {(inkThreshold * 100).toFixed(2)}%
          </span>
          {blankCount > 0 && (
            <span className="pdf-toolbar__count-badge">{blankCount}</span>
          )}
          <ChevronDown size={13} />
        </button>

        {blankOpen && (
          <div
            className="blank-popover"
            role="dialog"
            aria-label="Tùy chọn lọc và xóa trang trắng"
          >
            <div className="blank-popover__row">
              <span>Ngưỡng mực tối đa</span>
              <strong>&lt; {(inkThreshold * 100).toFixed(2)}%</strong>
            </div>
            <input
              type="range"
              min="0.0005"
              max="0.01"
              step="0.0005"
              value={inkThreshold}
              onChange={(e) => onInkThresholdChange(parseFloat(e.target.value))}
            />
            <div className="blank-popover__footer">
              <span className="blank-popover__hint">
                Nghi ngờ: {blankCount} trang
              </span>
              <button
                type="button"
                className="pdf-toolbar__btn pdf-toolbar__btn--warn"
                onClick={() => {
                  onAutoDeleteBlank?.();
                  setBlankOpen(false);
                }}
                disabled={busy || blankCount === 0}
              >
                <Sparkles size={14} /> Xóa trang trắng
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="pdf-toolbar__spacer" />

      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onOpenFullPreview}
          disabled={busy || totalPages === 0}
          title="Xem trước toàn bộ các trang (cuộn từ đầu đến cuối)"
        >
          <Eye size={15} /> Xem tất cả
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onSplit}
          disabled={busy || selectedCount === 0}
          title="Tách ngay các trang đang chọn thành 1 file PDF riêng"
        >
          <Scissors size={15} /> Tách{' '}
          <span className="pdf-toolbar__num">({selectedCount})</span>
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onCompress}
          disabled={busy}
        >
          <Minimize2 size={15} /> Nén
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--ghost"
          onClick={onOpenPrint}
          disabled={busy}
          title="Chọn máy in và in tài liệu (Ctrl + P)"
        >
          <Printer size={15} /> In
        </button>
        <button
          type="button"
          className={`pdf-toolbar__btn pdf-toolbar__btn--save ${hasDirtyChanges && canSaveInPlace ? 'is-dirty' : 'is-clean'
            }`}
          onClick={onSaveInPlace}
          disabled={busy || !canSaveInPlace}
          title={saveTitle}
        >
          <Save size={15} /> Lưu
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--success"
          onClick={onExport}
          disabled={busy}
        >
          <Download size={15} /> Xuất PDF
        </button>
        {onToggleTheme && (
          <button
            type="button"
            className="pdf-toolbar__btn pdf-toolbar__btn--theme"
            onClick={onToggleTheme}
            disabled={busy}
            title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            aria-pressed={isDark}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
            {isDark ? 'Sáng' : 'Tối'}
          </button>
        )}
      </div>
    </div>
  );
}
import React from 'react';
import {
  FilePlus2,
  Files,
  ImagePlus,
  RotateCw,
  Trash2,
  Sparkles,
  ArrowUpDown,
  PenTool,
  Scissors,
  Minimize2,
  Download,
  Sun,
  Moon,
} from 'lucide-react';
import '../styles/Toolbar.scss';

export default function Toolbar({
  selectedCount,
  blankCount,
  inkThreshold,
  onInkThresholdChange,
  onOpenFiles,
  onInsertFiles,
  onInsertImage,
  onRotateSelected,
  onDeleteSelected,
  onAutoDeleteBlank,
  onAutoSort,
  onOpenEditor,
  onSplit,
  onCompress,
  onExport,
  busy,
  theme = 'light',
  onToggleTheme,
}) {
  const isDark = theme === 'dark';

  return (
    <div className="pdf-toolbar">
      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--primary"
          onClick={onOpenFiles}
          disabled={busy}
        >
          <Files size={16} /> Mở / Gộp PDF
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn"
          onClick={onInsertFiles}
          disabled={busy}
        >
          <FilePlus2 size={16} /> Chèn PDF
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn"
          onClick={onInsertImage}
          disabled={busy}
        >
          <ImagePlus size={16} /> Chèn ảnh
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn"
          onClick={onRotateSelected}
          disabled={busy || selectedCount === 0}
          title="Xoay các trang đang chọn"
        >
          <RotateCw size={16} /> Xoay ({selectedCount})
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn"
          onClick={onOpenEditor}
          disabled={busy || selectedCount === 0}
          title="Chèn chữ / Watermark / Chữ ký"
        >
          <PenTool size={16} /> Chỉnh sửa
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--danger"
          onClick={onDeleteSelected}
          disabled={busy || selectedCount === 0}
        >
          <Trash2 size={16} /> Xóa chọn
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group">
        <label
          className="pdf-toolbar__slider"
          title="Ngưỡng nhận diện trang trắng (% mực)"
        >
          <span>Trắng &lt; {(inkThreshold * 100).toFixed(2)}%</span>
          <input
            type="range"
            min="0.0005"
            max="0.01"
            step="0.0005"
            value={inkThreshold}
            onChange={(e) => onInkThresholdChange(parseFloat(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--warn"
          onClick={onAutoDeleteBlank}
          disabled={busy || blankCount === 0}
        >
          <Sparkles size={16} /> Xóa trang trắng ({blankCount})
        </button>
      </div>

      <div className="pdf-toolbar__divider" />

      <div className="pdf-toolbar__group">
        <ArrowUpDown size={15} />
        <select
          className="pdf-toolbar__select"
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              onAutoSort(e.target.value);
              e.target.value = '';
            }
          }}
        >
          <option value="" disabled>
            Sắp xếp tự động...
          </option>
          <option value="name-asc">Tên file (A → Z tự nhiên)</option>
          <option value="name-desc">Tên file (Z → A)</option>
          <option value="portrait-first">Trang dọc lên đầu</option>
          <option value="landscape-first">Trang ngang lên đầu</option>
          <option value="size-desc">Kích thước lớn → nhỏ</option>
          <option value="ink-desc">Nhiều nội dung lên đầu</option>
          <option value="reverse">Đảo ngược thứ tự</option>
        </select>
      </div>

      <div className="pdf-toolbar__spacer" />

      <div className="pdf-toolbar__group">
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--split"
          onClick={onSplit}
          disabled={busy || selectedCount === 0}
          title="Tách ngay các trang đang chọn thành 1 file PDF riêng"
        >
          <Scissors size={16} /> Tách PDF ({selectedCount})
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--info"
          onClick={onCompress}
          disabled={busy}
        >
          <Minimize2 size={16} /> Nén PDF
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn pdf-toolbar__btn--success"
          onClick={onExport}
          disabled={busy}
        >
          <Download size={16} /> Xuất PDF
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
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
            {isDark ? 'Sáng' : 'Tối'}
          </button>
        )}
      </div>
    </div>
  );
}
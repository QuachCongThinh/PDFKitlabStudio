// import React, { useState, useRef, useEffect } from 'react';
// import {
//   FilePlus2,
//   Files,
//   ImagePlus,
//   RotateCw,
//   Trash2,
//   Sparkles,
//   ArrowUpDown,
//   PenTool,
//   Scissors,
//   Minimize2,
//   Download,
//   Sun,
//   Moon,
//   ChevronDown,
// } from 'lucide-react';
// import '../styles/Toolbar.scss';

// export default function Toolbar({
//   selectedCount,
//   blankCount,
//   inkThreshold,
//   onInkThresholdChange,
//   onOpenFiles,
//   onInsertFiles,
//   onInsertImage,
//   onRotateSelected,
//   onDeleteSelected,
//   onAutoDeleteBlank,
//   onAutoSort,
//   onOpenEditor,
//   onSplit,
//   onCompress,
//   onExport,
//   busy,
//   theme = 'light',
//   onToggleTheme,
// }) {
//   const isDark = theme === 'dark';
//   const [blankOpen, setBlankOpen] = useState(false);
//   const blankWrapRef = useRef(null);

//   useEffect(() => {
//     if (!blankOpen) return undefined;

//     const onDocClick = (e) => {
//       if (blankWrapRef.current && !blankWrapRef.current.contains(e.target)) {
//         setBlankOpen(false);
//       }
//     };
//     const onKeyDown = (e) => {
//       if (e.key === 'Escape') setBlankOpen(false);
//     };

//     document.addEventListener('mousedown', onDocClick);
//     document.addEventListener('keydown', onKeyDown);
//     return () => {
//       document.removeEventListener('mousedown', onDocClick);
//       document.removeEventListener('keydown', onKeyDown);
//     };
//   }, [blankOpen]);

//   return (
//     <div className="pdf-toolbar">
//       <div className="pdf-toolbar__group">
//         <button
//           type="button"
//           className="pdf-toolbar__btn pdf-toolbar__btn--primary"
//           onClick={onOpenFiles}
//           disabled={busy}
//         >
//           <Files size={16} /> Mở / Gộp PDF
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn"
//           onClick={onInsertFiles}
//           disabled={busy}
//         >
//           <FilePlus2 size={16} /> Chèn PDF
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn"
//           onClick={onInsertImage}
//           disabled={busy}
//         >
//           <ImagePlus size={16} /> Chèn ảnh
//         </button>
//       </div>

//       <div className="pdf-toolbar__divider" />

//       <div className="pdf-toolbar__group">
//         <button
//           type="button"
//           className="pdf-toolbar__btn"
//           onClick={onRotateSelected}
//           disabled={busy || selectedCount === 0}
//           title="Xoay các trang đang chọn"
//         >
//           <RotateCw size={16} /> Xoay ({selectedCount})
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn"
//           onClick={onOpenEditor}
//           disabled={busy || selectedCount === 0}
//           title="Chèn chữ / Watermark / Chữ ký"
//         >
//           <PenTool size={16} /> Chỉnh sửa
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn pdf-toolbar__btn--danger"
//           onClick={onDeleteSelected}
//           disabled={busy || selectedCount === 0}
//         >
//           <Trash2 size={16} /> Xóa chọn
//         </button>
//       </div>

//       <div className="pdf-toolbar__divider" />

//       <div className="pdf-toolbar__group blank-filter-wrap" ref={blankWrapRef}>
//         <button
//           type="button"
//           className={`pdf-toolbar__btn ${blankOpen ? 'is-open' : ''}`}
//           onClick={() => setBlankOpen((prev) => !prev)}
//           disabled={busy}
//           aria-expanded={blankOpen}
//           aria-haspopup="dialog"
//           title="Điều chỉnh ngưỡng mực và xóa trang trắng"
//         >
//           <Sparkles size={16} />
//           Lọc trắng &lt; {(inkThreshold * 100).toFixed(2)}%
//           {blankCount > 0 && (
//             <span className="pdf-toolbar__count-badge">{blankCount}</span>
//           )}
//           <ChevronDown size={14} />
//         </button>

//         {blankOpen && (
//           <div
//             className="blank-popover"
//             role="dialog"
//             aria-label="Tùy chọn lọc và xóa trang trắng"
//           >
//             <div className="blank-popover__row">
//               <span>Ngưỡng mực tối đa</span>
//               <strong>&lt; {(inkThreshold * 100).toFixed(2)}%</strong>
//             </div>
//             <input
//               type="range"
//               min="0.0005"
//               max="0.01"
//               step="0.0005"
//               value={inkThreshold}
//               onChange={(e) => onInkThresholdChange(parseFloat(e.target.value))}
//             />
//             <div className="blank-popover__footer">
//               <span className="blank-popover__hint">
//                 Nghi ngờ: {blankCount} trang
//               </span>
//               <button
//                 type="button"
//                 className="pdf-toolbar__btn pdf-toolbar__btn--warn"
//                 onClick={() => {
//                   onAutoDeleteBlank?.();
//                   setBlankOpen(false);
//                 }}
//                 disabled={busy || blankCount === 0}
//               >
//                 <Sparkles size={15} /> Xóa trang trắng
//               </button>
//             </div>
//           </div>
//         )}
//       </div>

//       <div className="pdf-toolbar__divider" />

//       <div className="pdf-toolbar__group">
//         <ArrowUpDown size={15} />
//         <select
//           className="pdf-toolbar__select"
//           defaultValue=""
//           onChange={(e) => {
//             if (e.target.value) {
//               onAutoSort(e.target.value);
//               e.target.value = '';
//             }
//           }}
//         >
//           <option value="" disabled>
//             Sắp xếp tự động...
//           </option>
//           <option value="name-asc">Tên file (A → Z tự nhiên)</option>
//           <option value="name-desc">Tên file (Z → A)</option>
//           <option value="portrait-first">Trang dọc lên đầu</option>
//           <option value="landscape-first">Trang ngang lên đầu</option>
//           <option value="size-desc">Kích thước lớn → nhỏ</option>
//           <option value="ink-desc">Nhiều nội dung lên đầu</option>
//           <option value="reverse">Đảo ngược thứ tự</option>
//         </select>
//       </div>

//       <div className="pdf-toolbar__spacer" />

//       <div className="pdf-toolbar__group">
//         <button
//           type="button"
//           className="pdf-toolbar__btn pdf-toolbar__btn--split"
//           onClick={onSplit}
//           disabled={busy || selectedCount === 0}
//           title="Tách ngay các trang đang chọn thành 1 file PDF riêng"
//         >
//           <Scissors size={16} /> Tách PDF ({selectedCount})
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn pdf-toolbar__btn--info"
//           onClick={onCompress}
//           disabled={busy}
//         >
//           <Minimize2 size={16} /> Nén PDF
//         </button>
//         <button
//           type="button"
//           className="pdf-toolbar__btn pdf-toolbar__btn--success"
//           onClick={onExport}
//           disabled={busy}
//         >
//           <Download size={16} /> Xuất PDF
//         </button>
//         {onToggleTheme && (
//           <button
//             type="button"
//             className="pdf-toolbar__btn pdf-toolbar__btn--theme"
//             onClick={onToggleTheme}
//             disabled={busy}
//             title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
//             aria-pressed={isDark}
//           >
//             {isDark ? <Sun size={16} /> : <Moon size={16} />}
//             {isDark ? 'Sáng' : 'Tối'}
//           </button>
//         )}
//       </div>
//     </div>
//   );
// }
import React, { useState, useRef, useEffect } from 'react';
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
  ChevronDown,
  Undo2,
  Redo2,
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
          onClick={onUndo}
          disabled={busy || !canUndo}
          title="Hoàn tác thao tác / kéo thả trang (Ctrl + Z)"
        >
          <Undo2 size={16} /> Undo
        </button>
        <button
          type="button"
          className="pdf-toolbar__btn"
          onClick={onRedo}
          disabled={busy || !canRedo}
          title="Làm lại thao tác (Ctrl + Y / Ctrl + Shift + Z)"
        >
          <Redo2 size={16} /> Redo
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

      <div className="pdf-toolbar__group blank-filter-wrap" ref={blankWrapRef}>
        <button
          type="button"
          className={`pdf-toolbar__btn ${blankOpen ? 'is-open' : ''}`}
          onClick={() => setBlankOpen((prev) => !prev)}
          disabled={busy}
          aria-expanded={blankOpen}
          aria-haspopup="dialog"
          title="Điều chỉnh ngưỡng mực và xóa trang trắng"
        >
          <Sparkles size={16} />
          Lọc trắng &lt; {(inkThreshold * 100).toFixed(2)}%
          {blankCount > 0 && (
            <span className="pdf-toolbar__count-badge">{blankCount}</span>
          )}
          <ChevronDown size={14} />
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
                <Sparkles size={15} /> Xóa trang trắng
              </button>
            </div>
          </div>
        )}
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
import React from 'react';
import { Type, Eraser, PenTool, Crop, Hand, Trash2 } from 'lucide-react';

export default function InlineEditorBar({
  toolMode,
  onChangeToolMode,
  textStyle,
  onChangeTextStyle,
  selectedLayer,
  onPickSignature,
  onDeleteSelectedLayer,
}) {
  const activeStyle =
    selectedLayer && selectedLayer.type === 'text'
      ? {
        fontFamily: selectedLayer.fontFamily || textStyle.fontFamily,
        fontSize: selectedLayer.fontSize ?? textStyle.fontSize,
        colorHex: selectedLayer.colorHex || textStyle.colorHex,
        bold: Boolean(selectedLayer.bold),
        watermark: Boolean(selectedLayer.watermark),
      }
      : textStyle;

  return (
    <div className="inline-editor-bar">
      <button
        type="button"
        className={`inline-editor-bar__btn ${toolMode === 'text' ? 'is-active' : ''}`}
        onClick={() => onChangeToolMode('text')}
        title="Click trực tiếp vào trang để mở con trỏ nhập chữ"
      >
        <Type size={15} /> Thêm chữ
      </button>

      <button
        type="button"
        className={`inline-editor-bar__btn ${toolMode === 'redact' ? 'is-active' : ''}`}
        onClick={() => onChangeToolMode('redact')}
      >
        <Eraser size={15} /> Xóa chữ (vùng tẩy)
      </button>

      <button
        type="button"
        className={`inline-editor-bar__btn ${toolMode === 'signature' ? 'is-active' : ''}`}
        onClick={() => {
          onChangeToolMode('signature');
          onPickSignature?.();
        }}
      >
        <PenTool size={15} /> Chèn chữ ký
      </button>

      <button
        type="button"
        className={`inline-editor-bar__btn ${toolMode === 'crop' ? 'is-active' : ''}`}
        onClick={() => onChangeToolMode('crop')}
        title="Kéo chuột để khoanh vùng và cắt ảnh trên trang"
      >
        <Crop size={15} /> Crop ảnh
      </button>

      <button
        type="button"
        className={`inline-editor-bar__btn ${toolMode === 'pan' ? 'is-active' : ''}`}
        onClick={() => onChangeToolMode('pan')}
      >
        <Hand size={15} /> Kéo trang
      </button>

      <span className="inline-editor-bar__divider" />

      <select
        className="inline-editor-bar__select"
        value={activeStyle.fontFamily}
        onChange={(e) => onChangeTextStyle({ fontFamily: e.target.value })}
        title="Font chữ"
      >
        <option value="times">Times New Roman</option>
        <option value="calibri">Calibri</option>
        <option value="arial">Arial</option>
      </select>

      <input
        type="color"
        className="inline-editor-bar__color"
        value={activeStyle.colorHex}
        onChange={(e) => onChangeTextStyle({ colorHex: e.target.value })}
        title="Màu chữ"
      />

      <input
        type="number"
        min="8"
        max="96"
        className="inline-editor-bar__size"
        value={activeStyle.fontSize}
        onChange={(e) =>
          onChangeTextStyle({ fontSize: Math.max(8, Number(e.target.value) || 14) })
        }
        title="Cỡ chữ"
      />

      <label className="inline-editor-bar__check">
        <input
          type="checkbox"
          checked={activeStyle.bold}
          onChange={(e) => onChangeTextStyle({ bold: e.target.checked })}
        />
        Đậm
      </label>

      <label className="inline-editor-bar__check">
        <input
          type="checkbox"
          checked={activeStyle.watermark}
          onChange={(e) => onChangeTextStyle({ watermark: e.target.checked })}
        />
        Watermark
      </label>

      {selectedLayer && (
        <button
          type="button"
          className="inline-editor-bar__btn inline-editor-bar__btn--danger"
          onClick={() => onDeleteSelectedLayer?.(selectedLayer.id)}
          title="Xóa lớp đang chọn"
        >
          <Trash2 size={14} /> Xóa lớp
        </button>
      )}
    </div>
  );
}
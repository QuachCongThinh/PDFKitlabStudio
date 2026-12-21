import React, { useState } from 'react';
import '../styles/EditorModal.scss';

const AUTHOR_STAMP = {
  author: 'Quách Công Thịnh',
  code: 'QCT-PDF-LOCAL-V1',
  label: 'Built by Quách Công Thịnh · QCT-PDF-LOCAL-V1',
};

export default function EditorModal({
  count,
  onClose,
  onApply,
  onPickSignature,
  theme = 'light',
  theme = { theme }
}) {
  const [text, setText] = useState('');
  const [watermark, setWatermark] = useState(false);
  const [colorHex, setColorHex] = useState('#d32f2f');
  const [fontSize, setFontSize] = useState(18);
  const [xPercent, setXPercent] = useState(0.1);
  const [yPercent, setYPercent] = useState(0.1);
  const [signature, setSignature] = useState(null);
  const [showStampInfo, setShowStampInfo] = useState(false);

  const handlePickSig = async () => {
    const img = await onPickSignature();
    if (img) setSignature(img);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onApply({
      text: text.trim() || undefined,
      watermark,
      colorHex,
      fontSize: Number(fontSize),
      xPercent: Number(xPercent),
      yPercent: Number(yPercent),
      signatureBase64: signature?.base64,
      signatureMime: signature?.mime,
    });
  };

  return (
    <div
      className="editor-modal-backdrop"
      data-theme={theme}
      onClick={onClose}
    >
      <form
        className="editor-modal"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="editor-modal__header">
          <h3 className="editor-modal__title">Chỉnh sửa {count} trang đang chọn</h3>
          <button
            type="button"
            className="editor-modal__stamp"
            onClick={() => setShowStampInfo((v) => !v)}
            title="Xem dấu nhận diện tác giả"
          >
            {AUTHOR_STAMP.code}
          </button>
        </div>

        {showStampInfo && (
          <div className="editor-modal__stamp-box">
            <span>{AUTHOR_STAMP.label}</span>
            <span>Tác giả: {AUTHOR_STAMP.author}</span>
          </div>
        )}

        <label className="editor-modal__label">
          Nội dung chữ / Watermark (không dấu với font mặc định)
          <input
            className="editor-modal__input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="VD: BAN SAO / CONFIDENTIAL"
          />
        </label>

        <div className="editor-modal__row">
          <label className="editor-modal__label">
            Màu chữ
            <input
              type="color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
            />
          </label>
          <label className="editor-modal__label">
            Cỡ chữ
            <input
              type="number"
              min="8"
              max="96"
              className="editor-modal__input editor-modal__input--small"
              value={fontSize}
              onChange={(e) => setFontSize(e.target.value)}
            />
          </label>
          <label className="editor-modal__label editor-modal__label--inline">
            <input
              type="checkbox"
              checked={watermark}
              onChange={(e) => setWatermark(e.target.checked)}
            />
            Chế độ Watermark chéo
          </label>
        </div>

        <div className="editor-modal__row">
          <label className="editor-modal__label">
            Vị trí ngang X (0 - 1)
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="editor-modal__input editor-modal__input--small"
              value={xPercent}
              onChange={(e) => setXPercent(e.target.value)}
            />
          </label>
          <label className="editor-modal__label">
            Vị trí dọc Y (0 - 1)
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="editor-modal__input editor-modal__input--small"
              value={yPercent}
              onChange={(e) => setYPercent(e.target.value)}
            />
          </label>
        </div>

        <div className="editor-modal__sig-wrap">
          <button
            type="button"
            className="editor-modal__btn editor-modal__btn--secondary"
            onClick={handlePickSig}
          >
            {signature
              ? `Đã chọn: ${signature.name}`
              : 'Chọn ảnh chữ ký / con dấu (PNG/JPG)'}
          </button>
        </div>

        <div className="editor-modal__footer">
          <span className="editor-modal__credit">{AUTHOR_STAMP.label}</span>

          <div className="editor-modal__actions">
            <button
              type="button"
              className="editor-modal__btn editor-modal__btn--secondary"
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="editor-modal__btn editor-modal__btn--primary"
            >
              Áp dụng
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
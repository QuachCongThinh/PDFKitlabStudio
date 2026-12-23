import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
    X,
    ZoomIn,
    ZoomOut,
    RotateCw,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import { renderHighResPage } from '../services/blankDetector';
import { uint8ArrayToBase64 } from '../services/pdfEngine';
import '../styles/FullPreviewModal.scss';

function FullPreviewPageItem({
    page,
    index,
    sourceBuffers,
    scale,
    onVisible,
    onRotatePage,
    registerRef,
}) {
    const containerRef = useRef(null);
    const [src, setSrc] = useState(page.thumbnail);
    const [shouldRenderHiRes, setShouldRenderHiRes] = useState(false);

    useEffect(() => {
        registerRef?.(index, containerRef.current);
        return () => registerRef?.(index, null);
    }, [index, registerRef]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return undefined;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        onVisible?.(index);
                        setShouldRenderHiRes(true);
                    }
                });
            },
            {
                rootMargin: '500px 0px 500px 0px',
                threshold: 0.25,
            }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [index, onVisible]);

    useEffect(() => {
        if (!shouldRenderHiRes) return undefined;
        let cancelled = false;

        const bytes = sourceBuffers.get(page.sourceKey);
        if (!bytes) return undefined;

        if (page.sourceType === 'image') {
            setSrc(`data:${page.mime};base64,${uint8ArrayToBase64(bytes)}`);
            return undefined;
        }

        renderHighResPage(bytes, page.pageIndex, 1.8)
            .then((dataUrl) => {
                if (!cancelled && dataUrl) setSrc(dataUrl);
            })
            .catch(() => {
                // Giữ thumbnail nếu render lỗi
            });

        return () => {
            cancelled = true;
        };
    }, [shouldRenderHiRes, page, sourceBuffers]);

    const rotation = page.rotation || 0;
    const baseWidth = 760;
    const displayWidth = Math.round(baseWidth * scale);

    return (
        <div
            ref={containerRef}
            className="full-preview__page-card"
            style={{ width: `${displayWidth}px` }}
        >
            <div className="full-preview__page-label">
                <span>
                    Trang #{index + 1} · {page.fileName} (gốc p.{(page.pageIndex || 0) + 1})
                </span>
                <button
                    type="button"
                    className="full-preview__page-rotate"
                    onClick={() => onRotatePage?.(page.id)}
                    title="Xoay trang này 90°"
                >
                    <RotateCw size={12} /> Xoay
                </button>
            </div>

            <div className="full-preview__canvas-wrap">
                <img
                    src={src}
                    alt={`Trang ${index + 1}`}
                    className="full-preview__img"
                    style={{
                        transform: `rotate(${rotation}deg)`,
                    }}
                    draggable={false}
                />
            </div>
        </div>
    );
}

export default function FullPreviewModal({
    open,
    pages,
    sourceBuffers,
    onClose,
    onRotatePage,
    theme = 'light',
}) {
    const [scale, setScale] = useState(1);
    const [currentIndex, setCurrentIndex] = useState(0);
    const itemRefs = useRef([]);

    const registerRef = useCallback((idx, el) => {
        itemRefs.current[idx] = el;
    }, []);

    const handleVisible = useCallback((idx) => {
        setCurrentIndex(idx);
    }, []);

    const scrollToPage = useCallback(
        (targetIdx) => {
            const clamped = Math.max(0, Math.min(targetIdx, pages.length - 1));
            const el = itemRefs.current[clamped];
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                setCurrentIndex(clamped);
            }
        },
        [pages.length]
    );

    useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
            if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
                e.preventDefault();
                setScale((s) => Math.min(2, +(s + 0.15).toFixed(2)));
            }
            if ((e.ctrlKey || e.metaKey) && e.key === '-') {
                e.preventDefault();
                setScale((s) => Math.max(0.5, +(s - 0.15).toFixed(2)));
            }
            if ((e.ctrlKey || e.metaKey) && e.key === '0') {
                e.preventDefault();
                setScale(1);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onClose]);

    if (!open || !pages.length) return null;

    const activePage = pages[currentIndex] || pages[0];

    return (
        <div
            className={`full-preview-backdrop ${theme === 'dark' ? 'is-dark' : ''}`}
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="Xem trước toàn bộ tài liệu PDF"
        >
            <div
                className="full-preview-modal"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header sáng giống hệt modal preview đơn */}
                <div className="full-preview__header">
                    <div className="full-preview__title">
                        <strong>
                            Xem trước Trang #{currentIndex + 1} / {pages.length}
                        </strong>
                        <span className="full-preview__sep">—</span>
                        <span className="full-preview__filename">
                            {activePage.fileName} (gốc p.{(activePage.pageIndex || 0) + 1})
                        </span>
                    </div>

                    <div className="full-preview__controls">
                        <button
                            type="button"
                            className="full-preview__btn"
                            onClick={() => scrollToPage(currentIndex - 1)}
                            disabled={currentIndex <= 0}
                            title="Trang trước"
                        >
                            <ChevronLeft size={15} />
                        </button>
                        <button
                            type="button"
                            className="full-preview__btn"
                            onClick={() => scrollToPage(currentIndex + 1)}
                            disabled={currentIndex >= pages.length - 1}
                            title="Trang sau"
                        >
                            <ChevronRight size={15} />
                        </button>

                        <button
                            type="button"
                            className="full-preview__btn"
                            onClick={() => setScale((s) => Math.max(0.5, +(s - 0.15).toFixed(2)))}
                            title="Thu nhỏ"
                        >
                            <ZoomOut size={14} />
                        </button>
                        <button
                            type="button"
                            className="full-preview__zoom-label"
                            onClick={() => setScale(1)}
                            title="Đặt lại 100%"
                        >
                            {Math.round(scale * 100)}%
                        </button>
                        <button
                            type="button"
                            className="full-preview__btn"
                            onClick={() => setScale((s) => Math.min(2, +(s + 0.15).toFixed(2)))}
                            title="Phóng to"
                        >
                            <ZoomIn size={14} />
                        </button>

                        <button
                            type="button"
                            className="full-preview__btn"
                            onClick={() => onRotatePage?.(activePage.id)}
                            title="Xoay trang đang xem 90°"
                        >
                            <RotateCw size={14} /> Xoay 90°
                        </button>

                        <button
                            type="button"
                            className="full-preview__close-btn"
                            onClick={onClose}
                            title="Đóng (Esc)"
                        >
                            <X size={15} /> Đóng
                        </button>
                    </div>
                </div>

                {/* Vùng cuộn dọc hiển thị đầy đủ các trang */}
                <div className="full-preview__scroll-area">
                    {pages.map((page, idx) => (
                        <FullPreviewPageItem
                            key={page.id}
                            page={page}
                            index={idx}
                            sourceBuffers={sourceBuffers}
                            scale={scale}
                            onVisible={handleVisible}
                            onRotatePage={onRotatePage}
                            registerRef={registerRef}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}
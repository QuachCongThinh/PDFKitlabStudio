import React, { useEffect, useState } from 'react';
import { Printer, RefreshCw, X } from 'lucide-react';
import { listSystemPrinters } from '../services/platform';

export default function PrintModal({
    open,
    isElectron,
    totalPages,
    selectedCount,
    defaultLandscape = false,
    busy,
    onClose,
    onConfirmPrint,
}) {
    const [printers, setPrinters] = useState([]);
    const [loadingPrinters, setLoadingPrinters] = useState(false);
    const [deviceName, setDeviceName] = useState('');
    const [scope, setScope] = useState(selectedCount > 0 ? 'selected' : 'all');
    const [copies, setCopies] = useState(1);
    const [landscape, setLandscape] = useState(defaultLandscape);
    const [silent, setSilent] = useState(false);

    const loadPrinters = async () => {
        if (!isElectron) return;
        setLoadingPrinters(true);
        try {
            const list = await listSystemPrinters();
            setPrinters(Array.isArray(list) ? list : []);
            const def = list?.find((p) => p.isDefault);
            setDeviceName((prev) => prev || def?.name || list?.[0]?.name || '');
        } finally {
            setLoadingPrinters(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setScope(selectedCount > 0 ? 'selected' : 'all');
        setLandscape(defaultLandscape);
        loadPrinters();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    if (!open) return null;

    return (
        <div
            className="qct-about-backdrop"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
        >
            <div className="qct-about-popup" onClick={(e) => e.stopPropagation()}>
                <div className="qct-about-popup__header">
                    <h3 className="qct-about-popup__title">In tài liệu PDF</h3>
                    <button
                        type="button"
                        className="qct-about-popup__copy"
                        onClick={loadPrinters}
                        disabled={!isElectron || loadingPrinters || busy}
                        title="Làm mới danh sách máy in"
                    >
                        <RefreshCw size={13} />
                    </button>
                </div>

                <div className="qct-about-popup__body">
                    {isElectron ? (
                        <label className="qct-about-popup__row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                            <strong>Máy in hệ thống</strong>
                            <select
                                className="pdf-toolbar__select"
                                style={{ maxWidth: '100%' }}
                                value={deviceName}
                                onChange={(e) => setDeviceName(e.target.value)}
                                disabled={loadingPrinters || busy}
                            >
                                <option value="">Hộp thoại mặc định của hệ thống</option>
                                {printers.map((p) => (
                                    <option key={p.name} value={p.name}>
                                        {p.displayName} {p.isDefault ? '(Mặc định)' : ''}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ) : (
                        <div className="qct-about-popup__row">
                            <strong>Chế độ</strong>
                            <span>In qua hộp thoại trình duyệt (Web)</span>
                        </div>
                    )}

                    <label className="qct-about-popup__row">
                        <strong>Phạm vi in</strong>
                        <select
                            className="pdf-toolbar__select"
                            value={scope}
                            onChange={(e) => setScope(e.target.value)}
                            disabled={busy}
                        >
                            <option value="all">Tất cả ({totalPages} trang)</option>
                            <option value="selected" disabled={selectedCount === 0}>
                                Trang đang chọn ({selectedCount} trang)
                            </option>
                        </select>
                    </label>

                    <label className="qct-about-popup__row">
                        <strong>Số bản</strong>
                        <input
                            type="number"
                            min={1}
                            max={99}
                            className="inline-editor__num"
                            value={copies}
                            onChange={(e) => setCopies(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                            disabled={busy}
                        />
                    </label>

                    <label className="qct-about-popup__row">
                        <strong>Hướng giấy</strong>
                        <select
                            className="pdf-toolbar__select"
                            value={landscape ? 'landscape' : 'portrait'}
                            onChange={(e) => setLandscape(e.target.value === 'landscape')}
                            disabled={busy}
                        >
                            <option value="portrait">Dọc (Portrait)</option>
                            <option value="landscape">Ngang (Landscape)</option>
                        </select>
                    </label>

                    {isElectron && (
                        <label className="qct-about-popup__row">
                            <strong>In không hiện hộp thoại</strong>
                            <input
                                type="checkbox"
                                checked={silent}
                                onChange={(e) => setSilent(e.target.checked)}
                                disabled={busy}
                            />
                        </label>
                    )}
                </div>

                <div className="qct-about-popup__footer">
                    <button
                        type="button"
                        className="qct-about-popup__copy"
                        onClick={onClose}
                        disabled={busy}
                    >
                        <X size={13} style={{ verticalAlign: 'middle' }} /> Hủy
                    </button>
                    <button
                        type="button"
                        className="qct-about-popup__close"
                        disabled={busy || totalPages === 0 || (scope === 'selected' && selectedCount === 0)}
                        onClick={() =>
                            onConfirmPrint({
                                deviceName,
                                onlySelected: scope === 'selected',
                                copies,
                                landscape,
                                silent,
                            })
                        }
                    >
                        <Printer size={13} style={{ verticalAlign: 'middle' }} /> In ngay
                    </button>
                </div>
            </div>
        </div>
    );
}
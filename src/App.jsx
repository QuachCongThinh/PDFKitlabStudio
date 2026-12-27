import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { Globe, Monitor, CheckSquare } from 'lucide-react';
import Toolbar from './components/Toolbar';
import PageGrid from './components/PageGrid';
import InlinePageEditor from './components/InlinePageEditor';
import PagePreviewModal from './components/PagePreviewModal';
import FullPreviewModal from './components/FullPreviewModal';
import PrintModal from './components/PrintModal';
import './styles/_theme.scss';
import './styles/App.scss';
import { useTheme } from './hooks/useTheme';

import {
  base64ToUint8Array,
  uint8ArrayToBase64,
  buildPdfFromPages,
  compressPdfWithFallback,
  splitPdfPages,
} from './services/pdfEngine';
import {
  loadPdfDocument,
  analyzePdfPage,
  renderHighResPage,
  isBlankPage,
} from './services/blankDetector';
import {
  isElectronApp,
  openPdfSources,
  openImageSource,
  savePdfBytes,
  printPdfBytes,
  compressExternalWithGhostscript,
  readElectronFont,
} from './services/platform';

const HISTORY_LIMIT = 30;
const AUTHOR_CREDIT = {
  author: 'Quách Công Thịnh',
  code: 'PDF-LOCAL-V1',
};

export default function App() {
  const [pages, setPages] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState(null);
  const [editingPageId, setEditingPageId] = useState(null);
  const [inkThreshold, setInkThreshold] = useState(0.0015);
  const [status, setStatus] = useState('Sẵn sàng');
  const [busy, setBusy] = useState(false);
  const [hiResSrc, setHiResSrc] = useState(null);
  const [previewPageId, setPreviewPageId] = useState(null);
  const [fullPreviewOpen, setFullPreviewOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [savingAndExiting, setSavingAndExiting] = useState(false);
  const [hasDirtyChanges, setHasDirtyChanges] = useState(false);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [updateStatus, setUpdateStatus] = useState(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const isElectron = isElectronApp();

  const [history, setHistory] = useState({ past: [], future: [] });
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const historyRef = useRef(history);
  historyRef.current = history;
  const minHistoryPastRef = useRef(0);
  const hasDirtyRef = useRef(hasDirtyChanges);
  hasDirtyRef.current = hasDirtyChanges;

  const hiResCacheRef = useRef(new Map());
  const sourceBuffersRef = useRef(new Map());
  const sourcePathsRef = useRef(new Map());
  const primarySourceKeyRef = useRef(null);
  const fontBuffersRef = useRef(new Map());
  const externalKeysRef = useRef(new Set());

  const handleToggleSelectAll = useCallback(() => {
    const allPages = pagesRef.current;
    if (!allPages.length) return;

    const allSelected =
      selectedIds.size === allPages.length &&
      allPages.every((p) => selectedIds.has(p.id));

    if (allSelected) {
      setSelectedIds(new Set());
      setLastSelectedIndex(null);
      setStatus('Đã bỏ chọn tất cả trang.');
    } else {
      setSelectedIds(new Set(allPages.map((p) => p.id)));
      setLastSelectedIndex(allPages.length - 1);
      setStatus(`Đã chọn tất cả ${allPages.length} trang.`);
    }
  }, [selectedIds]);

  const blankIdSet = useMemo(() => {
    const s = new Set();
    pages.forEach((p) => {
      if (isBlankPage(p, inkThreshold)) s.add(p.id);
    });
    return s;
  }, [pages, inkThreshold]);

  const activeSourceKeys = useMemo(
    () => new Set(pages.map((p) => p.sourceKey).filter(Boolean)),
    [pages]
  );

  useEffect(() => {
    let active = true;
    window.electronAPI?.getAppInfo?.()
      .then((info) => {
        if (active && info?.version) setAppVersion(info.version);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onUpdateStatus) return undefined;

    const unsubscribe = api.onUpdateStatus((payload) => {
      if (!payload) return;
      setUpdateStatus(payload);
      if (payload.state === 'error') {
        setInstallingUpdate(false);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  const handleInstallUpdateNow = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.installUpdateNow) return;
    setInstallingUpdate(true);
    try {
      const res = await api.installUpdateNow();
      if (!res?.ok) {
        setInstallingUpdate(false);
        alert(res?.error || 'Không thể khởi động lại để cập nhật.');
      }
    } catch (err) {
      setInstallingUpdate(false);
      alert(`Lỗi cập nhật: ${err.message}`);
    }
  }, []);

  useEffect(() => {
    if (!pages.length) {
      primarySourceKeyRef.current = null;
      return;
    }
    const currentKeys = new Set(pages.map((p) => p.sourceKey).filter(Boolean));
    if (
      primarySourceKeyRef.current &&
      currentKeys.has(primarySourceKeyRef.current) &&
      sourcePathsRef.current.get(primarySourceKeyRef.current)
    ) {
      return;
    }
    const fallbackKey = Array.from(currentKeys).find((k) =>
      sourcePathsRef.current.get(k)
    );
    primarySourceKeyRef.current = fallbackKey || null;
  }, [pages]);

  const targetSavePath = useMemo(() => {
    if (!isElectron || pages.length === 0) return null;

    if (activeSourceKeys.size === 1) {
      const onlyKey = activeSourceKeys.values().next().value;
      return sourcePathsRef.current.get(onlyKey) || null;
    }

    const primaryKey = primarySourceKeyRef.current;
    if (primaryKey && sourcePathsRef.current.get(primaryKey)) {
      return sourcePathsRef.current.get(primaryKey);
    }

    for (const key of activeSourceKeys) {
      const p = sourcePathsRef.current.get(key);
      if (p) return p;
    }
    return null;
  }, [isElectron, pages.length, activeSourceKeys]);

  const hasOverlayEdits = useMemo(
    () => pages.some((p) => (p.overlays?.length || 0) > 0),
    [pages]
  );

  const canSaveInPlace = Boolean(isElectron && pages.length > 0 && targetSavePath);
  const canSaveInPlaceRef = useRef(canSaveInPlace);
  canSaveInPlaceRef.current = canSaveInPlace;

  const defaultLandscape = useMemo(() => {
    if (!pages.length) return false;
    const landscapeCount = pages.filter((p) => {
      const rot = (p.rotation || 0) % 180;
      const isLand =
        p.orientation === 'landscape' ||
        (p.width && p.height && p.width > p.height);
      return rot === 90 ? !isLand : isLand;
    }).length;
    return landscapeCount > pages.length / 2;
  }, [pages]);

  const editingIndex = useMemo(
    () => pages.findIndex((p) => p.id === editingPageId),
    [pages, editingPageId]
  );
  const editingPage = editingIndex >= 0 ? pages[editingIndex] : null;

  const commitPages = useCallback((updater, options = {}) => {
    const { recordHistory = true, statusText, markDirty = true } = options;
    const prev = pagesRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (next === prev) return;

    if (recordHistory) {
      setHistory((h) => ({
        past: [...h.past.slice(-(HISTORY_LIMIT - 1)), prev],
        future: [],
      }));
    }

    if (markDirty) setHasDirtyChanges(true);
    pagesRef.current = next;
    setPages(next);
    if (statusText) setStatus(statusText);
  }, []);

  const canUndo = history.past.length > minHistoryPastRef.current;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (past.length <= minHistoryPastRef.current) return;

    try {
      const previous = past[past.length - 1];
      const current = pagesRef.current;

      const nextHistory = {
        past: past.slice(0, -1),
        future: [current, ...future.slice(0, HISTORY_LIMIT - 1)],
      };

      historyRef.current = nextHistory;
      setHistory(nextHistory);

      pagesRef.current = previous;
      setPages(previous);
      setHasDirtyChanges(nextHistory.past.length > minHistoryPastRef.current);

      setEditingPageId((currId) => {
        if (!currId) return null;
        const stillExists = previous.some((p) => p.id === currId);
        return stillExists ? currId : null;
      });

      previous.forEach((prevPage, idx) => {
        const curPage = current[idx];
        if (
          !curPage ||
          curPage.id !== prevPage.id ||
          curPage.sourceKey !== prevPage.sourceKey ||
          curPage.thumbnail !== prevPage.thumbnail ||
          curPage.rotation !== prevPage.rotation
        ) {
          hiResCacheRef.current.delete(prevPage.id);
        }
      });

      setStatus('Đã hoàn tác (Undo).');
    } catch (err) {
      console.error('Undo error:', err);
      setStatus(`Lỗi Undo: ${err.message}`);
    }
  }, []);

  const handleRedo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (!future.length) return;

    try {
      const nextPages = future[0];
      const current = pagesRef.current;

      const nextHistory = {
        past: [...past.slice(-(HISTORY_LIMIT - 1)), current],
        future: future.slice(1),
      };

      historyRef.current = nextHistory;
      setHistory(nextHistory);

      pagesRef.current = nextPages;
      setPages(nextPages);
      setHasDirtyChanges(true);

      setEditingPageId((currId) => {
        if (!currId) return null;
        const stillExists = nextPages.some((p) => p.id === currId);
        return stillExists ? currId : null;
      });

      nextPages.forEach((nextPage, idx) => {
        const curPage = current[idx];
        if (
          !curPage ||
          curPage.id !== nextPage.id ||
          curPage.sourceKey !== nextPage.sourceKey ||
          curPage.thumbnail !== nextPage.thumbnail ||
          curPage.rotation !== nextPage.rotation
        ) {
          hiResCacheRef.current.delete(nextPage.id);
        }
      });

      setStatus('Đã làm lại (Redo).');
    } catch (err) {
      console.error('Redo error:', err);
      setStatus(`Lỗi Redo: ${err.message}`);
    }
  }, []);

  const ensureSystemFonts = async () => {
    if (!isElectronApp()) return fontBuffersRef.current;
    const keys = ['times', 'timesBold', 'arial', 'calibri'];
    for (const key of keys) {
      if (fontBuffersRef.current.has(key)) continue;
      const res = await readElectronFont(key);
      if (res?.ok && res.base64) {
        fontBuffersRef.current.set(key, base64ToUint8Array(res.base64));
      }
    }
    return fontBuffersRef.current;
  };

  const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  const handleSaveInPlace = useCallback(async () => {
    if (!canSaveInPlace || !targetSavePath) return false;

    setBusy(true);
    try {
      setStatus('Đang lưu đè trực tiếp vào file PDF đang mở...');
      const currentPages = pagesRef.current;
      const fontBuffers = await ensureSystemFonts();
      const builtBytes = await buildPdfFromPages(
        currentPages,
        sourceBuffersRef.current,
        {
          optimize: true,
          fontBuffers,
        }
      );
      const finalBytes = new Uint8Array(builtBytes);

      const api = window.electronAPI;
      if (!api?.overwritePdfFile) {
        throw new Error('Chưa cấu hình IPC overwritePdfFile trong Electron.');
      }

      const res = await api.overwritePdfFile({
        filePath: targetSavePath,
        base64: uint8ArrayToBase64(finalBytes),
      });

      if (!res?.ok) {
        throw new Error(res?.error || 'Không thể ghi đè file PDF.');
      }

      const resolvedPath = res.filePath || targetSavePath;
      const targetKey =
        activeSourceKeys.size === 1
          ? activeSourceKeys.values().next().value
          : primarySourceKeyRef.current;

      const nextSourceKey = `${targetKey || 'saved'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sourceBuffersRef.current.clear();
      sourcePathsRef.current.clear();
      hiResCacheRef.current.clear();

      const freshBytes = new Uint8Array(finalBytes);
      sourceBuffersRef.current.set(nextSourceKey, freshBytes);
      sourcePathsRef.current.set(nextSourceKey, resolvedPath);
      primarySourceKeyRef.current = nextSourceKey;

      const fileName =
        resolvedPath.split(/[/\\]/).pop() ||
        currentPages[0]?.fileName ||
        'document.pdf';

      const savedPdfDoc = await loadPdfDocument(freshBytes);
      let updatedPages = [];
      try {
        for (let i = 0; i < savedPdfDoc.numPages; i++) {
          const info = await analyzePdfPage(savedPdfDoc, i, 0.35);
          updatedPages.push({
            id: `${nextSourceKey}_p${i}`,
            sourceKey: nextSourceKey,
            sourceType: 'pdf',
            fileName,
            pageIndex: i,
            rotation: 0,
            overlays: [],
            ...info,
          });
        }
      } finally {
        savedPdfDoc.destroy?.();
      }

      pagesRef.current = updatedPages;
      setPages(updatedPages);
      setSelectedIds(new Set());
      setLastSelectedIndex(null);
      setEditingPageId(null);
      setPreviewPageId(null);

      minHistoryPastRef.current = 0;
      const cleanHistory = { past: [], future: [] };
      historyRef.current = cleanHistory;
      setHistory(cleanHistory);

      setHasDirtyChanges(false);
      setStatus(
        `Đã lưu đè: ${resolvedPath} (${formatMb(freshBytes.byteLength)})`
      );
      return true;
    } catch (err) {
      alert(`Lỗi khi lưu đè PDF: ${err.message}`);
      setStatus('Có lỗi khi lưu đè file.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [canSaveInPlace, targetSavePath, activeSourceKeys]);

  const handleConfirmPrint = useCallback(
    async ({ deviceName, onlySelected, copies, landscape, silent }) => {
      const allPages = pagesRef.current;
      if (!allPages.length) return;

      const indices = onlySelected
        ? allPages
          .map((p, idx) => (selectedIds.has(p.id) ? idx : -1))
          .filter((idx) => idx >= 0)
        : allPages.map((_, idx) => idx);

      if (!indices.length) {
        alert('Hãy chọn ít nhất 1 trang để in.');
        return;
      }

      setPrintOpen(false);
      setBusy(true);
      try {
        setStatus(`Đang dựng ${indices.length} trang để gửi tới máy in...`);
        const fontBuffers = await ensureSystemFonts();

        let pdfBytes;
        if (indices.length === allPages.length) {
          pdfBytes = await buildPdfFromPages(allPages, sourceBuffersRef.current, {
            optimize: true,
            fontBuffers,
          });
        } else {
          const [part] = await splitPdfPages(
            allPages,
            sourceBuffersRef.current,
            [{ label: 'print-selection', indices }],
            {
              optimize: true,
              fontBuffers,
              compress: false,
              preserveOriginalWhenClean: true,
            }
          );
          pdfBytes = part?.bytes;
        }

        if (!pdfBytes) throw new Error('Không tạo được dữ liệu PDF để in.');

        const res = await printPdfBytes(pdfBytes, {
          deviceName,
          copies,
          landscape,
          silent,
        });

        if (res?.ok) {
          setStatus(
            deviceName
              ? `Đã gửi ${indices.length} trang tới máy in: ${deviceName}`
              : `Đã gửi ${indices.length} trang tới hộp thoại in.`
          );
        } else {
          throw new Error(res?.error || 'Không thể in tài liệu.');
        }
      } catch (err) {
        alert(`Lỗi khi in PDF: ${err.message}`);
        setStatus('Có lỗi khi in tài liệu.');
      } finally {
        setBusy(false);
      }
    },
    [selectedIds]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if (
        editingPage ||
        previewPageId ||
        fullPreviewOpen ||
        aboutOpen ||
        exitDialogOpen ||
        printOpen ||
        busy
      ) {
        return;
      }
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        if (pagesRef.current.length > 0) {
          e.preventDefault();
          handleToggleSelectAll();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        if (pagesRef.current.length > 0) {
          e.preventDefault();
          setPrintOpen(true);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (canSaveInPlace) {
          e.preventDefault();
          handleSaveInPlace();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) handleRedo();
        } else if (canUndo) {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (canRedo) handleRedo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editingPage,
    previewPageId,
    fullPreviewOpen,
    aboutOpen,
    exitDialogOpen,
    printOpen,
    busy,
    handleToggleSelectAll,
    canSaveInPlace,
    handleSaveInPlace,
    canUndo,
    canRedo,
    handleUndo,
    handleRedo,
  ]);

  useEffect(() => {
    const api = window.electronAPI;
    let unsubscribe;
    if (api?.onRequestClose) {
      unsubscribe = api.onRequestClose(() => {
        if (!hasDirtyRef.current) {
          api.confirmClose?.();
          return;
        }
        setExitDialogOpen(true);
      });
    }

    const handleBeforeUnload = (e) => {
      if (!hasDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unsubscribe?.();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!editingPage) {
      setHiResSrc(null);
      return undefined;
    }

    const cacheKey = `${editingPage.id}::${editingPage.sourceKey}::${editingPage.rotation || 0}`;
    const cached = hiResCacheRef.current.get(cacheKey);
    if (cached) {
      setHiResSrc(cached);
      return undefined;
    }

    const bytes = sourceBuffersRef.current.get(editingPage.sourceKey);
    if (!bytes) {
      setHiResSrc(editingPage.thumbnail);
      return undefined;
    }

    if (editingPage.sourceType === 'image') {
      const src = `data:${editingPage.mime};base64,${uint8ArrayToBase64(bytes)}`;
      hiResCacheRef.current.set(cacheKey, src);
      setHiResSrc(src);
      return undefined;
    }

    setHiResSrc(editingPage.thumbnail);
    renderHighResPage(bytes, editingPage.pageIndex, 2.0)
      .then((dataUrl) => {
        if (cancelled) return;
        hiResCacheRef.current.set(cacheKey, dataUrl);
        setHiResSrc(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setHiResSrc(editingPage.thumbnail);
      });

    return () => {
      cancelled = true;
    };
  }, [editingPage]);

  const ingestPdfFiles = useCallback(
    async (files, insertAtIndex = null, options = {}) => {
      if (!files?.length) return;
      const { sourceLabel = 'pdf', mode = 'append' } = options;

      setBusy(true);
      try {
        if (mode === 'replace') {
          sourceBuffersRef.current.clear();
          sourcePathsRef.current.clear();
          hiResCacheRef.current.clear();
          primarySourceKeyRef.current = null;
          setSelectedIds(new Set());
          setLastSelectedIndex(null);
          setEditingPageId(null);
        }

        const addedPages = [];
        const wasEmpty = mode === 'replace' || pagesRef.current.length === 0;

        for (let fIdx = 0; fIdx < files.length; fIdx++) {
          const f = files[fIdx];
          setStatus(`Đang đọc ${f.name}...`);
          const bytes = f.bytes;
          const sourceKey = `${f.name}_${Date.now()}_${Math.random()}`;
          sourceBuffersRef.current.set(sourceKey, bytes);

          if (f.path) {
            sourcePathsRef.current.set(sourceKey, f.path);
            if (
              (wasEmpty && fIdx === 0) ||
              !primarySourceKeyRef.current ||
              !sourcePathsRef.current.get(primarySourceKeyRef.current)
            ) {
              primarySourceKeyRef.current = sourceKey;
            }
          }

          const pdfDoc = await loadPdfDocument(bytes);
          const filePages = [];
          for (let i = 0; i < pdfDoc.numPages; i++) {
            setStatus(`Phân tích ${f.name} (trang ${i + 1}/${pdfDoc.numPages})...`);
            const info = await analyzePdfPage(pdfDoc, i, 0.35);
            filePages.push({
              id: `${sourceKey}_p${i}`,
              sourceKey,
              sourceType: 'pdf',
              fileName: f.name,
              pageIndex: i,
              rotation: 0,
              overlays: [],
              ...info,
            });
          }
          pdfDoc.destroy?.();

          const allFailed =
            filePages.length > 0 && filePages.every((p) => p.renderFailed);

          if (allFailed && isElectronApp()) {
            setStatus(`Đang chuẩn hóa lại ảnh scan của ${f.name} qua Ghostscript...`);
            const gsRes = await compressExternalWithGhostscript(
              uint8ArrayToBase64(bytes),
              'prepress'
            );
            if (gsRes?.ok && gsRes.base64) {
              const normalizedBytes = base64ToUint8Array(gsRes.base64);
              sourceBuffersRef.current.set(sourceKey, normalizedBytes);
              const normDoc = await loadPdfDocument(normalizedBytes);
              const normPages = [];
              for (let i = 0; i < normDoc.numPages; i++) {
                const info = await analyzePdfPage(normDoc, i, 0.35);
                normPages.push({
                  id: `${sourceKey}_p${i}`,
                  sourceKey,
                  sourceType: 'pdf',
                  fileName: f.name,
                  pageIndex: i,
                  rotation: 0,
                  overlays: [],
                  ...info,
                });
              }
              normDoc.destroy?.();
              if (normPages.some((p) => !p.renderFailed)) {
                filePages.splice(0, filePages.length, ...normPages);
              }
            }
          }

          addedPages.push(...filePages);
        }

        const failedCount = addedPages.filter((p) => p.renderFailed).length;
        const prefix =
          sourceLabel === 'external'
            ? 'Đã tự động thêm từ Open with'
            : mode === 'replace'
              ? 'Đã mở'
              : 'Đã thêm';
        const statusText =
          failedCount > 0
            ? `${prefix} ${addedPages.length} trang (${failedCount} trang scan không giải mã được XObject trên Web).`
            : `${prefix} ${addedPages.length} trang.`;

        commitPages(
          (prev) => {
            if (mode === 'replace') return addedPages;
            if (insertAtIndex === null || insertAtIndex < 0) {
              return [...prev, ...addedPages];
            }
            const copy = [...prev];
            copy.splice(insertAtIndex, 0, ...addedPages);
            return copy;
          },
          { recordHistory: false, statusText, markDirty: !wasEmpty }
        );
        if (wasEmpty) {
          minHistoryPastRef.current = 0;
          setHistory({ past: [], future: [] });
          setHasDirtyChanges(false);
        }
      } catch (err) {
        alert(`Lỗi khi đọc PDF: ${err.message}`);
        setStatus('Có lỗi khi đọc file.');
      } finally {
        setBusy(false);
      }
    },
    [commitPages]
  );

  const loadPdfFiles = async (insertAtIndex = null, mode = 'append') => {
    const files = await openPdfSources({ multiple: true });
    if (!files.length) return;
    await ingestPdfFiles(files, insertAtIndex, { sourceLabel: 'dialog', mode });
  };

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onOpenExternalPdfs && !api?.consumePendingPdfs) return undefined;

    let cancelled = false;

    const handleIncomingPayloads = async (payloads = []) => {
      if (cancelled || !Array.isArray(payloads) || !payloads.length) return;

      const freshFiles = [];
      for (const item of payloads) {
        if (!item?.name || !item?.base64) continue;
        const dedupeKey = `${item.path || item.name}::${item.base64.slice(0, 64)}::${item.base64.length}`;
        if (externalKeysRef.current.has(dedupeKey)) continue;
        externalKeysRef.current.add(dedupeKey);

        freshFiles.push({
          name: item.name,
          path: item.path,
          bytes: base64ToUint8Array(item.base64),
        });
      }

      if (!freshFiles.length) return;

      let guard = 0;
      while (busy && guard < 40) {
        await new Promise((r) => setTimeout(r, 150));
        guard++;
      }

      if (cancelled) return;
      await ingestPdfFiles(freshFiles, pagesRef.current.length, {
        sourceLabel: 'external',
        mode: 'append',
      });
    };

    api.consumePendingPdfs?.().then((pending) => {
      if (pending?.length) handleIncomingPayloads(pending);
    });

    const unsubscribe = api.onOpenExternalPdfs?.((payloads) => {
      handleIncomingPayloads(payloads);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [ingestPdfFiles, busy]);

  const handleInsertImage = async () => {
    const img = await openImageSource();
    if (!img) return;

    const sourceKey = `${img.name}_${Date.now()}`;
    sourceBuffersRef.current.set(sourceKey, img.bytes);

    const newPage = {
      id: `${sourceKey}_img`,
      sourceKey,
      sourceType: 'image',
      mime: img.mime,
      fileName: img.name,
      pageIndex: 0,
      rotation: 0,
      overlays: [],
      thumbnail: `data:${img.mime};base64,${img.base64}`,
      width: 595,
      height: 842,
      orientation: 'portrait',
      inkRatio: 1,
      textLength: 1,
    };

    const insertIdx =
      lastSelectedIndex !== null ? lastSelectedIndex + 1 : pagesRef.current.length;

    const wasEmpty = pagesRef.current.length === 0;
    commitPages(
      (prev) => {
        const copy = [...prev];
        copy.splice(insertIdx, 0, newPage);
        return copy;
      },
      { recordHistory: false, statusText: `Đã chèn ảnh ${img.name}`, markDirty: true }
    );
    if (wasEmpty) {
      minHistoryPastRef.current = 0;
      setHistory({ past: [], future: [] });
    }
  };

  const handleSelectPage = (id, index, event) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (event.shiftKey && lastSelectedIndex !== null) {
        const [start, end] = [lastSelectedIndex, index].sort((a, b) => a - b);
        for (let i = start; i <= end; i++) next.add(pages[i].id);
      } else if (event.ctrlKey || event.metaKey) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      } else {
        next.clear();
        next.add(id);
      }
      return next;
    });
    setLastSelectedIndex(index);
  };

  const handleReorderMulti = (
    activeId,
    overId,
    _activeIndex,
    overIndex,
    insertAfter = false
  ) => {
    const prev = pagesRef.current;
    if (!prev.length || !activeId || !overId) return;

    const movingIds = selectedIds.has(activeId)
      ? selectedIds
      : new Set([activeId]);
    if (overId !== '__START__' && movingIds.has(overId)) return;

    const activeIdx = prev.findIndex((p) => p.id === activeId);
    if (activeIdx < 0) return;

    const movingItems = prev.filter((p) => movingIds.has(p.id));
    const remaining = prev.filter((p) => !movingIds.has(p.id));

    let finalInsertIdx = 0;

    if (overId === '__START__') {
      finalInsertIdx = 0;
    } else {
      const resolvedOverIdx =
        typeof overIndex === 'number' && overIndex >= 0
          ? overIndex
          : prev.findIndex((p) => p.id === overId);
      if (resolvedOverIdx < 0) return;

      const hasExplicitAfter =
        arguments.length >= 5 && typeof insertAfter === 'boolean';
      const rawInsertIdx =
        resolvedOverIdx === 0 && !insertAfter
          ? 0
          : hasExplicitAfter
            ? resolvedOverIdx + (insertAfter ? 1 : 0)
            : activeIdx < resolvedOverIdx
              ? resolvedOverIdx + 1
              : resolvedOverIdx;

      let removedBeforeInsert = 0;
      for (let i = 0; i < Math.min(rawInsertIdx, prev.length); i++) {
        if (movingIds.has(prev[i].id)) removedBeforeInsert++;
      }

      finalInsertIdx = Math.max(
        0,
        Math.min(rawInsertIdx - removedBeforeInsert, remaining.length)
      );
    }

    const next = [...remaining];
    next.splice(finalInsertIdx, 0, ...movingItems);

    const unchanged =
      next.length === prev.length &&
      next.every((item, idx) => item.id === prev[idx].id);
    if (unchanged) return;

    commitPages(next, {
      recordHistory: true,
      statusText: 'Đã sắp xếp lại thứ tự trang.',
      markDirty: true,
    });

    const nextSelected = new Set(movingItems.map((p) => p.id));
    setSelectedIds(nextSelected);
    const primaryId = movingItems[0]?.id;
    if (primaryId) {
      const newIdx = next.findIndex((p) => p.id === primaryId);
      if (newIdx >= 0) setLastSelectedIndex(newIdx);
    }
  };

  const handleRotateSelected = () => {
    commitPages(
      (prev) =>
        prev.map((p) =>
          selectedIds.has(p.id)
            ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 }
            : p
        ),
      { recordHistory: true, statusText: 'Đã xoay trang đã chọn.', markDirty: true }
    );
  };

  const handleRotatePage = (pageId) => {
    commitPages(
      (prev) =>
        prev.map((p) =>
          p.id === pageId ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p
        ),
      { recordHistory: true, statusText: 'Đã xoay trang 90°.', markDirty: true }
    );
  };

  const handleDeleteSelected = () => {
    commitPages(
      (prev) => prev.filter((p) => !selectedIds.has(p.id)),
      { recordHistory: true, statusText: 'Đã xóa trang đã chọn.', markDirty: true }
    );
    if (selectedIds.has(editingPageId)) setEditingPageId(null);
    setSelectedIds(new Set());
    setLastSelectedIndex(null);
  };

  const handleAutoDeleteBlank = () => {
    const count = blankIdSet.size;
    commitPages(
      (prev) => prev.filter((p) => !blankIdSet.has(p.id)),
      {
        recordHistory: true,
        statusText: `Đã xóa tự động ${count} trang trắng.`,
        markDirty: true,
      }
    );
    if (blankIdSet.has(editingPageId)) setEditingPageId(null);
    setSelectedIds(new Set());
  };

  const handleOpenEditorFromToolbar = () => {
    if (editingPageId) {
      setEditingPageId(null);
      return;
    }
    const firstSelectedId = pages.find((p) => selectedIds.has(p.id))?.id;
    if (firstSelectedId) {
      setEditingPageId(firstSelectedId);
    }
  };

  const handleAddLayer = useCallback(
    (pageId, layer) => {
      commitPages(
        (prev) =>
          prev.map((p) =>
            p.id === pageId ? { ...p, overlays: [...(p.overlays || []), layer] } : p
          ),
        { recordHistory: true, statusText: 'Đã thêm lớp chỉnh sửa.', markDirty: true }
      );
    },
    [commitPages]
  );

  const handleUpdateLayer = useCallback(
    (pageId, layerId, patch, options = {}) => {
      const { recordHistory = false } = options;
      commitPages(
        (prev) =>
          prev.map((p) =>
            p.id === pageId
              ? {
                ...p,
                overlays: (p.overlays || []).map((l) =>
                  l.id === layerId ? { ...l, ...patch } : l
                ),
              }
              : p
          ),
        { recordHistory, markDirty: true }
      );
    },
    [commitPages]
  );

  const handleRemoveLayer = useCallback(
    (pageId, layerId) => {
      commitPages(
        (prev) =>
          prev.map((p) =>
            p.id === pageId
              ? {
                ...p,
                overlays: (p.overlays || []).filter((l) => l.id !== layerId),
              }
              : p
          ),
        { recordHistory: true, statusText: 'Đã xóa lớp chỉnh sửa.', markDirty: true }
      );
    },
    [commitPages]
  );

  const handleCropPage = useCallback(
    (pageId, payload) => {
      if (!payload?.base64) return;
      const croppedBytes = base64ToUint8Array(payload.base64);
      const cropSourceKey = `crop_${pageId}_${Date.now()}`;
      sourceBuffersRef.current.set(cropSourceKey, croppedBytes);
      hiResCacheRef.current.delete(pageId);

      const w = payload.width || 595;
      const h = payload.height || 842;
      const cropStamp = Date.now();

      commitPages(
        (prev) =>
          prev.map((p) =>
            p.id === pageId
              ? {
                ...p,
                sourceKey: cropSourceKey,
                sourceType: 'image',
                mime: payload.mime || 'image/png',
                pageIndex: 0,
                rotation: 0,
                width: w,
                height: h,
                orientation: w > h ? 'landscape' : 'portrait',
                thumbnail: payload.dataUrl,
                cropVersion: cropStamp,
                overlays: payload.overlays || [],
              }
              : p
          ),
        {
          recordHistory: true,
          statusText: 'Đã cắt vùng trang (giữ phần chọn).',
          markDirty: true,
        }
      );
    },
    [commitPages]
  );

  const handleSplitSelected = async () => {
    const allPages = pagesRef.current;
    if (!allPages.length) return;

    const indices = allPages
      .map((p, idx) => (selectedIds.has(p.id) ? idx : -1))
      .filter((idx) => idx >= 0);

    if (!indices.length) {
      alert('Hãy chọn ít nhất 1 trang rồi bấm Tách PDF.');
      return;
    }

    setBusy(true);
    try {
      setStatus(`Đang tách ${indices.length} trang đã chọn...`);
      const fontBuffers = await ensureSystemFonts();
      const [part] = await splitPdfPages(
        allPages,
        sourceBuffersRef.current,
        [{ label: `trang-${indices.map((i) => i + 1).join('-')}`, indices }],
        {
          optimize: true,
          fontBuffers,
          compress: false,
          preserveOriginalWhenClean: true,
        }
      );

      if (!part) return;

      const defaultName =
        indices.length === 1
          ? `trang-${indices[0] + 1}.pdf`
          : `tach-${indices.length}-trang.pdf`;

      const saveRes = await savePdfBytes(part.bytes, defaultName);
      if (saveRes.saved) {
        setStatus(
          `Đã tách ${indices.length} trang tại: ${saveRes.target} (${formatMb(part.bytes.byteLength)})`
        );
      } else {
        setStatus('Đã hủy tách file.');
      }
    } catch (err) {
      alert(`Lỗi khi tách PDF: ${err.message}`);
      setStatus('Có lỗi khi tách file.');
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = async (compress = false) => {
    if (!pagesRef.current.length) return false;
    setBusy(true);
    try {
      const currentSourceKeys = new Set(pagesRef.current.map((p) => p.sourceKey));
      const originalTotalBytes = Array.from(currentSourceKeys).reduce(
        (sum, key) => sum + (sourceBuffersRef.current.get(key)?.byteLength || 0),
        0
      );

      let finalBytes;
      let finalBase64;

      if (compress) {
        setStatus('Đang nén PDF tối ưu dung lượng...');
        const compressedResult = await compressPdfWithFallback(
          pagesRef.current,
          sourceBuffersRef.current,
          'balanced'
        );
        finalBytes = compressedResult.bytes;
        finalBase64 = uint8ArrayToBase64(finalBytes);

        const gsRes = await compressExternalWithGhostscript(finalBase64, 'ebook');
        if (gsRes?.ok && gsRes.base64) {
          setStatus('Đang tinh chỉnh nén bằng Ghostscript...');
          const gsBytes = base64ToUint8Array(gsRes.base64);
          if (gsBytes.byteLength < finalBytes.byteLength) {
            finalBytes = gsBytes;
            finalBase64 = gsRes.base64;
          }
        }

        if (originalTotalBytes > 0 && finalBytes.byteLength >= originalTotalBytes) {
          const firstKey = currentSourceKeys.values().next().value;
          const firstBuf = firstKey ? sourceBuffersRef.current.get(firstKey) : null;
          const hasEdits = pagesRef.current.some(
            (p) => (p.overlays?.length || 0) > 0 || (p.rotation || 0) % 360 !== 0
          );
          if (!hasEdits && currentSourceKeys.size === 1 && firstBuf) {
            finalBytes = firstBuf;
            setStatus(
              `File gốc đã nén chặt (${formatMb(originalTotalBytes)}), giữ nguyên bản gốc.`
            );
          } else {
            setStatus(
              `Đã nén (${formatMb(finalBytes.byteLength)} vs gốc ${formatMb(originalTotalBytes)}).`
            );
          }
        } else if (originalTotalBytes > 0) {
          setStatus(
            `Đã nén: ${formatMb(originalTotalBytes)} -> ${formatMb(finalBytes.byteLength)}.`
          );
        }
      } else {
        setStatus('Đang nạp font & dựng file PDF...');
        const fontBuffers = await ensureSystemFonts();
        finalBytes = await buildPdfFromPages(
          pagesRef.current,
          sourceBuffersRef.current,
          {
            optimize: true,
            fontBuffers,
          }
        );
      }

      const defaultName = compress ? 'pdf-compressed.pdf' : 'pdf-edited.pdf';
      const saveRes = await savePdfBytes(finalBytes, defaultName);
      if (saveRes.saved) {
        setHasDirtyChanges(false);
        setStatus(`Đã lưu tại: ${saveRes.target} (${formatMb(finalBytes.byteLength)})`);
        return true;
      } else {
        setStatus('Đã hủy lưu file.');
        return false;
      }
    } catch (err) {
      alert(`Lỗi khi xuất PDF: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAndExit = async () => {
    setSavingAndExiting(true);
    try {
      const ok = canSaveInPlaceRef.current
        ? await handleSaveInPlace()
        : await exportPdf(false);
      if (ok) {
        setExitDialogOpen(false);
        window.electronAPI?.confirmClose?.();
      }
    } finally {
      setSavingAndExiting(false);
    }
  };

  const handleExitWithoutSaving = () => {
    setExitDialogOpen(false);
    window.electronAPI?.confirmClose?.();
  };

  const showUpdateBanner =
    isElectron &&
    updateStatus &&
    ['available', 'downloading', 'downloaded', 'error'].includes(updateStatus.state);

  return (
    <div className="pdf-app">
      <Toolbar
        selectedCount={selectedIds.size}
        totalPages={pages.length}
        blankCount={blankIdSet.size}
        inkThreshold={inkThreshold}
        onInkThresholdChange={setInkThreshold}
        onOpenFiles={() => loadPdfFiles(null, 'replace')}
        onInsertFiles={() =>
          loadPdfFiles(
            lastSelectedIndex !== null ? lastSelectedIndex + 1 : pages.length,
            'append'
          )
        }
        onInsertImage={handleInsertImage}
        onRotateSelected={handleRotateSelected}
        onToggleSelectAll={handleToggleSelectAll}
        onDeleteSelected={handleDeleteSelected}
        onAutoDeleteBlank={handleAutoDeleteBlank}
        onOpenEditor={handleOpenEditorFromToolbar}
        onSplit={handleSplitSelected}
        onCompress={() => exportPdf(true)}
        onOpenFullPreview={() => setFullPreviewOpen(true)}
        onOpenPrint={() => setPrintOpen(true)}
        onExport={() => exportPdf(false)}
        canSaveInPlace={canSaveInPlace}
        hasDirtyChanges={hasDirtyChanges}
        hasOverlayEdits={hasOverlayEdits}
        targetSavePath={targetSavePath}
        isElectron={isElectron}
        onSaveInPlace={handleSaveInPlace}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        busy={busy}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {showUpdateBanner && (
        <div
          className="pdf-app__update-banner"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '6px 14px',
            fontSize: 13,
            borderBottom: '1px solid rgba(128, 128, 128, 0.25)',
            background:
              updateStatus.state === 'error'
                ? 'rgba(220, 38, 38, 0.12)'
                : 'rgba(37, 99, 235, 0.12)',
          }}
        >
          <span>{updateStatus.message}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {updateStatus.state === 'downloaded' && (
              <button
                type="button"
                disabled={installingUpdate}
                onClick={handleInstallUpdateNow}
                style={{
                  padding: '3px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: installingUpdate ? 'default' : 'pointer',
                }}
              >
                {installingUpdate ? 'Đang khởi động lại...' : 'Khởi động lại & cập nhật'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setUpdateStatus(null)}
              style={{ padding: '3px 8px', fontSize: 12, cursor: 'pointer' }}
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      <div className="pdf-app__status">
        <div className="pdf-app__status-left">
          <span>Trạng thái: {status}</span>
          <span
            className={`pdf-save-state ${hasDirtyChanges
              ? 'pdf-save-state--dirty'
              : canSaveInPlace
                ? 'pdf-save-state--saved'
                : 'pdf-save-state--idle'
              }`}
          >
            {hasDirtyChanges
              ? 'Chưa lưu'
              : canSaveInPlace
                ? 'Đã lưu'
                : 'Chế độ xuất'}
          </span>
          <span className="pdf-app__status-sep">|</span>
          <strong className="pdf-app__page-count">Tổng: {pages.length} trang</strong>
          <span
            className={`pdf-status-pill ${selectedIds.size > 0 ? 'pdf-status-pill--selected' : ''}`}
          >
            <CheckSquare size={12} />
            Đã chọn: {selectedIds.size}
          </span>
          <span>Nghi trang trắng: {blankIdSet.size}</span>
          <span
            className={`runtime-badge ${isElectron ? 'runtime-badge--electron' : 'runtime-badge--web'}`}
            title={
              isElectron
                ? 'Đang chạy bản đóng gói Electron (có thể lưu đè file gốc & dùng font hệ thống)'
                : 'Đang chạy bản Web trên trình duyệt (không thể lưu đè trực tiếp file trên đĩa)'
            }
          >
            {isElectron ? <Monitor size={11} /> : <Globe size={11} />}
            {isElectron ? 'Electron' : 'Web'}
          </span>
        </div>
        <button
          type="button"
          className="pdf-app__credit"
          onClick={() => setAboutOpen(true)}
          title="Thông tin tác giả & bản dựng"
        >
          {`Crafted by Quách Công Thịnh · QCT-PDF v${appVersion}`}
        </button>
      </div>

      {editingPage && (
        <InlinePageEditor
          page={editingPage}
          pageIndex={editingIndex}
          previewSrc={hiResSrc || editingPage.thumbnail}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onClose={() => setEditingPageId(null)}
          onRotate={handleRotatePage}
          onAddLayer={handleAddLayer}
          onUpdateLayer={handleUpdateLayer}
          onRemoveLayer={handleRemoveLayer}
          onPickSignature={openImageSource}
          onCropPage={handleCropPage}
          theme={theme}
        />
      )}

      {!editingPage && (
        <PageGrid
          pages={pages}
          selectedIds={selectedIds}
          blankIdSet={blankIdSet}
          editingPageId={editingPageId}
          onSelectPage={handleSelectPage}
          onPreviewPage={(id) => setPreviewPageId(id)}
          onReorderMulti={handleReorderMulti}
        />
      )}

      {previewPageId && (
        <PagePreviewModal
          pages={pages}
          pageId={previewPageId}
          sourceBuffers={sourceBuffersRef.current}
          onClose={() => setPreviewPageId(null)}
          onSelectPageId={setPreviewPageId}
          onRotatePage={handleRotatePage}
          theme={theme}
        />
      )}

      <FullPreviewModal
        open={fullPreviewOpen}
        pages={pages}
        sourceBuffers={sourceBuffersRef.current}
        onClose={() => setFullPreviewOpen(false)}
        onRotatePage={handleRotatePage}
        theme={theme}
      />

      <PrintModal
        open={printOpen}
        isElectron={isElectron}
        totalPages={pages.length}
        selectedCount={selectedIds.size}
        defaultLandscape={defaultLandscape}
        busy={busy}
        onClose={() => setPrintOpen(false)}
        onConfirmPrint={handleConfirmPrint}
      />

      {exitDialogOpen && (
        <div
          className="qct-about-backdrop"
          onClick={() => !savingAndExiting && setExitDialogOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="qct-about-popup" onClick={(e) => e.stopPropagation()}>
            <div className="qct-about-popup__header">
              <h3 className="qct-about-popup__title">Chưa lưu thay đổi</h3>
            </div>

            <div className="qct-about-popup__body">
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                Tài liệu PDF hiện tại có thay đổi chưa được lưu. Bạn có muốn lưu lại
                trước khi thoát không?
              </p>
            </div>

            <div
              className="qct-about-popup__footer"
              style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}
            >
              <button
                type="button"
                className="pdf-toolbar__btn"
                disabled={savingAndExiting}
                onClick={() => setExitDialogOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="pdf-toolbar__btn pdf-toolbar__btn--danger"
                disabled={savingAndExiting}
                onClick={handleExitWithoutSaving}
              >
                Không lưu &amp; Thoát
              </button>
              <button
                type="button"
                className="pdf-toolbar__btn pdf-toolbar__btn--primary"
                disabled={savingAndExiting}
                onClick={handleSaveAndExit}
              >
                {savingAndExiting ? 'Đang lưu...' : 'Lưu & Thoát'}
              </button>
            </div>
          </div>
        </div>
      )}

      {aboutOpen && (
        <div
          className="qct-about-backdrop"
          onClick={() => setAboutOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="qct-about-popup" onClick={(e) => e.stopPropagation()}>
            <div className="qct-about-popup__header">
              <h3 className="qct-about-popup__title">Thông tin phần mềm</h3>
              <span className="qct-about-popup__badge">v{appVersion}</span>
            </div>

            <div className="qct-about-popup__body">
              <div className="qct-about-popup__row">
                <strong>Phiên bản</strong>
                <span>{appVersion}</span>
              </div>
              <div className="qct-about-popup__row">
                <strong>Mã bản dựng</strong>
                <span>{AUTHOR_CREDIT.code}</span>
              </div>
              <div className="qct-about-popup__row">
                <strong>Tác giả</strong>
                <span>{AUTHOR_CREDIT.author}</span>
              </div>
              <div className="qct-about-popup__row">
                <strong>Nền tảng</strong>
                <span>Local-first PDF Studio (ReactJS(CRA) + Electron + pdf-lib)</span>
              </div>
            </div>

            <div className="qct-about-popup__footer">
              <button
                type="button"
                className="qct-about-popup__close"
                onClick={() => setAboutOpen(false)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
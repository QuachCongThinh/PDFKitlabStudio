// import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
// import Toolbar from './components/Toolbar';
// import PageGrid from './components/PageGrid';
// import InlinePageEditor from './components/InlinePageEditor';
// import PagePreviewModal from './components/PagePreviewModal';
// import './styles/_theme.scss';
// import { useTheme } from './hooks/useTheme';

// import {
//   base64ToUint8Array,
//   uint8ArrayToBase64,
//   buildPdfFromPages,
//   compressPdfWithFallback,
//   splitPdfPages,
// } from './services/pdfEngine';
// import {
//   loadPdfDocument,
//   analyzePdfPage,
//   renderHighResPage,
//   isBlankPage,
// } from './services/blankDetector';
// import { autoSortPages } from './services/autoSorter';
// import {
//   isElectronApp,
//   openPdfSources,
//   openImageSource,
//   savePdfBytes,
//   compressExternalWithGhostscript,
//   readElectronFont,
// } from './services/platform';
// import './styles/App.scss';

// const HISTORY_LIMIT = 30;
// const AUTHOR_CREDIT = {
//   author: 'Quách Công Thịnh',
//   code: 'QCT-PDF-LOCAL-V1',
//   badge: 'Crafted by Quách Công Thịnh · QCT-PDF v1.0',
// };

// export default function App() {
//   const [pages, setPages] = useState([]);
//   const [selectedIds, setSelectedIds] = useState(new Set());
//   const [lastSelectedIndex, setLastSelectedIndex] = useState(null);
//   const [editingPageId, setEditingPageId] = useState(null);
//   const [inkThreshold, setInkThreshold] = useState(0.0015);
//   const [status, setStatus] = useState('Sẵn sàng');
//   const [busy, setBusy] = useState(false);
//   const [hiResSrc, setHiResSrc] = useState(null);
//   const [previewPageId, setPreviewPageId] = useState(null);
//   const [aboutOpen, setAboutOpen] = useState(false);
//   const { theme, toggleTheme } = useTheme();

//   const [history, setHistory] = useState({ past: [], future: [] });
//   const pagesRef = useRef(pages);
//   pagesRef.current = pages;
//   const historyRef = useRef(history);
//   historyRef.current = history;

//   const hiResCacheRef = useRef(new Map());
//   const sourceBuffersRef = useRef(new Map());
//   const fontBuffersRef = useRef(new Map());

//   const blankIdSet = useMemo(() => {
//     const s = new Set();
//     pages.forEach((p) => {
//       if (isBlankPage(p, inkThreshold)) s.add(p.id);
//     });
//     return s;
//   }, [pages, inkThreshold]);

//   const editingIndex = useMemo(
//     () => pages.findIndex((p) => p.id === editingPageId),
//     [pages, editingPageId]
//   );
//   const editingPage = editingIndex >= 0 ? pages[editingIndex] : null;

//   const commitPages = useCallback((updater, options = {}) => {
//     const { recordHistory = true, statusText } = options;
//     const prev = pagesRef.current;
//     const next = typeof updater === 'function' ? updater(prev) : updater;
//     if (next === prev) return;

//     if (recordHistory) {
//       setHistory((h) => ({
//         past: [...h.past.slice(-(HISTORY_LIMIT - 1)), prev],
//         future: [],
//       }));
//     }

//     pagesRef.current = next;
//     setPages(next);
//     if (statusText) setStatus(statusText);
//   }, []);

//   const canUndo = history.past.length > 0;
//   const canRedo = history.future.length > 0;

//   const handleUndo = useCallback(() => {
//     const { past, future } = historyRef.current;
//     if (!past.length) return;

//     const previous = past[past.length - 1];
//     const current = pagesRef.current;

//     const nextHistory = {
//       past: past.slice(0, -1),
//       future: [current, ...future.slice(0, HISTORY_LIMIT - 1)],
//     };

//     historyRef.current = nextHistory;
//     setHistory(nextHistory);
//     pagesRef.current = previous;
//     setPages(previous);
//     setEditingPageId((currId) =>
//       currId && !previous.some((p) => p.id === currId) ? null : currId
//     );
//     setStatus('Đã hoàn tác (Undo).');
//   }, []);

//   const handleRedo = useCallback(() => {
//     const { past, future } = historyRef.current;
//     if (!future.length) return;

//     const nextPages = future[0];
//     const current = pagesRef.current;

//     const nextHistory = {
//       past: [...past.slice(-(HISTORY_LIMIT - 1)), current],
//       future: future.slice(1),
//     };

//     historyRef.current = nextHistory;
//     setHistory(nextHistory);
//     pagesRef.current = nextPages;
//     setPages(nextPages);
//     setEditingPageId((currId) =>
//       currId && !nextPages.some((p) => p.id === currId) ? null : currId
//     );
//     setStatus('Đã làm lại (Redo).');
//   }, []);

//   useEffect(() => {
//     let cancelled = false;

//     if (!editingPage) {
//       setHiResSrc(null);
//       return undefined;
//     }

//     const cached = hiResCacheRef.current.get(editingPage.id);
//     if (cached) {
//       setHiResSrc(cached);
//       return undefined;
//     }

//     const bytes = sourceBuffersRef.current.get(editingPage.sourceKey);
//     if (!bytes) {
//       setHiResSrc(editingPage.thumbnail);
//       return undefined;
//     }

//     if (editingPage.sourceType === 'image') {
//       const src = `data:${editingPage.mime};base64,${uint8ArrayToBase64(bytes)}`;
//       hiResCacheRef.current.set(editingPage.id, src);
//       setHiResSrc(src);
//       return undefined;
//     }

//     setHiResSrc(editingPage.thumbnail);
//     renderHighResPage(bytes, editingPage.pageIndex, 2.0)
//       .then((dataUrl) => {
//         if (cancelled) return;
//         hiResCacheRef.current.set(editingPage.id, dataUrl);
//         setHiResSrc(dataUrl);
//       })
//       .catch(() => {
//         if (!cancelled) setHiResSrc(editingPage.thumbnail);
//       });

//     return () => {
//       cancelled = true;
//     };
//   }, [editingPage]);

//   const loadPdfFiles = async (insertAtIndex = null) => {
//     const files = await openPdfSources({ multiple: true });
//     if (!files.length) return;

//     setBusy(true);
//     try {
//       const addedPages = [];
//       for (const f of files) {
//         setStatus(`Đang đọc ${f.name}...`);
//         const bytes = f.bytes;
//         const sourceKey = `${f.name}_${Date.now()}_${Math.random()}`;
//         sourceBuffersRef.current.set(sourceKey, bytes);

//         const pdfDoc = await loadPdfDocument(bytes);
//         for (let i = 0; i < pdfDoc.numPages; i++) {
//           setStatus(`Phân tích ${f.name} (trang ${i + 1}/${pdfDoc.numPages})...`);
//           const info = await analyzePdfPage(pdfDoc, i, 0.35);
//           addedPages.push({
//             id: `${sourceKey}_p${i}`,
//             sourceKey,
//             sourceType: 'pdf',
//             fileName: f.name,
//             pageIndex: i,
//             rotation: 0,
//             overlays: [],
//             ...info,
//           });
//         }
//         pdfDoc.destroy?.();
//       }

//       commitPages(
//         (prev) => {
//           if (insertAtIndex === null || insertAtIndex < 0) return [...prev, ...addedPages];
//           const copy = [...prev];
//           copy.splice(insertAtIndex, 0, ...addedPages);
//           return copy;
//         },
//         { recordHistory: true, statusText: `Đã thêm ${addedPages.length} trang.` }
//       );
//     } catch (err) {
//       alert(`Lỗi khi đọc PDF: ${err.message}`);
//       setStatus('Có lỗi khi đọc file.');
//     } finally {
//       setBusy(false);
//     }
//   };

//   const handleInsertImage = async () => {
//     const img = await openImageSource();
//     if (!img) return;

//     const sourceKey = `${img.name}_${Date.now()}`;
//     sourceBuffersRef.current.set(sourceKey, img.bytes);

//     const newPage = {
//       id: `${sourceKey}_img`,
//       sourceKey,
//       sourceType: 'image',
//       mime: img.mime,
//       fileName: img.name,
//       pageIndex: 0,
//       rotation: 0,
//       overlays: [],
//       thumbnail: `data:${img.mime};base64,${img.base64}`,
//       width: 595,
//       height: 842,
//       orientation: 'portrait',
//       inkRatio: 1,
//       textLength: 1,
//     };

//     const insertIdx =
//       lastSelectedIndex !== null ? lastSelectedIndex + 1 : pagesRef.current.length;

//     commitPages(
//       (prev) => {
//         const copy = [...prev];
//         copy.splice(insertIdx, 0, newPage);
//         return copy;
//       },
//       { recordHistory: true, statusText: `Đã chèn ảnh ${img.name}` }
//     );
//   };

//   const handleSelectPage = (id, index, event) => {
//     setSelectedIds((prev) => {
//       const next = new Set(prev);
//       if (event.shiftKey && lastSelectedIndex !== null) {
//         const [start, end] = [lastSelectedIndex, index].sort((a, b) => a - b);
//         for (let i = start; i <= end; i++) next.add(pages[i].id);
//       } else if (event.ctrlKey || event.metaKey) {
//         if (next.has(id)) next.delete(id);
//         else next.add(id);
//       } else {
//         next.clear();
//         next.add(id);
//       }
//       return next;
//     });
//     setLastSelectedIndex(index);
//   };

//   const handleReorderMulti = (
//     activeId,
//     overId,
//     _activeIndex,
//     overIndex,
//     insertAfter = false
//   ) => {
//     const prev = pagesRef.current;
//     if (!prev.length || !activeId || !overId) return;

//     const movingIds = selectedIds.has(activeId)
//       ? selectedIds
//       : new Set([activeId]);
//     if (overId !== '__START__' && movingIds.has(overId)) return;

//     const activeIdx = prev.findIndex((p) => p.id === activeId);
//     if (activeIdx < 0) return;

//     const movingItems = prev.filter((p) => movingIds.has(p.id));
//     const remaining = prev.filter((p) => !movingIds.has(p.id));

//     let finalInsertIdx = 0;

//     if (overId === '__START__') {
//       finalInsertIdx = 0;
//     } else {
//       const resolvedOverIdx =
//         typeof overIndex === 'number' && overIndex >= 0
//           ? overIndex
//           : prev.findIndex((p) => p.id === overId);
//       if (resolvedOverIdx < 0) return;

//       const hasExplicitAfter = arguments.length >= 5 && typeof insertAfter === 'boolean';
//       const rawInsertIdx =
//         resolvedOverIdx === 0 && !insertAfter
//           ? 0
//           : hasExplicitAfter
//             ? resolvedOverIdx + (insertAfter ? 1 : 0)
//             : activeIdx < resolvedOverIdx
//               ? resolvedOverIdx + 1
//               : resolvedOverIdx;

//       let removedBeforeInsert = 0;
//       for (let i = 0; i < Math.min(rawInsertIdx, prev.length); i++) {
//         if (movingIds.has(prev[i].id)) removedBeforeInsert++;
//       }

//       finalInsertIdx = Math.max(
//         0,
//         Math.min(rawInsertIdx - removedBeforeInsert, remaining.length)
//       );
//     }

//     const next = [...remaining];
//     next.splice(finalInsertIdx, 0, ...movingItems);

//     const unchanged =
//       next.length === prev.length &&
//       next.every((item, idx) => item.id === prev[idx].id);
//     if (unchanged) return;

//     commitPages(next, {
//       recordHistory: true,
//       statusText: 'Đã sắp xếp lại thứ tự trang.',
//     });

//     const nextSelected = new Set(movingItems.map((p) => p.id));
//     setSelectedIds(nextSelected);
//     const primaryId = movingItems[0]?.id;
//     if (primaryId) {
//       const newIdx = next.findIndex((p) => p.id === primaryId);
//       if (newIdx >= 0) setLastSelectedIndex(newIdx);
//     }
//   };

//   const handleRotateSelected = () => {
//     commitPages(
//       (prev) =>
//         prev.map((p) =>
//           selectedIds.has(p.id) ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p
//         ),
//       { recordHistory: true, statusText: 'Đã xoay trang đã chọn.' }
//     );
//   };

//   const handleRotatePage = (pageId) => {
//     commitPages(
//       (prev) =>
//         prev.map((p) =>
//           p.id === pageId ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p
//         ),
//       { recordHistory: true, statusText: 'Đã xoay trang 90°.' }
//     );
//   };

//   const handleDeleteSelected = () => {
//     commitPages(
//       (prev) => prev.filter((p) => !selectedIds.has(p.id)),
//       { recordHistory: true, statusText: 'Đã xóa trang đã chọn.' }
//     );
//     if (selectedIds.has(editingPageId)) setEditingPageId(null);
//     setSelectedIds(new Set());
//     setLastSelectedIndex(null);
//   };

//   const handleAutoDeleteBlank = () => {
//     const count = blankIdSet.size;
//     commitPages(
//       (prev) => prev.filter((p) => !blankIdSet.has(p.id)),
//       { recordHistory: true, statusText: `Đã xóa tự động ${count} trang trắng.` }
//     );
//     if (blankIdSet.has(editingPageId)) setEditingPageId(null);
//     setSelectedIds(new Set());
//   };

//   const handleAutoSort = (mode) => {
//     commitPages(
//       (prev) => autoSortPages(prev, mode),
//       { recordHistory: true, statusText: `Đã sắp xếp tự động (${mode}).` }
//     );
//   };

//   const handleOpenEditorFromToolbar = () => {
//     if (editingPageId) {
//       setEditingPageId(null);
//       return;
//     }
//     const firstSelectedId = pages.find((p) => selectedIds.has(p.id))?.id;
//     if (firstSelectedId) {
//       setEditingPageId(firstSelectedId);
//     }
//   };

//   const handleAddLayer = useCallback(
//     (pageId, layer) => {
//       commitPages(
//         (prev) =>
//           prev.map((p) =>
//             p.id === pageId ? { ...p, overlays: [...(p.overlays || []), layer] } : p
//           ),
//         { recordHistory: true, statusText: 'Đã thêm lớp chỉnh sửa.' }
//       );
//     },
//     [commitPages]
//   );

//   const handleUpdateLayer = useCallback(
//     (pageId, layerId, patch, options = {}) => {
//       const { recordHistory = false } = options;
//       commitPages(
//         (prev) =>
//           prev.map((p) =>
//             p.id === pageId
//               ? {
//                 ...p,
//                 overlays: (p.overlays || []).map((l) =>
//                   l.id === layerId ? { ...l, ...patch } : l
//                 ),
//               }
//               : p
//           ),
//         { recordHistory }
//       );
//     },
//     [commitPages]
//   );

//   const handleRemoveLayer = useCallback(
//     (pageId, layerId) => {
//       commitPages(
//         (prev) =>
//           prev.map((p) =>
//             p.id === pageId
//               ? { ...p, overlays: (p.overlays || []).filter((l) => l.id !== layerId) }
//               : p
//           ),
//         { recordHistory: true, statusText: 'Đã xóa lớp chỉnh sửa.' }
//       );
//     },
//     [commitPages]
//   );

//   const ensureSystemFonts = async () => {
//     if (!isElectronApp()) return fontBuffersRef.current;
//     const keys = ['times', 'timesBold', 'arial', 'calibri'];
//     for (const key of keys) {
//       if (fontBuffersRef.current.has(key)) continue;
//       const res = await readElectronFont(key);
//       if (res?.ok && res.base64) {
//         fontBuffersRef.current.set(key, base64ToUint8Array(res.base64));
//       }
//     }
//     return fontBuffersRef.current;
//   };

//   const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

//   const handleSplitSelected = async () => {
//     const allPages = pagesRef.current;
//     if (!allPages.length) return;

//     const indices = allPages
//       .map((p, idx) => (selectedIds.has(p.id) ? idx : -1))
//       .filter((idx) => idx >= 0);

//     if (!indices.length) {
//       alert('Hãy chọn ít nhất 1 trang rồi bấm Tách PDF.');
//       return;
//     }

//     setBusy(true);
//     try {
//       setStatus(`Đang tách ${indices.length} trang đã chọn...`);
//       const fontBuffers = await ensureSystemFonts();
//       const [part] = await splitPdfPages(
//         allPages,
//         sourceBuffersRef.current,
//         [{ label: `trang-${indices.map((i) => i + 1).join('-')}`, indices }],
//         {
//           optimize: true,
//           fontBuffers,
//           compress: false,
//           preserveOriginalWhenClean: true,
//         }
//       );

//       if (!part) return;

//       const defaultName =
//         indices.length === 1
//           ? `trang-${indices[0] + 1}.pdf`
//           : `tach-${indices.length}-trang.pdf`;

//       const saveRes = await savePdfBytes(part.bytes, defaultName);
//       if (saveRes.saved) {
//         setStatus(
//           `Đã tách ${indices.length} trang tại: ${saveRes.target} (${formatMb(part.bytes.byteLength)})`
//         );
//       } else {
//         setStatus('Đã hủy tách file.');
//       }
//     } catch (err) {
//       alert(`Lỗi khi tách PDF: ${err.message}`);
//       setStatus('Có lỗi khi tách file.');
//     } finally {
//       setBusy(false);
//     }
//   };

//   const exportPdf = async (compress = false) => {
//     if (!pagesRef.current.length) return;
//     setBusy(true);
//     try {
//       const activeSourceKeys = new Set(pagesRef.current.map((p) => p.sourceKey));
//       const originalTotalBytes = Array.from(activeSourceKeys).reduce(
//         (sum, key) => sum + (sourceBuffersRef.current.get(key)?.byteLength || 0),
//         0
//       );

//       let finalBytes;
//       let finalBase64;

//       if (compress) {
//         setStatus('Đang nén PDF tối ưu dung lượng...');
//         const compressedResult = await compressPdfWithFallback(
//           pagesRef.current,
//           sourceBuffersRef.current,
//           'balanced'
//         );
//         finalBytes = compressedResult.bytes;
//         finalBase64 = uint8ArrayToBase64(finalBytes);

//         const gsRes = await compressExternalWithGhostscript(finalBase64, 'ebook');
//         if (gsRes?.ok && gsRes.base64) {
//           setStatus('Đang tinh chỉnh nén bằng Ghostscript...');
//           const gsBytes = base64ToUint8Array(gsRes.base64);
//           if (gsBytes.byteLength < finalBytes.byteLength) {
//             finalBytes = gsBytes;
//             finalBase64 = gsRes.base64;
//           }
//         }

//         if (originalTotalBytes > 0 && finalBytes.byteLength >= originalTotalBytes) {
//           const firstKey = activeSourceKeys.values().next().value;
//           const firstBuf = firstKey ? sourceBuffersRef.current.get(firstKey) : null;
//           const hasEdits = pagesRef.current.some(
//             (p) => (p.overlays?.length || 0) > 0 || ((p.rotation || 0) % 360) !== 0
//           );
//           if (!hasEdits && activeSourceKeys.size === 1 && firstBuf) {
//             finalBytes = firstBuf;
//             setStatus(
//               `File gốc đã nén chặt (${formatMb(originalTotalBytes)}), giữ nguyên bản gốc.`
//             );
//           } else {
//             setStatus(
//               `Đã nén (${formatMb(finalBytes.byteLength)} vs gốc ${formatMb(originalTotalBytes)}).`
//             );
//           }
//         } else if (originalTotalBytes > 0) {
//           setStatus(
//             `Đã nén: ${formatMb(originalTotalBytes)} -> ${formatMb(finalBytes.byteLength)}.`
//           );
//         }
//       } else {
//         setStatus('Đang nạp font & dựng file PDF...');
//         const fontBuffers = await ensureSystemFonts();
//         finalBytes = await buildPdfFromPages(
//           pagesRef.current,
//           sourceBuffersRef.current,
//           {
//             optimize: true,
//             fontBuffers,
//           }
//         );
//       }

//       const defaultName = compress ? 'pdf-compressed.pdf' : 'pdf-edited.pdf';
//       const saveRes = await savePdfBytes(finalBytes, defaultName);
//       if (saveRes.saved) {
//         setStatus(`Đã lưu tại: ${saveRes.target} (${formatMb(finalBytes.byteLength)})`);
//       } else {
//         setStatus('Đã hủy lưu file.');
//       }
//     } catch (err) {
//       alert(`Lỗi khi xuất PDF: ${err.message}`);
//     } finally {
//       setBusy(false);
//     }
//   };

//   return (
//     <div className="pdf-app">
//       <Toolbar
//         selectedCount={selectedIds.size}
//         blankCount={blankIdSet.size}
//         inkThreshold={inkThreshold}
//         onInkThresholdChange={setInkThreshold}
//         onOpenFiles={() => loadPdfFiles(null)}
//         onInsertFiles={() =>
//           loadPdfFiles(lastSelectedIndex !== null ? lastSelectedIndex + 1 : pages.length)
//         }
//         onInsertImage={handleInsertImage}
//         onRotateSelected={handleRotateSelected}
//         onDeleteSelected={handleDeleteSelected}
//         onAutoDeleteBlank={handleAutoDeleteBlank}
//         onAutoSort={handleAutoSort}
//         onOpenEditor={handleOpenEditorFromToolbar}
//         onSplit={handleSplitSelected}
//         onCompress={() => exportPdf(true)}
//         onExport={() => exportPdf(false)}
//         canUndo={canUndo}
//         canRedo={canRedo}
//         onUndo={handleUndo}
//         onRedo={handleRedo}
//         busy={busy}
//         theme={theme}
//         onToggleTheme={toggleTheme}
//       />

//       <div className="pdf-app__status">
//         <span>
//           Trạng thái: {status} | Tổng: {pages.length} trang | Đã chọn: {selectedIds.size} | Nghi trang trắng: {blankIdSet.size} | Chế độ: {isElectronApp() ? 'Electron' : 'Web'}
//         </span>
//         <button
//           type="button"
//           className="pdf-app__credit"
//           onClick={() => setAboutOpen(true)}
//           title="Thông tin tác giả & bản dựng"
//         >
//           {AUTHOR_CREDIT.badge}
//         </button>
//       </div>

//       {editingPage && (
//         <InlinePageEditor
//           page={editingPage}
//           pageIndex={editingIndex}
//           previewSrc={hiResSrc || editingPage.thumbnail}
//           canUndo={canUndo}
//           canRedo={canRedo}
//           onUndo={handleUndo}
//           onRedo={handleRedo}
//           onClose={() => setEditingPageId(null)}
//           onRotate={handleRotatePage}
//           onAddLayer={handleAddLayer}
//           onUpdateLayer={handleUpdateLayer}
//           onRemoveLayer={handleRemoveLayer}
//           onPickSignature={openImageSource}
//           theme={theme}
//         />
//       )}

//       <PageGrid
//         pages={pages}
//         selectedIds={selectedIds}
//         blankIdSet={blankIdSet}
//         editingPageId={editingPageId}
//         onSelectPage={handleSelectPage}
//         onPreviewPage={(id) => setPreviewPageId(id)}
//         onReorderMulti={handleReorderMulti}
//       />

//       {previewPageId && (
//         <PagePreviewModal
//           pages={pages}
//           pageId={previewPageId}
//           sourceBuffers={sourceBuffersRef.current}
//           onClose={() => setPreviewPageId(null)}
//           onSelectPageId={setPreviewPageId}
//           onRotatePage={handleRotatePage}
//           theme={theme}
//         />
//       )}

//       {aboutOpen && (
//         <div
//           className="qct-about-backdrop"
//           onClick={() => setAboutOpen(false)}
//           role="dialog"
//           aria-modal="true"
//         >
//           <div className="qct-about-popup" onClick={(e) => e.stopPropagation()}>
//             <div className="qct-about-popup__header">
//               <h3 className="qct-about-popup__title">Thông tin phần mềm</h3>
//               <span className="qct-about-popup__badge">{AUTHOR_CREDIT.code}</span>
//             </div>

//             <div className="qct-about-popup__body">
//               <div className="qct-about-popup__row">
//                 <strong>Tác giả</strong>
//                 <span>{AUTHOR_CREDIT.author}</span>
//               </div>
//               <div className="qct-about-popup__row">
//                 <strong>Nền tảng</strong>
//                 <span>Local-first PDF Studio (ReactJS + Electron + pdf-lib)</span>
//               </div>
//             </div>

//             <div className="qct-about-popup__footer">
//               <button
//                 type="button"
//                 className="qct-about-popup__close"
//                 onClick={() => setAboutOpen(false)}
//               >
//                 Đóng
//               </button>
//             </div>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }
import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { Globe, Monitor, CheckSquare } from 'lucide-react';
import Toolbar from './components/Toolbar';
import PageGrid from './components/PageGrid';
import InlinePageEditor from './components/InlinePageEditor';
import PagePreviewModal from './components/PagePreviewModal';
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
import { autoSortPages } from './services/autoSorter';
import {
  isElectronApp,
  openPdfSources,
  openImageSource,
  savePdfBytes,
  compressExternalWithGhostscript,
  readElectronFont,
} from './services/platform';
import './styles/App.scss';

const HISTORY_LIMIT = 30;
const AUTHOR_CREDIT = {
  author: 'Quách Công Thịnh',
  code: 'QCT-PDF-LOCAL-V1',
  badge: 'Crafted by Quách Công Thịnh · QCT-PDF v1.0',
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
  const [aboutOpen, setAboutOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const isElectron = isElectronApp();

  const [history, setHistory] = useState({ past: [], future: [] });
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const historyRef = useRef(history);
  historyRef.current = history;

  const hiResCacheRef = useRef(new Map());
  const sourceBuffersRef = useRef(new Map());
  const fontBuffersRef = useRef(new Map());

  const blankIdSet = useMemo(() => {
    const s = new Set();
    pages.forEach((p) => {
      if (isBlankPage(p, inkThreshold)) s.add(p.id);
    });
    return s;
  }, [pages, inkThreshold]);

  const editingIndex = useMemo(
    () => pages.findIndex((p) => p.id === editingPageId),
    [pages, editingPageId]
  );
  const editingPage = editingIndex >= 0 ? pages[editingIndex] : null;

  const commitPages = useCallback((updater, options = {}) => {
    const { recordHistory = true, statusText } = options;
    const prev = pagesRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (next === prev) return;

    if (recordHistory) {
      setHistory((h) => ({
        past: [...h.past.slice(-(HISTORY_LIMIT - 1)), prev],
        future: [],
      }));
    }

    pagesRef.current = next;
    setPages(next);
    if (statusText) setStatus(statusText);
  }, []);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (!past.length) return;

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
    setEditingPageId((currId) =>
      currId && !previous.some((p) => p.id === currId) ? null : currId
    );
    setStatus('Đã hoàn tác (Undo).');
  }, []);

  const handleRedo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (!future.length) return;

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
    setEditingPageId((currId) =>
      currId && !nextPages.some((p) => p.id === currId) ? null : currId
    );
    setStatus('Đã làm lại (Redo).');
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!editingPage) {
      setHiResSrc(null);
      return undefined;
    }

    const cached = hiResCacheRef.current.get(editingPage.id);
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
      hiResCacheRef.current.set(editingPage.id, src);
      setHiResSrc(src);
      return undefined;
    }

    setHiResSrc(editingPage.thumbnail);
    renderHighResPage(bytes, editingPage.pageIndex, 2.0)
      .then((dataUrl) => {
        if (cancelled) return;
        hiResCacheRef.current.set(editingPage.id, dataUrl);
        setHiResSrc(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setHiResSrc(editingPage.thumbnail);
      });

    return () => {
      cancelled = true;
    };
  }, [editingPage]);

  const loadPdfFiles = async (insertAtIndex = null) => {
    const files = await openPdfSources({ multiple: true });
    if (!files.length) return;

    setBusy(true);
    try {
      const addedPages = [];
      for (const f of files) {
        setStatus(`Đang đọc ${f.name}...`);
        const bytes = f.bytes;
        const sourceKey = `${f.name}_${Date.now()}_${Math.random()}`;
        sourceBuffersRef.current.set(sourceKey, bytes);

        const pdfDoc = await loadPdfDocument(bytes);
        for (let i = 0; i < pdfDoc.numPages; i++) {
          setStatus(`Phân tích ${f.name} (trang ${i + 1}/${pdfDoc.numPages})...`);
          const info = await analyzePdfPage(pdfDoc, i, 0.35);
          addedPages.push({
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
      }

      commitPages(
        (prev) => {
          if (insertAtIndex === null || insertAtIndex < 0) return [...prev, ...addedPages];
          const copy = [...prev];
          copy.splice(insertAtIndex, 0, ...addedPages);
          return copy;
        },
        { recordHistory: true, statusText: `Đã thêm ${addedPages.length} trang.` }
      );
    } catch (err) {
      alert(`Lỗi khi đọc PDF: ${err.message}`);
      setStatus('Có lỗi khi đọc file.');
    } finally {
      setBusy(false);
    }
  };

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

    commitPages(
      (prev) => {
        const copy = [...prev];
        copy.splice(insertIdx, 0, newPage);
        return copy;
      },
      { recordHistory: true, statusText: `Đã chèn ảnh ${img.name}` }
    );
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

      const hasExplicitAfter = arguments.length >= 5 && typeof insertAfter === 'boolean';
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
          selectedIds.has(p.id) ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p
        ),
      { recordHistory: true, statusText: 'Đã xoay trang đã chọn.' }
    );
  };

  const handleRotatePage = (pageId) => {
    commitPages(
      (prev) =>
        prev.map((p) =>
          p.id === pageId ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p
        ),
      { recordHistory: true, statusText: 'Đã xoay trang 90°.' }
    );
  };

  const handleDeleteSelected = () => {
    commitPages(
      (prev) => prev.filter((p) => !selectedIds.has(p.id)),
      { recordHistory: true, statusText: 'Đã xóa trang đã chọn.' }
    );
    if (selectedIds.has(editingPageId)) setEditingPageId(null);
    setSelectedIds(new Set());
    setLastSelectedIndex(null);
  };

  const handleAutoDeleteBlank = () => {
    const count = blankIdSet.size;
    commitPages(
      (prev) => prev.filter((p) => !blankIdSet.has(p.id)),
      { recordHistory: true, statusText: `Đã xóa tự động ${count} trang trắng.` }
    );
    if (blankIdSet.has(editingPageId)) setEditingPageId(null);
    setSelectedIds(new Set());
  };

  const handleAutoSort = (mode) => {
    commitPages(
      (prev) => autoSortPages(prev, mode),
      { recordHistory: true, statusText: `Đã sắp xếp tự động (${mode}).` }
    );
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
        { recordHistory: true, statusText: 'Đã thêm lớp chỉnh sửa.' }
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
        { recordHistory }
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
              ? { ...p, overlays: (p.overlays || []).filter((l) => l.id !== layerId) }
              : p
          ),
        { recordHistory: true, statusText: 'Đã xóa lớp chỉnh sửa.' }
      );
    },
    [commitPages]
  );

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
    if (!pagesRef.current.length) return;
    setBusy(true);
    try {
      const activeSourceKeys = new Set(pagesRef.current.map((p) => p.sourceKey));
      const originalTotalBytes = Array.from(activeSourceKeys).reduce(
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
          const firstKey = activeSourceKeys.values().next().value;
          const firstBuf = firstKey ? sourceBuffersRef.current.get(firstKey) : null;
          const hasEdits = pagesRef.current.some(
            (p) => (p.overlays?.length || 0) > 0 || ((p.rotation || 0) % 360) !== 0
          );
          if (!hasEdits && activeSourceKeys.size === 1 && firstBuf) {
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
        setStatus(`Đã lưu tại: ${saveRes.target} (${formatMb(finalBytes.byteLength)})`);
      } else {
        setStatus('Đã hủy lưu file.');
      }
    } catch (err) {
      alert(`Lỗi khi xuất PDF: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pdf-app">
      <Toolbar
        selectedCount={selectedIds.size}
        blankCount={blankIdSet.size}
        inkThreshold={inkThreshold}
        onInkThresholdChange={setInkThreshold}
        onOpenFiles={() => loadPdfFiles(null)}
        onInsertFiles={() =>
          loadPdfFiles(lastSelectedIndex !== null ? lastSelectedIndex + 1 : pages.length)
        }
        onInsertImage={handleInsertImage}
        onRotateSelected={handleRotateSelected}
        onDeleteSelected={handleDeleteSelected}
        onAutoDeleteBlank={handleAutoDeleteBlank}
        onAutoSort={handleAutoSort}
        onOpenEditor={handleOpenEditorFromToolbar}
        onSplit={handleSplitSelected}
        onCompress={() => exportPdf(true)}
        onExport={() => exportPdf(false)}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        busy={busy}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <div className="pdf-app__status">
        <div className="pdf-app__status-left">
          <span>Trạng thái: {status}</span>
          <span className="pdf-app__status-sep">|</span>
          <span>Tổng: {pages.length} trang</span>
          <span
            className={`pdf-status-pill ${selectedIds.size > 0 ? 'pdf-status-pill--selected' : ''
              }`}
          >
            <CheckSquare size={12} />
            Đã chọn: {selectedIds.size}
          </span>
          <span>Nghi trang trắng: {blankIdSet.size}</span>
          <span
            className={`runtime-badge ${isElectron ? 'runtime-badge--electron' : 'runtime-badge--web'
              }`}
            title={
              isElectron
                ? 'Đang chạy bản đóng gói Electron (có thể truy cập font & công cụ hệ thống)'
                : 'Đang chạy bản Web trên trình duyệt'
            }
          >
            {isElectron ? <Monitor size={12} /> : <Globe size={12} />}
            {isElectron ? 'Electron' : 'Web'}
          </span>
        </div>
        <button
          type="button"
          className="pdf-app__credit"
          onClick={() => setAboutOpen(true)}
          title="Thông tin tác giả & bản dựng"
        >
          {AUTHOR_CREDIT.badge}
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
          theme={theme}
        />
      )}

      <PageGrid
        pages={pages}
        selectedIds={selectedIds}
        blankIdSet={blankIdSet}
        editingPageId={editingPageId}
        onSelectPage={handleSelectPage}
        onPreviewPage={(id) => setPreviewPageId(id)}
        onReorderMulti={handleReorderMulti}
      />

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
              <span className="qct-about-popup__badge">{AUTHOR_CREDIT.code}</span>
            </div>

            <div className="qct-about-popup__body">
              <div className="qct-about-popup__row">
                <strong>Tác giả</strong>
                <span>{AUTHOR_CREDIT.author}</span>
              </div>
              <div className="qct-about-popup__row">
                <strong>Nền tảng</strong>
                <span>Local-first PDF Studio (ReactJS + Electron + pdf-lib)</span>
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
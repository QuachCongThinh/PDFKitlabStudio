import { useState, useCallback, useEffect } from 'react';

export function useInlineTextLayers(initialLayers = [], onChangeLayers) {
  const [layers, setLayers] = useState(initialLayers);
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [editingLayerId, setEditingLayerId] = useState(null);
  const [toolMode, setToolMode] = useState('pan'); // 'pan' | 'text' | 'redact' | 'signature'

  const [textStyle, setTextStyle] = useState({
    fontFamily: 'times', // 'times' | 'calibri' | 'arial'
    fontSize: 14,
    colorHex: '#0f172a',
    bold: false,
    watermark: false,
  });

  useEffect(() => {
    setLayers(Array.isArray(initialLayers) ? initialLayers : []);
    setSelectedLayerId(null);
    setEditingLayerId(null);
  }, [initialLayers]);

  const syncLayers = useCallback(
    (next) => {
      setLayers(next);
      onChangeLayers?.(next);
    },
    [onChangeLayers]
  );

  const createTextLayerAt = useCallback(
    (xPercent, yPercent) => {
      const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const clampedX = Math.max(0, Math.min(0.95, Number(xPercent) || 0.1));
      const clampedY = Math.max(0, Math.min(0.95, Number(yPercent) || 0.1));

      const newLayer = {
        id,
        type: 'text',
        text: '',
        xPercent: clampedX,
        yPercent: clampedY,
        fontFamily: textStyle.fontFamily,
        fontSize: Number(textStyle.fontSize) || 14,
        colorHex: textStyle.colorHex,
        bold: Boolean(textStyle.bold),
        watermark: Boolean(textStyle.watermark),
        opacity: textStyle.watermark ? 0.25 : 1,
        scaleX: 1,
        scaleY: 1,
      };

      const next = [...layers, newLayer];
      syncLayers(next);
      setSelectedLayerId(id);
      setEditingLayerId(id);
      return id;
    },
    [layers, syncLayers, textStyle]
  );

  const updateLayer = useCallback(
    (id, patch) => {
      const next = layers.map((l) => (l.id === id ? { ...l, ...patch } : l));
      syncLayers(next);
    },
    [layers, syncLayers]
  );

  const updateTextStyle = useCallback(
    (patch) => {
      setTextStyle((prev) => {
        const nextStyle = { ...prev, ...patch };
        if (selectedLayerId) {
          const nextLayers = layers.map((l) =>
            l.id === selectedLayerId && l.type === 'text'
              ? {
                  ...l,
                  ...patch,
                  opacity:
                    patch.watermark !== undefined
                      ? patch.watermark
                        ? 0.25
                        : 1
                      : l.opacity,
                }
              : l
          );
          syncLayers(nextLayers);
        }
        return nextStyle;
      });
    },
    [layers, selectedLayerId, syncLayers]
  );

  const commitOrRemoveEmptyLayer = useCallback(
    (id) => {
      const target = layers.find((l) => l.id === id);
      if (target && target.type === 'text' && !String(target.text || '').trim()) {
        const next = layers.filter((l) => l.id !== id);
        syncLayers(next);
        if (selectedLayerId === id) setSelectedLayerId(null);
      }
      setEditingLayerId((cur) => (cur === id ? null : cur));
    },
    [layers, selectedLayerId, syncLayers]
  );

  const deleteLayer = useCallback(
    (id) => {
      const next = layers.filter((l) => l.id !== id);
      syncLayers(next);
      if (selectedLayerId === id) setSelectedLayerId(null);
      if (editingLayerId === id) setEditingLayerId(null);
    },
    [layers, selectedLayerId, editingLayerId, syncLayers]
  );

  return {
    layers,
    setLayers: syncLayers,
    selectedLayerId,
    setSelectedLayerId,
    editingLayerId,
    setEditingLayerId,
    toolMode,
    setToolMode,
    textStyle,
    updateTextStyle,
    createTextLayerAt,
    updateLayer,
    commitOrRemoveEmptyLayer,
    deleteLayer,
  };
}
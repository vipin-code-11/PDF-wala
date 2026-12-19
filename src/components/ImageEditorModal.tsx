import React, { useEffect, useState } from 'react';
import { RotateCw, RotateCcw, X, Crop, Check } from 'lucide-react';
import { DEFAULT_EDITS, ImageEdits, ImageFilterMode, ImageItem } from '../types/models';
import { processImageWithEdits } from '../services/imageService';

interface ImageEditorModalProps {
  item: ImageItem | null;
  onClose: () => void;
  onSave: (id: string, edits: ImageEdits, processedDataUrl: string, width: number, height: number) => void;
}

const FILTERS: { id: ImageFilterMode; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'auto', label: 'Auto' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'bw', label: 'B&W' },
];

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({ item, onClose, onSave }) => {
  const [edits, setEdits] = useState<ImageEdits>(DEFAULT_EDITS);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cropMode, setCropMode] = useState(false);

  useEffect(() => {
    if (item) {
      setEdits({
        ...item.edits,
        crop: { ...item.edits.crop },
      });
      setPreviewUrl(item.processedDataUrl);
      setCropMode(false);
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setRendering(true);
      try {
        const res = await processImageWithEdits(item.originalDataUrl, edits, 1000, 0.85);
        if (active) setPreviewUrl(res.dataUrl);
      } catch {
        // Keep last preview
      } finally {
        if (active) setRendering(false);
      }
    }, 90);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [item, edits]);

  if (!item) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const full = await processImageWithEdits(item.originalDataUrl, edits, 2000, 0.9);
      onSave(item.id, edits, full.dataUrl, full.width, full.height);
    } finally {
      setSaving(false);
    }
  };

  const applyPresetCrop = (inset: number) => {
    setEdits((prev) => ({
      ...prev,
      crop: { x: inset, y: inset, w: 1 - inset * 2, h: 1 - inset * 2 },
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Image"
    >
      <div className="flex h-full max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl animate-modal-enter">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Image Editor
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {item.name} · Original image preserved
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEdits(DEFAULT_EDITS)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
              aria-label="Close editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* Preview Canvas */}
          <div className="relative flex min-h-[280px] lg:col-span-8 items-center justify-center bg-slate-100 dark:bg-slate-950 p-6 overflow-hidden">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`Preview of ${item.name}`}
                className={`max-h-[58vh] lg:max-h-[70vh] w-auto object-contain rounded-lg shadow-md transition-opacity ${
                  rendering ? 'opacity-75' : 'opacity-100'
                }`}
              />
            ) : null}
          </div>

          {/* Controls */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-5 overflow-y-auto space-y-6">
            {/* Quick Transform */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Transform
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setEdits((p) => ({ ...p, rotation: (p.rotation + 270) % 360 }))}
                  className="flex flex-col items-center justify-center gap-1.5 min-h-[56px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                  Left 90°
                </button>
                <button
                  type="button"
                  onClick={() => setEdits((p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))}
                  className="flex flex-col items-center justify-center gap-1.5 min-h-[56px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCw className="h-4 w-4" />
                  Right 90°
                </button>
                <button
                  type="button"
                  onClick={() => setCropMode((v) => !v)}
                  className={`flex flex-col items-center justify-center gap-1.5 min-h-[56px] rounded-xl border text-xs font-medium transition-colors ${
                    cropMode
                      ? 'border-red-600 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Crop className="h-4 w-4" />
                  Crop
                </button>
              </div>
            </div>

            {cropMode && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Crop bounds
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => applyPresetCrop(0)}
                      className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Full
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetCrop(0.05)}
                      className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Trim 5%
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetCrop(0.1)}
                      className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Trim 10%
                    </button>
                  </div>
                </div>
                <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <label className="block">
                    <span className="flex justify-between mb-1">
                      <span>Horizontal start</span>
                      <span className="tabular-nums font-mono">{Math.round(edits.crop.x * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={Math.round(edits.crop.x * 100)}
                      onChange={(e) => {
                        const nx = Number(e.target.value) / 100;
                        setEdits((p) => ({
                          ...p,
                          crop: { ...p.crop, x: nx, w: Math.min(p.crop.w, 1 - nx) },
                        }));
                      }}
                      className="w-full accent-red-600"
                    />
                  </label>
                  <label className="block">
                    <span className="flex justify-between mb-1">
                      <span>Width</span>
                      <span className="tabular-nums font-mono">{Math.round(edits.crop.w * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={25}
                      max={Math.round((1 - edits.crop.x) * 100)}
                      value={Math.round(edits.crop.w * 100)}
                      onChange={(e) => {
                        const nw = Number(e.target.value) / 100;
                        setEdits((p) => ({ ...p, crop: { ...p.crop, w: nw } }));
                      }}
                      className="w-full accent-red-600"
                    />
                  </label>
                  <label className="block">
                    <span className="flex justify-between mb-1">
                      <span>Vertical start</span>
                      <span className="tabular-nums font-mono">{Math.round(edits.crop.y * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={Math.round(edits.crop.y * 100)}
                      onChange={(e) => {
                        const ny = Number(e.target.value) / 100;
                        setEdits((p) => ({
                          ...p,
                          crop: { ...p.crop, y: ny, h: Math.min(p.crop.h, 1 - ny) },
                        }));
                      }}
                      className="w-full accent-red-600"
                    />
                  </label>
                  <label className="block">
                    <span className="flex justify-between mb-1">
                      <span>Height</span>
                      <span className="tabular-nums font-mono">{Math.round(edits.crop.h * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={25}
                      max={Math.round((1 - edits.crop.y) * 100)}
                      value={Math.round(edits.crop.h * 100)}
                      onChange={(e) => {
                        const nh = Number(e.target.value) / 100;
                        setEdits((p) => ({ ...p, crop: { ...p.crop, h: nh } }));
                      }}
                      className="w-full accent-red-600"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Filters */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Color Filter
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEdits((p) => ({ ...p, filter: f.id }))}
                    className={`min-h-[40px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                      edits.filter === f.id
                        ? 'border-red-600 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Adjustments */}
            <div className="space-y-4">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tone Adjustments
              </h4>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                <span className="flex justify-between mb-1.5">
                  <span>Brightness</span>
                  <span className="tabular-nums font-mono">{edits.brightness > 0 ? `+${edits.brightness}` : edits.brightness}</span>
                </span>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  value={edits.brightness}
                  onChange={(e) => setEdits((p) => ({ ...p, brightness: Number(e.target.value) }))}
                  className="w-full accent-red-600"
                />
              </label>

              <label className="block text-xs text-slate-600 dark:text-slate-400">
                <span className="flex justify-between mb-1.5">
                  <span>Contrast</span>
                  <span className="tabular-nums font-mono">{edits.contrast > 0 ? `+${edits.contrast}` : edits.contrast}</span>
                </span>
                <input
                  type="range"
                  min={-60}
                  max={80}
                  value={edits.contrast}
                  onChange={(e) => setEdits((p) => ({ ...p, contrast: Number(e.target.value) }))}
                  className="w-full accent-red-600"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-sm font-medium rounded-xl bg-slate-900 dark:bg-red-600 text-white hover:bg-slate-800 dark:hover:bg-red-700 disabled:opacity-60 transition-colors"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Applying...' : 'Apply Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

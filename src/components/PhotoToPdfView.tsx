import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileDown,
  Eye,
  Share2,
  CheckCircle2,
  Loader2,
  Lock,
  ArrowLeft,
} from 'lucide-react';
import {
  AppSettings,
  DEFAULT_EDITS,
  FitMode,
  ImageEdits,
  ImageItem,
  MarginSize,
  PageOrientation,
  PageSize,
  PdfFile,
} from '../types/models';
import { readFileAsDataUrl, processImageWithEdits } from '../services/imageService';
import { createPdfFromImages } from '../services/pdfService';
import { savePdfFile } from '../services/storageService';
import {
  buildDefaultFilename,
  formatBytes,
  generateId,
  sanitizeFilename,
  shareOrDownloadPdf,
  triggerDownload,
} from '../utils/formatters';
import { ImageEditorModal } from './ImageEditorModal';

interface PhotoToPdfViewProps {
  settings: AppSettings;
  onBack: () => void;
  onPdfCreated: (file: PdfFile, bytes: Uint8Array, openViewer: boolean) => void;
}

export const PhotoToPdfView: React.FC<PhotoToPdfViewProps> = ({
  settings,
  onBack,
  onPdfCreated,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [images, setImages] = useState<ImageItem[]>([]);
  const [editingItem, setEditingItem] = useState<ImageItem | null>(null);

  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Photos'));
  const [pageSize, setPageSize] = useState<PageSize>(settings.defaultPageSize);
  const [orientation, setOrientation] = useState<PageOrientation>(settings.defaultOrientation);
  const [margin, setMargin] = useState<MarginSize>(settings.defaultMargin);
  const [fit, setFit] = useState<FitMode>('contain');
  const [quality, setQuality] = useState<number>(settings.defaultQuality);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{ file: PdfFile; bytes: Uint8Array } | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const added: ImageItem[] = [];

    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const processed = await processImageWithEdits(dataUrl, DEFAULT_EDITS, 1800, 0.9);
        added.push({
          id: generateId(),
          name: file.name,
          originalDataUrl: dataUrl,
          processedDataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
          sizeBytes: file.size,
          edits: { ...DEFAULT_EDITS, crop: { ...DEFAULT_EDITS.crop } },
        });
      } catch {
        setError(`Could not read "${file.name}". Skipping invalid image.`);
      }
    }

    if (added.length > 0) {
      setImages((prev) => [...prev, ...added]);
      setCreatedResult(null);
    }
  };

  const rotateItem = async (id: string) => {
    const target = images.find((img) => img.id === id);
    if (!target) return;
    const nextEdits: ImageEdits = {
      ...target.edits,
      rotation: (target.edits.rotation + 90) % 360,
    };
    const res = await processImageWithEdits(target.originalDataUrl, nextEdits, 1800, 0.9);
    setImages((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, edits: nextEdits, processedDataUrl: res.dataUrl, width: res.width, height: res.height }
          : item
      )
    );
  };

  const moveItem = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setImages((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveEdits = (id: string, edits: ImageEdits, processedDataUrl: string, width: number, height: number) => {
    setImages((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, edits, processedDataUrl, width, height } : item
      )
    );
    setEditingItem(null);
  };

  const handleConvert = async () => {
    setError(null);
    if (images.length === 0) {
      setError('Add at least one image before creating a PDF.');
      return;
    }
    if (protect) {
      if (password.trim().length < 4) {
        setError('Password must be at least 4 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setConverting(true);
    setProgress(4);
    setStatusLabel('Preparing images...');

    try {
      const safeName = sanitizeFilename(filename, settings.filenamePrefix);
      const res = await createPdfFromImages({
        images: images.map((i) => i.processedDataUrl),
        pageSize,
        orientation,
        margin,
        fit,
        quality,
        password: protect ? password : undefined,
        onProgress: (p, label) => {
          setProgress(p);
          setStatusLabel(label);
        },
      });

      const saved = await savePdfFile({
        name: safeName,
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Photo to PDF',
        isEncrypted: protect,
        thumbnailDataUrl: res.thumbnailDataUrl,
      });

      setCreatedResult({ file: saved, bytes: res.bytes });
      setPassword('');
      setConfirmPassword('');
      onPdfCreated(saved, res.bytes, false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'PDF creation failed.');
    } finally {
      setConverting(false);
    }
  };

  if (createdResult) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="mt-5 text-xl font-bold text-slate-900 dark:text-slate-100">
            PDF saved
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {createdResult.file.name} · {createdResult.file.pageCount} page
            {createdResult.file.pageCount === 1 ? '' : 's'} · {formatBytes(createdResult.file.sizeBytes)}
            {createdResult.file.isEncrypted ? ' · Password protected' : ''}
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onPdfCreated(createdResult.file, createdResult.bytes, true)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-red-700 transition-colors"
            >
              <Eye className="h-4 w-4" />
              Open PDF
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(new Blob([createdResult.bytes.slice()], { type: 'application/pdf' }), createdResult.file.name)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <FileDown className="h-4 w-4" />
              Download
            </button>
            <button
              type="button"
              onClick={() => shareOrDownloadPdf(createdResult.bytes, createdResult.file.name)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={() => {
                setCreatedResult(null);
                setImages([]);
                setFilename(buildDefaultFilename(settings.filenamePrefix, 'Photos'));
              }}
              className="text-sm font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              Create another PDF
            </button>
            <button
              type="button"
              onClick={onBack}
              className="text-sm font-medium text-slate-600 dark:text-slate-400 hover:underline"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Photo to PDF</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <ImagePlus className="h-4 w-4" />
          Add Photos
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Pages Area */}
        <div className="lg:col-span-8 space-y-4">
          {images.length === 0 ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFiles(e.dataTransfer.files);
              }}
              className="flex w-full items-center gap-3.5 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3.5 text-left hover:border-red-500 dark:hover:border-red-500 transition-colors"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <ImagePlus className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Choose images
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Browse or drop JPG, PNG, or WebP files
                </p>
              </div>
            </button>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {images.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <div className="relative aspect-[3/4] bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-3">
                    <img
                      src={item.processedDataUrl}
                      alt={item.name}
                      className="max-h-full max-w-full object-contain rounded shadow-sm"
                    />
                    <span className="absolute top-2.5 left-2.5 rounded-md bg-slate-900/80 px-2 py-0.5 text-[11px] font-mono tabular-nums text-white">
                      {idx + 1}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {item.width} × {item.height} · {item.edits.filter}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                          title="Move earlier"
                          aria-label="Move page earlier"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => moveItem(idx, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                          title="Move later"
                          aria-label="Move page later"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => rotateItem(item.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          title="Rotate 90°"
                          aria-label="Rotate 90 degrees"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          title="Edit image"
                          aria-label="Edit image"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                          title="Remove"
                          aria-label="Remove page"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Settings Panel */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            PDF Settings
          </h2>

          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                File name
              </span>
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="Document name"
                className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Page size
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as PageSize)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none"
                >
                  <option value="A4">A4</option>
                  <option value="LETTER">Letter</option>
                  <option value="LEGAL">Legal</option>
                  <option value="FIT">Fit Image</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Orientation
                </span>
                <select
                  value={orientation}
                  disabled={pageSize === 'FIT'}
                  onChange={(e) => setOrientation(e.target.value as PageOrientation)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:border-red-500 focus:outline-none"
                >
                  <option value="auto">Auto</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Margin
                </span>
                <select
                  value={margin}
                  disabled={pageSize === 'FIT'}
                  onChange={(e) => setMargin(e.target.value as MarginSize)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:border-red-500 focus:outline-none"
                >
                  <option value="none">None</option>
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Image fit
                </span>
                <select
                  value={fit}
                  disabled={pageSize === 'FIT'}
                  onChange={(e) => setFit(e.target.value as FitMode)}
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:border-red-500 focus:outline-none"
                >
                  <option value="contain">Contain</option>
                  <option value="cover">Cover</option>
                  <option value="stretch">Stretch</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                <span>Compression quality</span>
                <span className="font-mono tabular-nums">{Math.round(quality * 100)}%</span>
              </span>
              <input
                type="range"
                min={40}
                max={95}
                step={5}
                value={Math.round(quality * 100)}
                onChange={(e) => setQuality(Number(e.target.value) / 100)}
                className="mt-2 w-full accent-red-600"
              />
            </label>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Lock className="h-3.5 w-3.5" />
                  Password protect PDF
                </span>
                <input
                  type="checkbox"
                  checked={protect}
                  onChange={(e) => setProtect(e.target.checked)}
                  className="h-4 w-4 accent-red-600 rounded"
                />
              </label>

              {protect && (
                <div className="space-y-2.5">
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Set password (min 4 chars)"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </div>

          {converting && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>{statusLabel}</span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={converting || images.length === 0}
            onClick={handleConvert}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-red-700 disabled:opacity-45 transition-colors"
          >
            {converting && <Loader2 className="h-4 w-4 animate-spin" />}
            {converting
              ? 'Creating PDF...'
              : `Create PDF${images.length > 0 ? ` (${images.length})` : ''}`}
          </button>
        </div>
      </div>

      <ImageEditorModal
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSave={handleSaveEdits}
      />
    </div>
  );
};

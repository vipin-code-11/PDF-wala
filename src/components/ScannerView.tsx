import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Upload,
  RotateCw,
  Trash2,
  Check,
  FileText,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { AppSettings, ImageFilterMode, PdfFile, Point2D, ScanPage } from '../types/models';
import {
  detectDocumentCorners,
  perspectiveWarpImage,
  readFileAsDataUrl,
} from '../services/imageService';
import { createPdfFromImages } from '../services/pdfService';
import { savePdfFile } from '../services/storageService';
import { buildDefaultFilename, generateId, sanitizeFilename } from '../utils/formatters';

interface ScannerViewProps {
  settings: AppSettings;
  onBack: () => void;
  onPdfCreated: (file: PdfFile, bytes: Uint8Array, openViewer: boolean) => void;
}

const FILTERS: { id: ImageFilterMode; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'auto', label: 'Enhance' },
  { id: 'grayscale', label: 'Gray' },
  { id: 'bw', label: 'B&W' },
];

export const ScannerView: React.FC<ScannerViewProps> = ({
  settings,
  onBack,
  onPdfCreated,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [editingDraft, setEditingDraft] = useState<{
    originalDataUrl: string;
    corners: [Point2D, Point2D, Point2D, Point2D];
    filter: ImageFilterMode;
    rotation: number;
  } | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Scan'));

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser. Import a photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setCameraError('Camera permission was denied or unavailable. You can import a document photo below.');
    }
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    await loadIntoCornerEditor(dataUrl);
  };

  const loadIntoCornerEditor = async (dataUrl: string) => {
    setProcessing(true);
    try {
      const detected = await detectDocumentCorners(dataUrl);
      setEditingDraft({
        originalDataUrl: dataUrl,
        corners: detected,
        filter: 'auto',
        rotation: 0,
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    await loadIntoCornerEditor(dataUrl);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCorner === null || !overlayRef.current || !editingDraft) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setEditingDraft((prev) => {
      if (!prev) return null;
      const corners = [...prev.corners] as [Point2D, Point2D, Point2D, Point2D];
      corners[draggingCorner] = { x: nx, y: ny };
      return { ...prev, corners };
    });
  };

  const confirmScannedPage = async () => {
    if (!editingDraft) return;
    setProcessing(true);
    try {
      const warped = await perspectiveWarpImage(
        editingDraft.originalDataUrl,
        editingDraft.corners,
        editingDraft.filter,
        0,
        0,
        editingDraft.rotation
      );
      setPages((prev) => [
        ...prev,
        {
          id: generateId(),
          originalDataUrl: editingDraft.originalDataUrl,
          warpedDataUrl: warped,
          processedDataUrl: warped,
          corners: editingDraft.corners,
          filter: editingDraft.filter,
          brightness: 0,
          contrast: 0,
          rotation: editingDraft.rotation,
        },
      ]);
      setEditingDraft(null);
    } finally {
      setProcessing(false);
    }
  };

  const exportPdf = async () => {
    if (pages.length === 0) return;
    setExporting(true);
    try {
      const res = await createPdfFromImages({
        images: pages.map((p) => p.processedDataUrl),
        pageSize: settings.defaultPageSize,
        orientation: 'auto',
        margin: 'small',
        fit: 'contain',
        quality: settings.defaultQuality,
      });
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Document Scanner',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      onPdfCreated(saved, res.bytes, true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onBack();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Document Scanner</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            Import Page
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          {cameraError}
        </div>
      )}

      {/* Active Corner Adjustment & Perspective Warp */}
      {editingDraft ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 flex flex-col items-center">
            <div
              ref={overlayRef}
              onPointerMove={handlePointerMove}
              onPointerUp={() => setDraggingCorner(null)}
              onPointerLeave={() => setDraggingCorner(null)}
              className="relative inline-block max-w-full select-none touch-none"
            >
              <img
                src={editingDraft.originalDataUrl}
                alt="Adjust document corners"
                className="block max-h-[60vh] w-auto rounded-lg"
                draggable={false}
              />
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <polygon
                  points={editingDraft.corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                  fill="rgba(220, 38, 38, 0.14)"
                  stroke="#ef4444"
                  strokeWidth="0.6"
                />
              </svg>
              {editingDraft.corners.map((pt, i) => (
                <button
                  key={i}
                  type="button"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDraggingCorner(i);
                  }}
                  style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full border-2 border-white bg-red-600 shadow-lg flex items-center justify-center text-[10px] font-bold text-white cursor-grab active:cursor-grabbing"
                  aria-label={`Corner handle ${i + 1}`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Drag corners 1–4 onto the edges of your document. Perspective will be straightened on save.
            </p>
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scan Settings
            </h2>

            <div>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 block mb-2">
                Enhancement filter
              </span>
              <div className="grid grid-cols-2 gap-2">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEditingDraft((p) => (p ? { ...p, filter: f.id } : null))}
                    className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors ${
                      editingDraft.filter === f.id
                        ? 'border-red-600 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setEditingDraft((p) => (p ? { ...p, rotation: (p.rotation + 90) % 360 } : null))
                }
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate ({editingDraft.rotation}°)
              </button>
              <button
                type="button"
                onClick={() =>
                  setEditingDraft((p) =>
                    p
                      ? {
                          ...p,
                          corners: [
                            { x: 0.02, y: 0.02 },
                            { x: 0.98, y: 0.02 },
                            { x: 0.98, y: 0.98 },
                            { x: 0.02, y: 0.98 },
                          ],
                        }
                      : null
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Full
              </button>
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                disabled={processing}
                onClick={confirmScannedPage}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-red-700 disabled:opacity-50"
              >
                {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {processing ? 'Straightening...' : 'Add Scanned Page'}
              </button>
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Discard Page
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Camera Preview / Launcher */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {cameraActive ? (
              <div className="relative bg-black aspect-[4/3]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-3 px-4">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900/80 text-white text-xs font-medium backdrop-blur-sm"
                  >
                    Stop Camera
                  </button>
                  <button
                    type="button"
                    onClick={captureFrame}
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-white border-4 border-red-600 shadow-xl active:scale-95 transition-transform"
                    aria-label="Capture document page"
                  >
                    <Camera className="h-5 w-5 text-slate-900" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Start a new scan
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Capture with camera or import a photo
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-red-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-red-700 transition-colors whitespace-nowrap"
                  >
                    <Camera className="h-3.5 w-3.5 shrink-0" />
                    Open Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    Choose Photo
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Scanned Pages Strip */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Scanned pages ({pages.length})
              </h2>
            </div>

            {pages.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                No pages scanned yet. Captured pages will appear here ready for PDF export.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2"
                    >
                      <img
                        src={p.processedDataUrl}
                        alt={`Scanned page ${idx + 1}`}
                        className="aspect-[3/4] w-full object-contain rounded"
                      />
                      <span className="absolute top-3 left-3 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-mono text-white">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPages((prev) => prev.filter((item) => item.id !== p.id))}
                        className="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-red-600 shadow hover:bg-white"
                        aria-label={`Remove page ${idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <label className="block pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Output filename
                  </span>
                  <input
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>

                <button
                  type="button"
                  disabled={exporting}
                  onClick={exportPdf}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-red-700 disabled:opacity-50"
                >
                  {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {exporting ? 'Exporting PDF...' : `Export Scan PDF (${pages.length})`}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

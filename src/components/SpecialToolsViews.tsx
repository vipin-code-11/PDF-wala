import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Loader2,
  Trash2,
  Download,
  Copy,
  FileText,
  Save,
  Check,
  PenTool,
  IdCard,
  UserSquare2,
  ScanText,
  X,
} from 'lucide-react';
import { AppSettings, OcrLanguage, PdfFile, SignatureItem } from '../types/models';
import { readFileAsDataUrl } from '../services/imageService';
import {
  createIdCardPdf,
  createPassportSheetPdf,
  createSearchablePdfFromOcr,
  destroyPdfDoc,
  embedSignatureInPdf,
  loadPdfDocument,
  renderPdfPageToDataUrl,
} from '../services/pdfService';
import {
  deleteSignature,
  getPdfBytes,
  listSignatures,
  savePdfFile,
  saveSignature,
} from '../services/storageService';
import { cancelActiveOcr, recognizeTextFromImage } from '../services/ocrService';
import { buildDefaultFilename, sanitizeFilename, triggerDownload } from '../utils/formatters';
import { ErrorBanner, ToolHeader } from './PdfUtilityViews';

interface SpecialCommonProps {
  libraryFiles: PdfFile[];
  settings: AppSettings;
  onBack: () => void;
  onPdfCreated: (file: PdfFile, bytes: Uint8Array, openViewer: boolean) => void;
  onToast: (msg: string) => void;
}

export const IdCardView: React.FC<SpecialCommonProps> = ({ settings, onBack, onPdfCreated }) => {
  const frontRef = useRef<HTMLInputElement | null>(null);
  const backRef = useRef<HTMLInputElement | null>(null);
  const [front, setFront] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const [label, setLabel] = useState('ID Card Copy');
  const [scale, setScale] = useState(1.0);
  const [guides, setGuides] = useState(true);
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'IDCard'));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportSheet = async () => {
    setError(null);
    if (!front && !back) {
      setError('Upload at least the front or back of your ID card.');
      return;
    }
    setWorking(true);
    try {
      const res = await createIdCardPdf({
        frontDataUrl: front,
        backDataUrl: back,
        cardLabel: label,
        showGuides: guides,
        cardScale: scale,
      });
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: 1,
        sourceTool: 'ID Card Scanner',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      onPdfCreated(saved, res.bytes, true);
    } catch {
      setError('Failed to generate ID card sheet.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="ID Card Scanner" subtitle="Place front and back sides on a single printable A4 sheet at true ISO card proportions." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {([
            { key: 'front', title: 'Front Side', value: front, ref: frontRef, onSet: setFront },
            { key: 'back', title: 'Back Side', value: back, ref: backRef, onSet: setBack },
          ] as const).map((slot) => (
            <div key={slot.key} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{slot.title}</h3>
                {slot.value && (
                  <button type="button" onClick={() => slot.onSet(null)} className="text-xs text-red-600 hover:underline">
                    Clear
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => slot.ref.current?.click()}
                className="flex aspect-[1.586/1] w-full items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden hover:border-red-500 transition-colors"
              >
                {slot.value ? (
                  <img src={slot.value} alt={slot.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="text-center p-4">
                    <IdCard className="mx-auto h-6 w-6 text-slate-400" />
                    <p className="mt-2 text-xs text-slate-500">Tap to capture or upload</p>
                  </div>
                )}
              </button>
              <input
                ref={slot.ref}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) slot.onSet(await readFileAsDataUrl(f));
                  e.target.value = '';
                }}
              />
            </div>
          ))}

          {/* Live A4 Sheet Preview */}
          <div className="sm:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-3">Printable A4 Preview</h3>
            <div className="mx-auto aspect-[210/297] w-full max-w-[260px] rounded border border-slate-300 bg-white p-4 shadow-sm flex flex-col items-center justify-center gap-4 relative">
              {label.trim() && (
                <span className="absolute top-3 left-3 text-[8px] text-slate-500 truncate max-w-[85%]">{label}</span>
              )}
              <div
                style={{ width: `${Math.min(92, 62 * scale)}%` }}
                className={`aspect-[1.586/1] flex items-center justify-center overflow-hidden bg-slate-50 ${guides ? 'border border-dashed border-slate-400' : ''}`}
              >
                {front ? <img src={front} alt="" className="h-full w-full object-cover" /> : <span className="text-[8px] text-slate-400">Front</span>}
              </div>
              <div
                style={{ width: `${Math.min(92, 62 * scale)}%` }}
                className={`aspect-[1.586/1] flex items-center justify-center overflow-hidden bg-slate-50 ${guides ? 'border border-dashed border-slate-400' : ''}`}
              >
                {back ? <img src={back} alt="" className="h-full w-full object-cover" /> : <span className="text-[8px] text-slate-400">Back</span>}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sheet Options</h2>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Header label (optional)</span>
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm" />
          </label>
          <label className="block">
            <span className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>Card scale (100% = actual ID-1 size)</span>
              <span className="font-mono tabular-nums">{Math.round(scale * 100)}%</span>
            </span>
            <input type="range" min={85} max={130} step={5} value={Math.round(scale * 100)} onChange={(e) => setScale(Number(e.target.value) / 100)} className="mt-2 w-full accent-red-600" />
          </label>
          <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Show dashed cut guides</span>
            <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} className="h-4 w-4 accent-red-600" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Output filename</span>
            <input type="text" value={filename} onChange={(e) => setFilename(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm" />
          </label>
          <button
            type="button"
            disabled={working || (!front && !back)}
            onClick={exportSheet}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {working ? 'Creating Sheet...' : 'Generate A4 PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};

const PASSPORT_PRESETS = [
  { id: 'in', label: 'India / EU (35 × 45 mm)', w: 35, h: 45 },
  { id: 'us', label: 'US Passport (51 × 51 mm)', w: 50.8, h: 50.8 },
  { id: 'visa', label: 'Square Visa (35 × 35 mm)', w: 35, h: 35 },
  { id: 'custom', label: 'Custom mm', w: 35, h: 45 },
];

export const PassportPhotoView: React.FC<SpecialCommonProps> = ({ settings, onBack, onPdfCreated }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [preset, setPreset] = useState('in');
  const [widthMm, setWidthMm] = useState(35);
  const [heightMm, setHeightMm] = useState(45);
  const [sheet, setSheet] = useState<'A4' | '4X6'>('4X6');
  const [copies, setCopies] = useState(6);
  const [showBorder, setShowBorder] = useState(true);
  const [spacingMm, setSpacingMm] = useState(4);
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Passport'));
  const [working, setWorking] = useState(false);

  const exportSheet = async () => {
    if (!photo) return;
    setWorking(true);
    try {
      const res = await createPassportSheetPdf({
        photoDataUrl: photo,
        photoWidthMm: Math.max(15, widthMm),
        photoHeightMm: Math.max(15, heightMm),
        sheet,
        copies,
        showBorder,
        spacingMm,
      });
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: 1,
        sourceTool: 'Passport Photo',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      onPdfCreated(saved, res.bytes, true);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="Passport Photo Maker" subtitle="Generate printable passport and visa photo sheets with exact millimeter sizing." onBack={onBack} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          {!photo ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex min-h-[280px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-red-500 transition-colors p-6 text-center"
            >
              <UserSquare2 className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Upload portrait photo</p>
              <p className="mt-1 text-xs text-slate-500">Use a clear front-facing photo against a light background.</p>
            </button>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Printable sheet preview ({sheet === 'A4' ? '210×297 mm' : '6×4 in'})
                </span>
                <button type="button" onClick={() => inputRef.current?.click()} className="text-xs font-medium text-red-600 hover:underline">
                  Replace photo
                </button>
              </div>
              <div
                className={`mx-auto rounded border border-slate-300 bg-white p-3 shadow-sm ${
                  sheet === 'A4' ? 'aspect-[210/297] max-w-[280px]' : 'aspect-[152.4/101.6] max-w-[420px]'
                }`}
              >
                <div className="flex flex-wrap gap-1.5 content-start">
                  {Array.from({ length: Math.min(copies, 24) }).map((_, i) => (
                    <div
                      key={i}
                      style={{
                        width: sheet === 'A4' ? `${Math.min(45, (widthMm / 190) * 100)}%` : `${Math.min(45, (widthMm / 132) * 100)}%`,
                        aspectRatio: `${widthMm} / ${heightMm}`,
                      }}
                      className={`overflow-hidden ${showBorder ? 'border border-slate-400' : ''}`}
                    >
                      <img src={photo} alt="" className="h-full w-full object-cover" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setPhoto(await readFileAsDataUrl(f));
              e.target.value = '';
            }}
          />
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dimensions & Sheet</h2>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Size standard</span>
            <select
              value={preset}
              onChange={(e) => {
                const id = e.target.value;
                setPreset(id);
                const found = PASSPORT_PRESETS.find((p) => p.id === id);
                if (found && id !== 'custom') {
                  setWidthMm(found.w);
                  setHeightMm(found.h);
                }
              }}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            >
              {PASSPORT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Width (mm)</span>
              <input type="number" min={15} max={90} step={0.5} value={widthMm} onChange={(e) => { setPreset('custom'); setWidthMm(Number(e.target.value)); }} className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-mono" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Height (mm)</span>
              <input type="number" min={15} max={90} step={0.5} value={heightMm} onChange={(e) => { setPreset('custom'); setHeightMm(Number(e.target.value)); }} className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-mono" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Paper size</span>
              <select value={sheet} onChange={(e) => setSheet(e.target.value as 'A4' | '4X6')} className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm">
                <option value="4X6">4 × 6 inch</option>
                <option value="A4">A4 Sheet</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Copies</span>
              <input type="number" min={1} max={30} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(30, Number(e.target.value))))} className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-mono" />
            </label>
          </div>
          <label className="block">
            <span className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400"><span>Gap spacing</span><span className="font-mono tabular-nums">{spacingMm} mm</span></span>
            <input type="range" min={1} max={10} value={spacingMm} onChange={(e) => setSpacingMm(Number(e.target.value))} className="mt-1.5 w-full accent-red-600" />
          </label>
          <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>Draw thin cut borders</span>
            <input type="checkbox" checked={showBorder} onChange={(e) => setShowBorder(e.target.checked)} className="h-4 w-4 accent-red-600" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Output filename</span>
            <input type="text" value={filename} onChange={(e) => setFilename(e.target.value)} className="mt-1.5 w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm" />
          </label>
          <button type="button" disabled={!photo || working} onClick={exportSheet} className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45">
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {working ? 'Building Sheet...' : 'Export Printable PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const SignatureToolView: React.FC<SpecialCommonProps> = ({
  libraryFiles,
  settings,
  onBack,
  onPdfCreated,
  onToast,
}) => {
  const padRef = useRef<HTMLCanvasElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [inkColor, setInkColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [sigLabel, setSigLabel] = useState('My Signature');
  const [savedSigs, setSavedSigs] = useState<SignatureItem[]>([]);
  const [selectedSigUrl, setSelectedSigUrl] = useState<string | null>(null);

  // Place on PDF state
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfName, setPdfName] = useState('');
  const [pagePreview, setPagePreview] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [pageNumber, setPageNumber] = useState(1);
  const [sigPos, setSigPos] = useState({ x: 0.58, y: 0.78, width: 0.28 });
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listSignatures().then(setSavedSigs);
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStroke(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !padRef.current) return;
    const ctx = padRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    setDrawing(false);
  };

  const clearPad = () => {
    const canvas = padRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const saveCurrentSig = async () => {
    if (!padRef.current || !hasStroke) return;
    const dataUrl = padRef.current.toDataURL('image/png');
    const saved = await saveSignature(sigLabel, dataUrl, inkColor);
    setSavedSigs((prev) => [saved, ...prev]);
    setSelectedSigUrl(saved.dataUrl);
    onToast('Signature saved.');
  };

  const exportTransparentPng = () => {
    if (!padRef.current || !hasStroke) return;
    padRef.current.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${sigLabel.replace(/\s+/g, '_') || 'signature'}.png`);
    }, 'image/png');
  };

  const loadTargetPdf = async (name: string, bytes: Uint8Array, targetPage = 1) => {
    setError(null);
    try {
      const doc = await loadPdfDocument(bytes);
      setPdfBytes(bytes);
      setPdfName(name);
      setPageCount(doc.numPages);
      const clamped = Math.max(1, Math.min(doc.numPages, targetPage));
      setPageNumber(clamped);
      const rendered = await renderPdfPageToDataUrl(doc, clamped, 1.3, 0.85);
      setPagePreview(rendered.dataUrl);
      await destroyPdfDoc(doc);
    } catch {
      setError('Unable to open this PDF for signing (encrypted or corrupted PDFs cannot be stamped directly).');
    }
  };

  const applySignatureToPdf = async () => {
    const sigUrl = selectedSigUrl || (hasStroke && padRef.current ? padRef.current.toDataURL('image/png') : null);
    if (!pdfBytes || !sigUrl) {
      setError('Select a PDF and draw or choose a signature first.');
      return;
    }
    setSigning(true);
    setError(null);
    try {
      const res = await embedSignatureInPdf({
        pdfBytes,
        signatureDataUrl: sigUrl,
        pageNumber,
        normX: sigPos.x,
        normY: sigPos.y,
        normWidth: sigPos.width,
      });
      const outName = sanitizeFilename(`${pdfName.replace(/\.pdf$/i, '')}_Signed`, settings.filenamePrefix);
      const saved = await savePdfFile({
        name: outName,
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Signature Tool',
        thumbnailDataUrl: pagePreview ?? undefined,
      });
      onPdfCreated(saved, res.bytes, true);
    } catch {
      setError('Failed to embed signature onto the PDF.');
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="Signature Tool" subtitle="Draw a visual signature, save it locally as a transparent PNG, or place it on any PDF page." onBack={onBack} />

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
        Important disclosure: This tool places a visual drawn signature image onto PDF pages. It does not create cryptographic digital signatures or X.509 certificates.
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Pad + Saved */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Draw signature</h2>
              <div className="flex items-center gap-2">
                {['#0F172A', '#1D4ED8', '#B91C1C'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setInkColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full border-2 ${inkColor === c ? 'border-slate-400 scale-110' : 'border-transparent'}`}
                    aria-label={`Ink color ${c}`}
                  />
                ))}
                <button type="button" onClick={clearPad} className="ml-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  Clear
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white overflow-hidden">
              <canvas
                ref={padRef}
                width={640}
                height={240}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerCancel={endDraw}
                className="w-full h-44 touch-none cursor-crosshair block"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input
                type="text"
                value={sigLabel}
                onChange={(e) => setSigLabel(e.target.value)}
                placeholder="Signature label"
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Stroke</span>
                <input type="range" min={1} max={8} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="flex-1 accent-red-600" />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!hasStroke}
                onClick={saveCurrentSig}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-red-600 text-white text-xs font-medium disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                Save Locally
              </button>
              <button
                type="button"
                disabled={!hasStroke}
                onClick={exportTransparentPng}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export PNG
              </button>
            </div>
          </div>

          {savedSigs.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Saved signatures</h3>
              <div className="grid grid-cols-2 gap-3">
                {savedSigs.map((s) => (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                      selectedSigUrl === s.dataUrl
                        ? 'border-red-600 bg-red-50/50 dark:bg-red-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                    onClick={() => setSelectedSigUrl(s.dataUrl)}
                  >
                    <div className="bg-white rounded h-16 flex items-center justify-center p-1">
                      <img src={s.dataUrl} alt={s.label} className="max-h-full max-w-full object-contain" />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-xs font-medium truncate text-slate-700 dark:text-slate-300">{s.label}</span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteSignature(s.id);
                          setSavedSigs((prev) => prev.filter((x) => x.id !== s.id));
                          if (selectedSigUrl === s.dataUrl) setSelectedSigUrl(null);
                        }}
                        className="text-slate-400 hover:text-red-600"
                        aria-label="Delete signature"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Insert into PDF */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Insert onto PDF</h2>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              <Upload className="h-3.5 w-3.5" />
              {pdfBytes ? 'Change PDF' : 'Choose PDF'}
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await loadTargetPdf(f.name, new Uint8Array(await f.arrayBuffer()));
                e.target.value = '';
              }}
            />
          </div>

          {!pdfBytes && libraryFiles.filter((f) => !f.isEncrypted).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {libraryFiles.filter((f) => !f.isEncrypted).slice(0, 5).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={async () => {
                    const bytes = await getPdfBytes(f.id);
                    if (bytes) await loadTargetPdf(f.name, bytes);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs truncate max-w-[180px]"
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}

          {pagePreview ? (
            <>
              <div className="relative mx-auto max-w-sm rounded border border-slate-300 bg-white overflow-hidden select-none">
                <img src={pagePreview} alt="PDF page preview" className="w-full block" />
                {(selectedSigUrl || hasStroke) && (
                  <img
                    src={selectedSigUrl || padRef.current?.toDataURL('image/png') || ''}
                    alt="Signature placement"
                    style={{
                      left: `${sigPos.x * 100}%`,
                      top: `${sigPos.y * 100}%`,
                      width: `${sigPos.width * 100}%`,
                    }}
                    className="pointer-events-none absolute border border-dashed border-red-500 bg-white/40"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400">
                <label className="block">
                  <span className="flex justify-between"><span>Horizontal (X)</span><span className="font-mono">{Math.round(sigPos.x * 100)}%</span></span>
                  <input type="range" min={0} max={85} value={Math.round(sigPos.x * 100)} onChange={(e) => setSigPos((p) => ({ ...p, x: Number(e.target.value) / 100 }))} className="w-full accent-red-600" />
                </label>
                <label className="block">
                  <span className="flex justify-between"><span>Vertical (Y)</span><span className="font-mono">{Math.round(sigPos.y * 100)}%</span></span>
                  <input type="range" min={0} max={90} value={Math.round(sigPos.y * 100)} onChange={(e) => setSigPos((p) => ({ ...p, y: Number(e.target.value) / 100 }))} className="w-full accent-red-600" />
                </label>
                <label className="block">
                  <span className="flex justify-between"><span>Size</span><span className="font-mono">{Math.round(sigPos.width * 100)}%</span></span>
                  <input type="range" min={12} max={55} value={Math.round(sigPos.width * 100)} onChange={(e) => setSigPos((p) => ({ ...p, width: Number(e.target.value) / 100 }))} className="w-full accent-red-600" />
                </label>
                <label className="block">
                  <span className="flex justify-between"><span>Page</span><span className="font-mono">{pageNumber}/{pageCount}</span></span>
                  <input type="range" min={1} max={Math.max(1, pageCount)} value={pageNumber} onChange={(e) => loadTargetPdf(pdfName, pdfBytes!, Number(e.target.value))} className="w-full accent-red-600" />
                </label>
              </div>

              <button
                type="button"
                disabled={signing || (!selectedSigUrl && !hasStroke)}
                onClick={applySignatureToPdf}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
              >
                {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenTool className="h-4 w-4" />}
                {signing ? 'Signing PDF...' : 'Apply Signature & Save PDF'}
              </button>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-xs text-slate-500">
              Select a PDF above to position and embed your signature.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const OcrView: React.FC<SpecialCommonProps> = ({ settings, onBack, onPdfCreated, onToast }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<OcrLanguage>(settings.defaultOcrLanguage);
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setText('');
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await loadPdfDocument(bytes);
        const page = await renderPdfPageToDataUrl(doc, 1, 2.0, 0.9);
        await destroyPdfDoc(doc);
        setImageUrl(page.dataUrl);
      } catch {
        setError('Could not render PDF page for OCR.');
      }
      return;
    }
    setImageUrl(await readFileAsDataUrl(file));
  };

  const runOcr = async () => {
    if (!imageUrl) return;
    setError(null);
    setRunning(true);
    setProgress(4);
    try {
      const output = await recognizeTextFromImage({
        imageDataUrl: imageUrl,
        language,
        onProgress: (p, s) => {
          setProgress(p);
          setStatus(s);
        },
      });
      setText(output || '(No readable text detected)');
    } catch {
      setError('OCR could not complete. Note: first use downloads the selected Tesseract language model locally.');
    } finally {
      setRunning(false);
    }
  };

  const copyText = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    onToast('Recognized text copied to clipboard.');
    setTimeout(() => setCopied(false), 1800);
  };

  const exportTxt = () => {
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${buildDefaultFilename(settings.filenamePrefix, 'OCR')}.txt`);
  };

  const exportSearchablePdf = async () => {
    if (!imageUrl || !text) return;
    const res = await createSearchablePdfFromOcr({ imageDataUrl: imageUrl, text });
    const saved = await savePdfFile({
      name: sanitizeFilename(buildDefaultFilename(settings.filenamePrefix, 'SearchableOCR')),
      bytes: res.bytes,
      pageCount: 1,
      sourceTool: 'OCR',
      thumbnailDataUrl: imageUrl,
    });
    onPdfCreated(saved, res.bytes, true);
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="OCR Text Recognition" subtitle="Extract English and Hindi (Devanagari) text locally from images or PDF pages." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as OcrLanguage)}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-medium"
            >
              <option value="eng">English</option>
              <option value="hin">Hindi (Devanagari)</option>
              <option value="eng+hin">English + Hindi</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden hover:border-red-500 transition-colors p-4"
          >
            {imageUrl ? (
              <img src={imageUrl} alt="OCR source" className="max-h-[280px] w-auto object-contain rounded" />
            ) : (
              <div className="text-center">
                <ScanText className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">Select image or PDF</p>
                <p className="mt-1 text-xs text-slate-500">First OCR run caches the language file locally in your browser.</p>
              </div>
            )}
          </button>
          <input ref={inputRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />

          {running ? (
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-slate-500">
                <span>{status}</span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-red-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <button
                type="button"
                onClick={() => cancelActiveOcr()}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!imageUrl}
              onClick={runOcr}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
            >
              <ScanText className="h-4 w-4" />
              Recognize Text
            </button>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recognized Text</h2>
            <div className="flex items-center gap-2">
              <button type="button" disabled={!text} onClick={copyText} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40">
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" disabled={!text} onClick={exportTxt} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40">
                <Download className="h-3.5 w-3.5" />
                TXT
              </button>
              <button type="button" disabled={!text || !imageUrl} onClick={exportSearchablePdf} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-red-600 text-white text-xs font-medium disabled:opacity-40">
                <FileText className="h-3.5 w-3.5" />
                Searchable PDF
              </button>
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={14}
            placeholder="Recognized text will appear here. You can edit it before copying or exporting to TXT / searchable PDF."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};

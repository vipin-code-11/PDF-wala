import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Trash2,
  Upload,
  Loader2,
  Lock,
  CheckCircle2,
  FileText,
  Scissors,
  Minimize2,
  Combine,
} from 'lucide-react';
import { AppSettings, PdfFile } from '../types/models';
import { getPdfBytes, savePdfFile } from '../services/storageService';
import {
  compressPdf,
  loadPdfDocument,
  mergePdfs,
  protectExistingPdf,
  renderPdfThumbnail,
  splitPdf,
} from '../services/pdfService';
import {
  buildDefaultFilename,
  formatBytes,
  generateId,
  parsePageRange,
  sanitizeFilename,
} from '../utils/formatters';

interface UtilityCommonProps {
  libraryFiles: PdfFile[];
  settings: AppSettings;
  onBack: () => void;
  onPdfCreated: (file: PdfFile, bytes: Uint8Array, openViewer: boolean) => void;
}

interface QueuedPdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  sizeBytes: number;
  pageCount: number;
}

export const MergePdfView: React.FC<UtilityCommonProps> = ({
  libraryFiles,
  settings,
  onBack,
  onPdfCreated,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [queue, setQueue] = useState<QueuedPdf[]>([]);
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Merged'));
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  const addFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    setError(null);
    const items: QueuedPdf[] = [];
    for (const file of Array.from(fileList)) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const info = await renderPdfThumbnail(bytes);
        if (info.isEncrypted) {
          setError(`"${file.name}" is password protected and cannot be merged directly.`);
          continue;
        }
        items.push({ id: generateId(), name: file.name, bytes, sizeBytes: bytes.byteLength, pageCount: info.pageCount });
      } catch {
        setError(`Could not read "${file.name}".`);
      }
    }
    setQueue((prev) => [...prev, ...items]);
  };

  const addFromLibrary = async (file: PdfFile) => {
    if (file.isEncrypted) {
      setError(`"${file.name}" is password protected and cannot be merged directly.`);
      return;
    }
    const bytes = await getPdfBytes(file.id);
    if (!bytes) return;
    setQueue((prev) => [
      ...prev,
      { id: generateId(), name: file.name, bytes, sizeBytes: file.sizeBytes, pageCount: file.pageCount },
    ]);
  };

  const move = (idx: number, delta: number) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= queue.length) return;
    setQueue((prev) => {
      const next = [...prev];
      const [m] = next.splice(idx, 1);
      next.splice(nextIdx, 0, m);
      return next;
    });
  };

  const handleMerge = async () => {
    setError(null);
    if (queue.length < 2) {
      setError('Add at least two PDF files to merge.');
      return;
    }
    setWorking(true);
    try {
      const res = await mergePdfs(queue.map((q) => q.bytes), (_p, label) => setStatus(label));
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Merge PDF',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      onPdfCreated(saved, res.bytes, true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Merge failed.');
    } finally {
      setWorking(false);
    }
  };

  const unencryptedLibrary = libraryFiles.filter((f) => !f.isEncrypted);

  return (
    <div className="space-y-6">
      <ToolHeader title="Merge PDF" subtitle="Combine multiple PDFs in any order while preserving all pages." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" />
              Add PDF Files
            </button>
            <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          </div>

          {queue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
              <Combine className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                Select two or more PDFs to combine
              </p>
              <p className="mt-1 text-xs text-slate-500">Upload from your device or tap files from your library below.</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {queue.map((item, idx) => (
                <div key={item.id} className="flex items-center gap-3 p-3.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{item.pageCount} pages · {formatBytes(item.sizeBytes)}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" disabled={idx === 0} onClick={() => move(idx, -1)} className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35" aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={idx === queue.length - 1} onClick={() => move(idx, 1)} className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35" aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setQueue((p) => p.filter((x) => x.id !== item.id))} className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-red-600" aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {unencryptedLibrary.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">Quick add from Library</h3>
              <div className="flex flex-wrap gap-2">
                {unencryptedLibrary.slice(0, 8).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => addFromLibrary(f)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-red-500"
                  >
                    <FileText className="h-3.5 w-3.5 text-red-600" />
                    <span className="truncate max-w-[180px]">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Output</h2>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Merged filename</span>
            <input type="text" value={filename} onChange={(e) => setFilename(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm" />
          </label>
          <p className="text-xs text-slate-500 tabular-nums">
            Total: {queue.length} files · {queue.reduce((s, q) => s + q.pageCount, 0)} pages
          </p>
          <button
            type="button"
            disabled={working || queue.length < 2}
            onClick={handleMerge}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Combine className="h-4 w-4" />}
            {working ? status || 'Merging...' : 'Merge & Save PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const SplitPdfView: React.FC<UtilityCommonProps> = ({
  libraryFiles,
  settings,
  onBack,
  onPdfCreated,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [source, setSource] = useState<QueuedPdf | null>(null);
  const [rangeText, setRangeText] = useState('1');
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Extract'));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSource = async (name: string, bytes: Uint8Array) => {
    setError(null);
    try {
      const info = await renderPdfThumbnail(bytes);
      if (info.isEncrypted) {
        setError('Password-protected PDFs cannot be split directly. Unlock first.');
        return;
      }
      setSource({ id: generateId(), name, bytes, sizeBytes: bytes.byteLength, pageCount: info.pageCount });
      setRangeText(info.pageCount > 1 ? `1-${Math.min(2, info.pageCount)}` : '1');
    } catch {
      setError('Could not read the selected PDF.');
    }
  };

  const handleExtract = async () => {
    setError(null);
    if (!source) return;
    const parsed = parsePageRange(rangeText, source.pageCount);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setWorking(true);
    try {
      const res = await splitPdf(source.bytes, parsed.pages);
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Split PDF',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      onPdfCreated(saved, res.bytes, true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Split failed.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="Split & Extract" subtitle="Extract specific pages or page ranges into a new PDF file." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <SourcePickerCard
        source={source}
        libraryFiles={libraryFiles.filter((f) => !f.isEncrypted)}
        inputRef={inputRef}
        onUpload={async (file) => {
          if (file) await loadSource(file.name, new Uint8Array(await file.arrayBuffer()));
        }}
        onPickLibrary={async (f) => {
          const bytes = await getPdfBytes(f.id);
          if (bytes) await loadSource(f.name, bytes);
        }}
      />

      {source && (
        <div className="max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{source.name}</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">{source.pageCount} pages</span>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Page range (e.g., 1-3, 5, 7)
            </span>
            <input
              type="text"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              placeholder="1-3, 5"
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm font-mono"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Output filename</span>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm"
            />
          </label>

          <button
            type="button"
            disabled={working}
            onClick={handleExtract}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}
            {working ? 'Extracting...' : 'Extract Pages & Save'}
          </button>
        </div>
      )}
    </div>
  );
};

export const CompressPdfView: React.FC<UtilityCommonProps> = ({
  libraryFiles,
  settings,
  onBack,
  onPdfCreated,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [source, setSource] = useState<QueuedPdf | null>(null);
  const [preset, setPreset] = useState<'low' | 'balanced' | 'strong'>('balanced');
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Compressed'));
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ before: number; after: number; pct: number; file: PdfFile; bytes: Uint8Array } | null>(null);

  const PRESETS = {
    low: { label: 'High Quality', desc: '1.6× scale · 82% JPEG', scale: 1.6, q: 0.82 },
    balanced: { label: 'Balanced', desc: '1.25× scale · 65% JPEG', scale: 1.25, q: 0.65 },
    strong: { label: 'Smallest File', desc: '0.95× scale · 45% JPEG', scale: 0.95, q: 0.45 },
  };

  const loadSource = async (name: string, bytes: Uint8Array) => {
    setError(null);
    setSummary(null);
    try {
      const info = await renderPdfThumbnail(bytes);
      if (info.isEncrypted) {
        setError('Encrypted PDFs cannot be compressed directly.');
        return;
      }
      setSource({ id: generateId(), name, bytes, sizeBytes: bytes.byteLength, pageCount: info.pageCount });
    } catch {
      setError('Could not analyze this PDF file.');
    }
  };

  const handleCompress = async () => {
    if (!source) return;
    setError(null);
    setWorking(true);
    setProgress(5);
    try {
      const cfg = PRESETS[preset];
      const res = await compressPdf(source.bytes, cfg.scale, cfg.q, (p, label) => {
        setProgress(p);
        setStatus(label);
      });
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Compress PDF',
        thumbnailDataUrl: res.thumbnailDataUrl,
      });
      setSummary({
        before: res.originalSize,
        after: res.compressedSize,
        pct: res.reductionPercent,
        file: saved,
        bytes: res.bytes,
      });
      onPdfCreated(saved, res.bytes, false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="Compress PDF" subtitle="Downsample page images locally and compare exact before and after file sizes." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <SourcePickerCard
        source={source}
        libraryFiles={libraryFiles.filter((f) => !f.isEncrypted)}
        inputRef={inputRef}
        onUpload={async (file) => {
          if (file) await loadSource(file.name, new Uint8Array(await file.arrayBuffer()));
        }}
        onPickLibrary={async (f) => {
          const bytes = await getPdfBytes(f.id);
          if (bytes) await loadSource(f.name, bytes);
        }}
      />

      {source && !summary && (
        <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{source.name}</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
              {source.pageCount} pages · {formatBytes(source.sizeBytes)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  preset === key
                    ? 'border-red-600 bg-red-50 dark:bg-red-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{PRESETS[key].label}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">{PRESETS[key].desc}</p>
              </button>
            ))}
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Output filename</span>
            <input type="text" value={filename} onChange={(e) => setFilename(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm" />
          </label>

          {working && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-500"><span>{status}</span><span className="font-mono tabular-nums">{progress}%</span></div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-red-600 transition-all" style={{ width: `${progress}%` }} /></div>
            </div>
          )}

          <button
            type="button"
            disabled={working}
            onClick={handleCompress}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Minimize2 className="h-4 w-4" />}
            {working ? 'Compressing...' : 'Compress & Save PDF'}
          </button>
        </div>
      )}

      {summary && (
        <div className="max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Compression complete</h3>
              <p className="text-xs text-slate-500">{summary.file.name}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 border-y border-slate-100 dark:border-slate-800 py-4 text-center">
            <div>
              <p className="text-xs text-slate-500">Before</p>
              <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatBytes(summary.before)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">After</p>
              <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatBytes(summary.after)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Change</p>
              <p className={`mt-1 text-base font-bold font-mono tabular-nums ${summary.pct > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
                {summary.pct > 0 ? `-${summary.pct}%` : `${Math.abs(summary.pct)}% larger`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onPdfCreated(summary.file, summary.bytes, true)}
            className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold"
          >
            Open Compressed PDF
          </button>
        </div>
      )}
    </div>
  );
};

export const ProtectPdfView: React.FC<UtilityCommonProps> = ({
  libraryFiles,
  settings,
  onBack,
  onPdfCreated,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [source, setSource] = useState<QueuedPdf | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [needsCurrentPassword, setNeedsCurrentPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [filename, setFilename] = useState(() => buildDefaultFilename(settings.filenamePrefix, 'Protected'));
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadSource = async (name: string, bytes: Uint8Array) => {
    setError(null);
    setNeedsCurrentPassword(false);
    try {
      const info = await renderPdfThumbnail(bytes);
      setNeedsCurrentPassword(info.isEncrypted);
      setSource({ id: generateId(), name, bytes, sizeBytes: bytes.byteLength, pageCount: info.pageCount });
    } catch {
      setError('Could not read the selected PDF.');
    }
  };

  const handleProtect = async () => {
    setError(null);
    if (!source) return;
    if (password.trim().length < 4) {
      setError('Choose a password with at least 4 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setWorking(true);
    try {
      if (needsCurrentPassword) {
        await loadPdfDocument(source.bytes, currentPassword);
      }
      const res = await protectExistingPdf(
        source.bytes,
        password,
        needsCurrentPassword ? currentPassword : undefined,
        (_p, label) => setStatus(label)
      );
      const saved = await savePdfFile({
        name: sanitizeFilename(filename, settings.filenamePrefix),
        bytes: res.bytes,
        pageCount: res.pageCount,
        sourceTool: 'Password Protect',
        isEncrypted: true,
      });
      setPassword('');
      setConfirm('');
      setCurrentPassword('');
      onPdfCreated(saved, res.bytes, true);
    } catch (err: unknown) {
      const msg = (err as { name?: string })?.name === 'PasswordException'
        ? 'Current password is incorrect.'
        : err instanceof Error ? err.message : 'Encryption failed.';
      setError(msg);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader title="Password Protect" subtitle="Encrypt a PDF locally using standard PDF encryption. Passwords are never saved." onBack={onBack} />
      {error && <ErrorBanner message={error} />}

      <SourcePickerCard
        source={source}
        libraryFiles={libraryFiles}
        inputRef={inputRef}
        onUpload={async (file) => {
          if (file) await loadSource(file.name, new Uint8Array(await file.arrayBuffer()));
        }}
        onPickLibrary={async (f) => {
          const bytes = await getPdfBytes(f.id);
          if (bytes) await loadSource(f.name, bytes);
        }}
      />

      {source && (
        <div className="max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{source.name}</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">{formatBytes(source.sizeBytes)}</span>
          </div>

          {needsCurrentPassword && (
            <label className="block">
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Current password (to unlock first)</span>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm" />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">New password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 4 characters" className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm" />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Confirm password</span>
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter password" className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm" />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Output filename</span>
            <input type="text" value={filename} onChange={(e) => setFilename(e.target.value)} className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm" />
          </label>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Note: Keep your password safe. PDF wala never stores passwords anywhere on disk.
          </p>

          <button
            type="button"
            disabled={working}
            onClick={handleProtect}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-semibold disabled:opacity-45"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            {working ? status || 'Encrypting...' : 'Encrypt & Save PDF'}
          </button>
        </div>
      )}
    </div>
  );
};

export const ToolHeader: React.FC<{ title: string; subtitle: string; onBack: () => void }> = ({
  title,
  subtitle,
  onBack,
}) => (
  <div className="flex items-center gap-3">
    <button
      type="button"
      onClick={onBack}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      aria-label="Back"
    >
      <ArrowLeft className="h-4 w-4" />
    </button>
    <div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h1>
      <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
    </div>
  </div>
);

export const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
    {message}
  </div>
);

const SourcePickerCard: React.FC<{
  source: QueuedPdf | null;
  libraryFiles: PdfFile[];
  inputRef: React.RefObject<HTMLInputElement | null>;
  onUpload: (file: File | undefined) => void;
  onPickLibrary: (file: PdfFile) => void;
}> = ({ source, libraryFiles, inputRef, onUpload, onPickLibrary }) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <Upload className="h-4 w-4" />
        {source ? 'Change PDF' : 'Choose PDF from Device'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          onUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
    {!source && libraryFiles.length > 0 && (
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500">Or pick from Library</p>
        <div className="flex flex-wrap gap-2">
          {libraryFiles.slice(0, 8).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onPickLibrary(f)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-red-500"
            >
              <FileText className="h-3.5 w-3.5 text-red-600" />
              <span className="truncate max-w-[180px]">{f.name}</span>
            </button>
          ))}
        </div>
      </div>
    )}
  </div>
);

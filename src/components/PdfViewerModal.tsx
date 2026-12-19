import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Download,
  Share2,
  Lock,
  Loader2,
  Maximize2,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfFile } from '../types/models';
import { destroyPdfDoc, loadPdfDocument } from '../services/pdfService';
import { formatBytes, shareOrDownloadPdf, triggerDownload } from '../utils/formatters';

interface PdfViewerModalProps {
  file: PdfFile | null;
  bytes: Uint8Array | null;
  onClose: () => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({ file, bytes, onClose }) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1.25);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!file || !bytes) {
      setPdfDoc(null);
      return;
    }

    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    const open = async () => {
      setLoading(true);
      setError(null);
      setNeedsPassword(false);
      setPasswordError(null);
      setPasswordInput('');
      setPageNumber(1);

      try {
        loadedDoc = await loadPdfDocument(bytes);
        if (cancelled) {
          await destroyPdfDoc(loadedDoc);
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err: unknown) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        if (name === 'PasswordException') {
          setNeedsPassword(true);
        } else {
          setError('Unable to open this PDF. It may be corrupted or unsupported.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    open();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        destroyPdfDoc(loadedDoc).catch(() => {});
      }
    };
  }, [file, bytes]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom * dpr });
        const canvas = canvasRef.current;
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        canvas.style.width = `${Math.round(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.round(viewport.height / dpr)}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
      } catch {
        if (!cancelled) setError('Could not render this page.');
      }
    };

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoom]);

  if (!file || !bytes) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setLoading(true);
    try {
      const doc = await loadPdfDocument(bytes, passwordInput);
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setNeedsPassword(false);
    } catch {
      setPasswordError('Incorrect password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${file.name}`}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">{file.name}</h3>
          <p className="text-xs text-slate-400 tabular-nums">
            {numPages > 0 ? `${numPages} page${numPages === 1 ? '' : 's'} · ` : ''}
            {formatBytes(file.sizeBytes)}
            {file.isEncrypted ? ' · Password protected' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => triggerDownload(new Blob([bytes.slice()], { type: 'application/pdf' }), file.name)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors"
            title="Download PDF"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Download</span>
          </button>
          <button
            type="button"
            onClick={() => shareOrDownloadPdf(bytes, file.name)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors"
            title="Share PDF"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            aria-label="Close viewer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="flex-1 overflow-auto flex items-start justify-center p-4 sm:p-8">
        {loading && (
          <div className="flex flex-col items-center justify-center py-24 text-slate-300 gap-3">
            <Loader2 className="h-7 w-7 animate-spin" />
            <p className="text-sm">Loading document...</p>
          </div>
        )}

        {!loading && needsPassword && (
          <form
            onSubmit={handleUnlock}
            className="my-auto w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 text-white shadow-xl"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/15 text-red-400 mb-4">
              <Lock className="h-5 w-5" />
            </div>
            <h4 className="text-base font-semibold">Password required</h4>
            <p className="mt-1 text-sm text-slate-400">
              This PDF is encrypted. Enter its password to view locally.
            </p>
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter PDF password"
              autoFocus
              className="mt-4 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
            />
            {passwordError && (
              <p className="mt-2 text-xs text-red-400">{passwordError}</p>
            )}
            <button
              type="submit"
              className="mt-4 w-full min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-sm font-medium text-white transition-colors"
            >
              Unlock PDF
            </button>
          </form>
        )}

        {!loading && error && (
          <div className="my-auto max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-slate-200">
            <p className="text-sm">{error}</p>
          </div>
        )}

        {!loading && !needsPassword && !error && pdfDoc && (
          <div className="shadow-2xl rounded-sm overflow-hidden bg-white">
            <canvas ref={canvasRef} className="block" />
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      {!needsPassword && !error && numPages > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-4 border-t border-slate-800 bg-slate-900 px-4 py-2.5 text-white">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageNumber <= 1}
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 transition-colors"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <input
                type="number"
                min={1}
                max={numPages}
                value={pageNumber}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val >= 1 && val <= numPages) setPageNumber(val);
                }}
                className="w-12 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-1 text-center text-xs text-white"
                aria-label="Current page number"
              />
              <span className="text-slate-400">of {numPages}</span>
            </div>
            <button
              type="button"
              disabled={pageNumber >= numPages}
              onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 transition-colors"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="h-5 w-px bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center text-xs font-mono tabular-nums text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
              aria-label="Reset zoom"
              title="Reset zoom"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

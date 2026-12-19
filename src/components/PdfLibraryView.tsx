import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Star,
  Trash2,
  Edit3,
  Share2,
  Download,
  FileText,
  Lock,
  Info,
  X,
  Check,
} from 'lucide-react';
import { PdfFile } from '../types/models';
import { getPdfBytes, savePdfFile } from '../services/storageService';
import { renderPdfThumbnail } from '../services/pdfService';
import {
  formatBytes,
  formatDate,
  sanitizeFilename,
  shareOrDownloadPdf,
  triggerDownload,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface PdfLibraryViewProps {
  files: PdfFile[];
  onRefresh: () => Promise<void>;
  onOpenViewer: (file: PdfFile) => void;
  onToggleFavorite: (file: PdfFile) => Promise<void>;
  onRename: (file: PdfFile, newName: string) => Promise<void>;
  onDelete: (file: PdfFile) => Promise<void>;
  onToast: (msg: string) => void;
}

type SortKey = 'newest' | 'name' | 'size' | 'pages';

export const PdfLibraryView: React.FC<PdfLibraryViewProps> = ({
  files,
  onRefresh,
  onOpenViewer,
  onToggleFavorite,
  onRename,
  onDelete,
  onToast,
}) => {
  const importRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PdfFile | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<PdfFile | null>(null);
  const [renameTarget, setRenameTarget] = useState<PdfFile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [importing, setImporting] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = files.filter((f) => {
      if (favoritesOnly && !f.isFavorite) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.sourceTool.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      if (sortBy === 'pages') return b.pageCount - a.pageCount;
      return b.createdAt - a.createdAt;
    });
  }, [files, query, sortBy, favoritesOnly]);

  const handleImportPdf = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImporting(true);
    let count = 0;
    try {
      for (const file of Array.from(fileList)) {
        if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') continue;
        const buf = new Uint8Array(await file.arrayBuffer());
        const meta = await renderPdfThumbnail(buf).catch(() => ({
          pageCount: 0,
          thumbnailDataUrl: undefined,
          isEncrypted: false,
        }));
        await savePdfFile({
          name: sanitizeFilename(file.name),
          bytes: buf,
          pageCount: meta.pageCount,
          sourceTool: 'Imported',
          isEncrypted: meta.isEncrypted,
          thumbnailDataUrl: meta.thumbnailDataUrl,
        });
        count++;
      }
      await onRefresh();
      if (count > 0) {
        onToast(`Imported ${count} PDF file${count === 1 ? '' : 's'} locally.`);
      }
    } catch {
      onToast('One or more PDFs could not be imported.');
    } finally {
      setImporting(false);
    }
  };

  const handleShare = async (file: PdfFile) => {
    const bytes = await getPdfBytes(file.id);
    if (!bytes) {
      onToast('File data is no longer available on this device.');
      return;
    }
    await shareOrDownloadPdf(bytes, file.name);
  };

  const handleDownload = async (file: PdfFile) => {
    const bytes = await getPdfBytes(file.id);
    if (!bytes) {
      onToast('File data is no longer available on this device.');
      return;
    }
    triggerDownload(new Blob([bytes.slice()], { type: 'application/pdf' }), file.name);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">PDF Library</h1>

        <button
          type="button"
          disabled={importing}
          onClick={() => importRef.current?.click()}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-red-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-red-700 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <Upload className="h-4 w-4" />
          {importing ? 'Importing...' : 'Import PDF'}
        </button>
        <input
          ref={importRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            handleImportPdf(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by filename or tool..."
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-red-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setFavoritesOnly(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                !favoritesOnly
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFavoritesOnly(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                favoritesOnly
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Favorites
            </button>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort documents"
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-red-500 focus:outline-none"
          >
            <option value="newest">Newest</option>
            <option value="name">Name (A–Z)</option>
            <option value="size">Largest</option>
            <option value="pages">Most Pages</option>
          </select>
        </div>
      </div>

      {/* Document List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
            <FileText className="h-5 w-5" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {files.length === 0 ? 'Your PDF library is empty' : 'No matching documents'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {files.length === 0
              ? 'Create a PDF from photos, scan a document, or import an existing PDF from your device.'
              : 'Try adjusting your search query or switching off the Favorites filter.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filtered.map((file) => (
            <div
              key={file.id}
              className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpenViewer(file)}
                className="flex flex-1 min-w-0 items-center gap-3.5 text-left"
              >
                <div className="h-14 w-11 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
                  {file.thumbnailDataUrl ? (
                    <img
                      src={file.thumbnailDataUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FileText className="h-5 w-5 text-red-600 dark:text-red-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {file.name}
                    </p>
                    {file.isEncrypted && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-label="Password protected" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {file.sourceTool} · {file.pageCount > 0 ? `${file.pageCount}p · ` : ''}{formatBytes(file.sizeBytes)} · {formatDate(file.createdAt)}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(file)}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${
                    file.isFavorite ? 'text-amber-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                  title={file.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-label="Toggle favorite"
                >
                  <Star className={`h-4 w-4 ${file.isFavorite ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenameTarget(file);
                    setRenameValue(file.name.replace(/\.pdf$/i, ''));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                  title="Rename"
                  aria-label="Rename document"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDetailsTarget(file)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                  title="Details"
                  aria-label="Document details"
                >
                  <Info className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(file)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                  title="Download"
                  aria-label="Download document"
                >
                  <Download className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleShare(file)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                  title="Share"
                  aria-label="Share document"
                >
                  <Share2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(file)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                  title="Delete"
                  aria-label="Delete document"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onRename(renameTarget, sanitizeFilename(renameValue));
              setRenameTarget(null);
            }}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Rename PDF
            </h3>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              autoFocus
              className="mt-4 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-slate-900 dark:bg-red-600 text-sm font-medium text-white"
              >
                <Check className="h-4 w-4" />
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* File Details Modal */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                File details
              </h3>
              <button
                type="button"
                onClick={() => setDetailsTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 space-y-3 text-sm divide-y divide-slate-100 dark:divide-slate-800">
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Name</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-slate-100 break-all">{detailsTarget.name}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Size</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatBytes(detailsTarget.sizeBytes)}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Pages</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{detailsTarget.pageCount || 'Locked'}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Created by</dt>
                <dd className="text-slate-900 dark:text-slate-100">{detailsTarget.sourceTool}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Encryption</dt>
                <dd className="text-slate-900 dark:text-slate-100">{detailsTarget.isEncrypted ? 'Password protected' : 'None'}</dd>
              </div>
              <div className="flex justify-between gap-4 pt-2">
                <dt className="text-slate-500 dark:text-slate-400">Created</dt>
                <dd className="text-slate-900 dark:text-slate-100">{new Date(detailsTarget.createdAt).toLocaleString()}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this PDF?"
        description={`"${deleteTarget?.name ?? ''}" will be permanently removed from local device storage.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDelete(deleteTarget);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};

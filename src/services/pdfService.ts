import { PDFDocument, rgb, degrees } from 'pdf-lib';
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { FitMode, MarginSize, PageOrientation, PageSize } from '../types/models';
import { loadImageElement } from './imageService';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export const PAGE_DIMENSIONS_PT: Record<Exclude<PageSize, 'FIT'>, [number, number]> = {
  A4: [595.28, 841.89],
  LETTER: [612, 792],
  LEGAL: [612, 1008],
};

const MARGIN_PT: Record<MarginSize, number> = {
  none: 0,
  small: 24,
  medium: 48,
};

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const isPng = dataUrl.startsWith('data:image/png');
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, isPng };
}

async function normalizeToJpegDataUrl(dataUrl: string, quality: number): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', Math.max(0.25, Math.min(0.95, quality))),
    width: img.width,
    height: img.height,
  };
}

export interface CreatePdfOptions {
  images: string[];
  pageSize: PageSize;
  orientation: PageOrientation;
  margin: MarginSize;
  fit: FitMode;
  quality: number;
  password?: string;
  onProgress?: (progress: number, label: string) => void;
}

export async function createPdfFromImages(options: CreatePdfOptions): Promise<{ bytes: Uint8Array; pageCount: number; thumbnailDataUrl?: string }> {
  const { images, pageSize, orientation, margin, fit, quality, password, onProgress } = options;
  if (images.length === 0) throw new Error('Select at least one image to create a PDF.');

  const trimmedPassword = password?.trim() || '';

  // If password protection is requested, build directly via jsPDF which provides standard PDF encryption.
  if (trimmedPassword) {
    let doc: jsPDF | null = null;
    let thumbnailDataUrl: string | undefined;

    for (let i = 0; i < images.length; i++) {
      onProgress?.(Math.round(((i) / images.length) * 85), `Processing page ${i + 1} of ${images.length}...`);
      const normalized = await normalizeToJpegDataUrl(images[i], quality);
      if (i === 0) thumbnailDataUrl = normalized.dataUrl;

      let targetW: number;
      let targetH: number;
      if (pageSize === 'FIT') {
        targetW = normalized.width * 0.75;
        targetH = normalized.height * 0.75;
      } else {
        const [bw, bh] = PAGE_DIMENSIONS_PT[pageSize];
        const isLandscape =
          orientation === 'landscape' ||
          (orientation === 'auto' && normalized.width > normalized.height);
        targetW = isLandscape ? Math.max(bw, bh) : Math.min(bw, bh);
        targetH = isLandscape ? Math.min(bw, bh) : Math.max(bw, bh);
      }

      const orient = targetW > targetH ? 'landscape' : 'portrait';
      if (!doc) {
        doc = new jsPDF({
          unit: 'pt',
          format: [targetW, targetH],
          orientation: orient,
          encryption: {
            userPassword: trimmedPassword,
            ownerPassword: `${trimmedPassword}_owner_${Date.now().toString(36)}`,
            userPermissions: ['print', 'copy'],
          },
        });
      } else {
        doc.addPage([targetW, targetH], orient);
      }

      const m = pageSize === 'FIT' ? 0 : MARGIN_PT[margin];
      const boxW = Math.max(10, targetW - m * 2);
      const boxH = Math.max(10, targetH - m * 2);
      const placement = computeImagePlacement(normalized.width, normalized.height, boxW, boxH, fit);
      doc.addImage(normalized.dataUrl, 'JPEG', m + placement.x, m + placement.y, placement.w, placement.h);
    }

    onProgress?.(95, 'Encrypting PDF...');
    const output = new Uint8Array(doc!.output('arraybuffer'));
    onProgress?.(100, 'Complete');
    return { bytes: output, pageCount: images.length, thumbnailDataUrl };
  }

  // Unencrypted path uses pdf-lib for high fidelity & minimal overhead
  const pdfDoc = await PDFDocument.create();
  let thumbnailDataUrl: string | undefined;

  for (let i = 0; i < images.length; i++) {
    onProgress?.(Math.round((i / images.length) * 90), `Adding page ${i + 1} of ${images.length}...`);
    const normalized = await normalizeToJpegDataUrl(images[i], quality);
    if (i === 0) thumbnailDataUrl = normalized.dataUrl;
    const { bytes } = dataUrlToUint8Array(normalized.dataUrl);
    const embedded = await pdfDoc.embedJpg(bytes);

    let pageW: number;
    let pageH: number;
    if (pageSize === 'FIT') {
      pageW = embedded.width * 0.75;
      pageH = embedded.height * 0.75;
    } else {
      const [bw, bh] = PAGE_DIMENSIONS_PT[pageSize];
      const isLandscape =
        orientation === 'landscape' ||
        (orientation === 'auto' && embedded.width > embedded.height);
      pageW = isLandscape ? Math.max(bw, bh) : Math.min(bw, bh);
      pageH = isLandscape ? Math.min(bw, bh) : Math.max(bw, bh);
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const m = pageSize === 'FIT' ? 0 : MARGIN_PT[margin];
    const boxW = Math.max(10, pageW - m * 2);
    const boxH = Math.max(10, pageH - m * 2);
    const placement = computeImagePlacement(embedded.width, embedded.height, boxW, boxH, fit);

    page.drawImage(embedded, {
      x: m + placement.x,
      y: pageH - m - placement.y - placement.h,
      width: placement.w,
      height: placement.h,
    });
  }

  onProgress?.(96, 'Finalizing PDF document...');
  const saved = await pdfDoc.save();
  onProgress?.(100, 'Complete');
  return { bytes: saved, pageCount: images.length, thumbnailDataUrl };
}

function computeImagePlacement(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  fit: FitMode
): { x: number; y: number; w: number; h: number } {
  if (fit === 'stretch') {
    return { x: 0, y: 0, w: boxW, h: boxH };
  }
  const scale = fit === 'cover' ? Math.max(boxW / imgW, boxH / imgH) : Math.min(boxW / imgW, boxH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return {
    x: (boxW - w) / 2,
    y: (boxH - h) / 2,
    w,
    h,
  };
}

export async function loadPdfDocument(bytes: Uint8Array, password?: string) {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password: password || undefined,
  });
  return loadingTask.promise;
}

export async function renderPdfPageToDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 1.5,
  quality = 0.86
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function destroyPdfDoc(pdfDoc: pdfjsLib.PDFDocumentProxy | null | undefined): Promise<void> {
  if (!pdfDoc) return;
  const maybeDestroyable = pdfDoc as unknown as {
    destroy?: () => Promise<void>;
    cleanup?: () => Promise<void>;
  };
  if (typeof maybeDestroyable.destroy === 'function') {
    await maybeDestroyable.destroy();
  } else if (typeof maybeDestroyable.cleanup === 'function') {
    await maybeDestroyable.cleanup();
  }
}

export async function renderPdfThumbnail(bytes: Uint8Array): Promise<{ pageCount: number; thumbnailDataUrl?: string; isEncrypted: boolean }> {
  try {
    const doc = await loadPdfDocument(bytes);
    const pageCount = doc.numPages;
    const first = await renderPdfPageToDataUrl(doc, 1, 0.55, 0.72);
    await destroyPdfDoc(doc);
    return { pageCount, thumbnailDataUrl: first.dataUrl, isEncrypted: false };
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name;
    if (name === 'PasswordException') {
      return { pageCount: 0, isEncrypted: true };
    }
    throw err;
  }
}

export async function mergePdfs(files: Uint8Array[], onProgress?: (p: number, label: string) => void): Promise<{ bytes: Uint8Array; pageCount: number; thumbnailDataUrl?: string }> {
  if (files.length < 2) throw new Error('Select at least two PDF files to merge.');
  const merged = await PDFDocument.create();

  for (let i = 0; i < files.length; i++) {
    onProgress?.(Math.round((i / files.length) * 90), `Merging file ${i + 1} of ${files.length}...`);
    const src = await PDFDocument.load(files[i]);
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
  }

  onProgress?.(95, 'Saving merged PDF...');
  const bytes = await merged.save();
  const thumb = await renderPdfThumbnail(bytes).catch(() => ({ pageCount: merged.getPageCount(), thumbnailDataUrl: undefined }));
  onProgress?.(100, 'Complete');
  return {
    bytes,
    pageCount: merged.getPageCount(),
    thumbnailDataUrl: thumb.thumbnailDataUrl,
  };
}

export async function splitPdf(
  sourceBytes: Uint8Array,
  pageNumbers: number[],
  onProgress?: (p: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number; thumbnailDataUrl?: string }> {
  if (pageNumbers.length === 0) throw new Error('Specify at least one page to extract.');
  onProgress?.(20, 'Reading source PDF...');
  const src = await PDFDocument.load(sourceBytes);
  const out = await PDFDocument.create();
  const max = src.getPageCount();
  const indices = pageNumbers.map((p) => {
    if (p < 1 || p > max) throw new Error(`Page ${p} out of range (1–${max}).`);
    return p - 1;
  });

  onProgress?.(55, `Extracting ${indices.length} page${indices.length === 1 ? '' : 's'}...`);
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));

  onProgress?.(90, 'Saving extracted PDF...');
  const bytes = await out.save();
  const thumb = await renderPdfThumbnail(bytes).catch(() => ({ pageCount: out.getPageCount(), thumbnailDataUrl: undefined }));
  onProgress?.(100, 'Complete');
  return {
    bytes,
    pageCount: out.getPageCount(),
    thumbnailDataUrl: thumb.thumbnailDataUrl,
  };
}

export interface CompressResult {
  bytes: Uint8Array;
  pageCount: number;
  originalSize: number;
  compressedSize: number;
  reductionPercent: number;
  thumbnailDataUrl?: string;
}

export async function compressPdf(
  sourceBytes: Uint8Array,
  scale: number,
  jpegQuality: number,
  onProgress?: (p: number, label: string) => void
): Promise<CompressResult> {
  const originalSize = sourceBytes.byteLength;
  const pdfJsDoc = await loadPdfDocument(sourceBytes);
  const pageCount = pdfJsDoc.numPages;
  const outPdf = await PDFDocument.create();
  let thumbnailDataUrl: string | undefined;

  for (let i = 1; i <= pageCount; i++) {
    onProgress?.(Math.round(((i - 1) / pageCount) * 88), `Optimizing page ${i} of ${pageCount}...`);
    const page = await pdfJsDoc.getPage(i);
    const nativeViewport = page.getViewport({ scale: 1 });
    const rendered = await renderPdfPageToDataUrl(pdfJsDoc, i, scale, jpegQuality);
    if (i === 1) thumbnailDataUrl = rendered.dataUrl;
    const { bytes } = dataUrlToUint8Array(rendered.dataUrl);
    const img = await outPdf.embedJpg(bytes);
    const outPage = outPdf.addPage([nativeViewport.width, nativeViewport.height]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: nativeViewport.width,
      height: nativeViewport.height,
    });
  }

  await destroyPdfDoc(pdfJsDoc);
  onProgress?.(95, 'Rebuilding compressed PDF...');
  const saved = await outPdf.save({ useObjectStreams: true });
  const compressedSize = saved.byteLength;
  const reductionPercent =
    originalSize > 0 ? Math.round(((originalSize - compressedSize) / originalSize) * 100) : 0;

  onProgress?.(100, 'Complete');
  return {
    bytes: saved,
    pageCount,
    originalSize,
    compressedSize,
    reductionPercent,
    thumbnailDataUrl,
  };
}

export async function protectExistingPdf(
  sourceBytes: Uint8Array,
  password: string,
  existingPassword?: string,
  onProgress?: (p: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const trimmed = password.trim();
  if (!trimmed) throw new Error('Password cannot be empty.');

  const pdfJsDoc = await loadPdfDocument(sourceBytes, existingPassword);
  const pageCount = pdfJsDoc.numPages;
  let doc: jsPDF | null = null;

  for (let i = 1; i <= pageCount; i++) {
    onProgress?.(Math.round(((i - 1) / pageCount) * 85), `Securing page ${i} of ${pageCount}...`);
    const page = await pdfJsDoc.getPage(i);
    const native = page.getViewport({ scale: 1 });
    const rendered = await renderPdfPageToDataUrl(pdfJsDoc, i, 2.0, 0.88);
    const orient = native.width > native.height ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({
        unit: 'pt',
        format: [native.width, native.height],
        orientation: orient,
        encryption: {
          userPassword: trimmed,
          ownerPassword: `${trimmed}_own_${Date.now().toString(36)}`,
          userPermissions: ['print'],
        },
      });
    } else {
      doc.addPage([native.width, native.height], orient);
    }
    doc.addImage(rendered.dataUrl, 'JPEG', 0, 0, native.width, native.height);
  }

  await destroyPdfDoc(pdfJsDoc);
  onProgress?.(95, 'Applying PDF encryption...');
  const output = new Uint8Array(doc!.output('arraybuffer'));
  onProgress?.(100, 'Complete');
  return { bytes: output, pageCount };
}

export async function createIdCardPdf(params: {
  frontDataUrl: string | null;
  backDataUrl: string | null;
  cardLabel: string;
  showGuides: boolean;
  cardScale: number; // 0.8 .. 1.3 (1.0 = ISO ID-1 85.6x53.98mm)
}): Promise<{ bytes: Uint8Array; thumbnailDataUrl?: string }> {
  const pdfDoc = await PDFDocument.create();
  const [pageW, pageH] = PAGE_DIMENSIONS_PT.A4;
  const page = pdfDoc.addPage([pageW, pageH]);

  const mmToPt = 72 / 25.4;
  const cardW = 85.6 * mmToPt * params.cardScale;
  const cardH = 53.98 * mmToPt * params.cardScale;
  const x = (pageW - cardW) / 2;
  const gap = 36;
  const frontY = pageH / 2 + gap / 2;
  const backY = pageH / 2 - gap / 2 - cardH;

  let thumbnailDataUrl: string | undefined;

  if (params.frontDataUrl) {
    const norm = await normalizeToJpegDataUrl(params.frontDataUrl, 0.92);
    thumbnailDataUrl = norm.dataUrl;
    const { bytes } = dataUrlToUint8Array(norm.dataUrl);
    const img = await pdfDoc.embedJpg(bytes);
    page.drawImage(img, { x, y: frontY, width: cardW, height: cardH });
  }

  if (params.backDataUrl) {
    const norm = await normalizeToJpegDataUrl(params.backDataUrl, 0.92);
    if (!thumbnailDataUrl) thumbnailDataUrl = norm.dataUrl;
    const { bytes } = dataUrlToUint8Array(norm.dataUrl);
    const img = await pdfDoc.embedJpg(bytes);
    page.drawImage(img, { x, y: backY, width: cardW, height: cardH });
  }

  if (params.showGuides) {
    const borderOpts = {
      borderColor: rgb(0.55, 0.58, 0.65),
      borderWidth: 0.75,
      borderDashArray: [4, 4],
    };
    if (params.frontDataUrl) {
      page.drawRectangle({ x: x - 2, y: frontY - 2, width: cardW + 4, height: cardH + 4, ...borderOpts });
    }
    if (params.backDataUrl) {
      page.drawRectangle({ x: x - 2, y: backY - 2, width: cardW + 4, height: cardH + 4, ...borderOpts });
    }
  }

  if (params.cardLabel.trim()) {
    page.drawText(params.cardLabel.trim(), {
      x: 42,
      y: pageH - 46,
      size: 11,
      color: rgb(0.25, 0.28, 0.34),
    });
  }

  const bytes = await pdfDoc.save();
  return { bytes, thumbnailDataUrl };
}

export async function createPassportSheetPdf(params: {
  photoDataUrl: string;
  photoWidthMm: number;
  photoHeightMm: number;
  sheet: 'A4' | '4X6';
  copies: number;
  showBorder: boolean;
  spacingMm: number;
}): Promise<{ bytes: Uint8Array; thumbnailDataUrl: string }> {
  const mmToPt = 72 / 25.4;
  const sheetW = params.sheet === 'A4' ? 210 * mmToPt : 152.4 * mmToPt;
  const sheetH = params.sheet === 'A4' ? 297 * mmToPt : 101.6 * mmToPt;
  const photoW = params.photoWidthMm * mmToPt;
  const photoH = params.photoHeightMm * mmToPt;
  const gap = params.spacingMm * mmToPt;
  const margin = 10 * mmToPt;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([sheetW, sheetH]);
  const norm = await normalizeToJpegDataUrl(params.photoDataUrl, 0.94);
  const { bytes: imgBytes } = dataUrlToUint8Array(norm.dataUrl);
  const embedded = await pdfDoc.embedJpg(imgBytes);

  const cols = Math.max(1, Math.floor((sheetW - margin * 2 + gap) / (photoW + gap)));
  const rows = Math.max(1, Math.floor((sheetH - margin * 2 + gap) / (photoH + gap)));
  const maxFit = cols * rows;
  const count = Math.min(params.copies, maxFit);

  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = margin + col * (photoW + gap);
    const y = sheetH - margin - photoH - row * (photoH + gap);

    page.drawImage(embedded, {
      x,
      y,
      width: photoW,
      height: photoH,
    });

    if (params.showBorder) {
      page.drawRectangle({
        x,
        y,
        width: photoW,
        height: photoH,
        borderColor: rgb(0.55, 0.55, 0.55),
        borderWidth: 0.6,
      });
    }
  }

  const saved = await pdfDoc.save();
  return { bytes: saved, thumbnailDataUrl: norm.dataUrl };
}

export async function embedSignatureInPdf(params: {
  pdfBytes: Uint8Array;
  signatureDataUrl: string;
  pageNumber: number; // 1-indexed
  normX: number; // 0..1 from left
  normY: number; // 0..1 from top
  normWidth: number; // 0..1 fraction of page width
  rotationDeg?: number;
}): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfDoc = await PDFDocument.load(params.pdfBytes);
  const pages = pdfDoc.getPages();
  const idx = Math.max(0, Math.min(pages.length - 1, params.pageNumber - 1));
  const page = pages[idx];
  const { width: pageW, height: pageH } = page.getSize();

  const { bytes: sigBytes } = dataUrlToUint8Array(params.signatureDataUrl);
  const sigImg = await pdfDoc.embedPng(sigBytes);
  const aspect = sigImg.height / sigImg.width;
  const drawW = pageW * params.normWidth;
  const drawH = drawW * aspect;
  const x = pageW * params.normX;
  const y = pageH - pageH * params.normY - drawH;

  page.drawImage(sigImg, {
    x,
    y,
    width: drawW,
    height: drawH,
    rotate: degrees(params.rotationDeg ?? 0),
  });

  const saved = await pdfDoc.save();
  return { bytes: saved, pageCount: pages.length };
}

export async function createSearchablePdfFromOcr(params: {
  imageDataUrl: string;
  text: string;
}): Promise<{ bytes: Uint8Array }> {
  const img = await loadImageElement(params.imageDataUrl);
  const pdfW = img.width * 0.75;
  const pdfH = img.height * 0.75;
  const orient = pdfW > pdfH ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    unit: 'pt',
    format: [pdfW, pdfH],
    orientation: orient,
  });

  const norm = await normalizeToJpegDataUrl(params.imageDataUrl, 0.88);
  doc.addImage(norm.dataUrl, 'JPEG', 0, 0, pdfW, pdfH);

  // Add invisible searchable text layer distributed cleanly across the page
  const lines = params.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length > 0) {
    const lineHeight = Math.max(10, (pdfH - 40) / Math.max(1, lines.length));
    doc.setFontSize(Math.min(14, Math.max(8, lineHeight * 0.75)));
    lines.forEach((line, idx) => {
      doc.text(line, 20, 24 + idx * lineHeight, { renderingMode: 'invisible' });
    });
  }

  return { bytes: new Uint8Array(doc.output('arraybuffer')) };
}

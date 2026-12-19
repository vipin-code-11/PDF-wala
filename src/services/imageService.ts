import { ImageEdits, ImageFilterMode, Point2D } from '../types/models';

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Unable to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function applyPixelFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: ImageFilterMode,
  brightness: number,
  contrast: number
): void {
  if (filter === 'original' && brightness === 0 && contrast === 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Contrast factor (-100..100 -> smooth multiplier)
  const cVal = contrast * 2.55;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const bOffset = brightness * 2.55;

  // Optional auto-enhance stats
  let minLum = 255;
  let maxLum = 0;
  let sumLum = 0;
  const totalPixels = width * height;

  if (filter === 'auto' || filter === 'bw') {
    const step = Math.max(1, Math.floor(totalPixels / 15000));
    let count = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      sumLum += lum;
      count++;
    }
    const meanLum = count > 0 ? sumLum / count : 140;
    if (filter === 'bw') {
      // Adaptive paper threshold
      const threshold = Math.max(105, Math.min(205, meanLum - 12));
      for (let i = 0; i < data.length; i += 4) {
        let r = cFactor * (data[i] - 128) + 128 + bOffset;
        let g = cFactor * (data[i + 1] - 128) + 128 + bOffset;
        let b = cFactor * (data[i + 2] - 128) + 128 + bOffset;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const out = lum >= threshold ? 255 : 18;
        data[i] = out;
        data[i + 1] = out;
        data[i + 2] = out;
      }
      ctx.putImageData(imgData, 0, 0);
      return;
    }
  }

  const range = Math.max(1, maxLum - minLum);

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (filter === 'auto') {
      // Gentle levels stretch + document brightening
      r = ((r - minLum) / range) * 255 * 1.06;
      g = ((g - minLum) / range) * 255 * 1.06;
      b = ((b - minLum) / range) * 255 * 1.06;
    }

    r = cFactor * (r - 128) + 128 + bOffset;
    g = cFactor * (g - 128) + 128 + bOffset;
    b = cFactor * (b - 128) + 128 + bOffset;

    if (filter === 'grayscale') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = gray;
    }

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }

  ctx.putImageData(imgData, 0, 0);
}

export async function processImageWithEdits(
  originalDataUrl: string,
  edits: ImageEdits,
  maxDimension = 2000,
  jpegQuality = 0.88
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(originalDataUrl);
  const sx = Math.max(0, Math.min(0.95, edits.crop.x)) * img.width;
  const sy = Math.max(0, Math.min(0.95, edits.crop.y)) * img.height;
  const sw = Math.max(10, Math.min(img.width - sx, edits.crop.w * img.width));
  const sh = Math.max(10, Math.min(img.height - sy, edits.crop.h * img.height));

  const rot = ((edits.rotation % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  let outW = swap ? sh : sw;
  let outH = swap ? sw : sh;

  if (Math.max(outW, outH) > maxDimension) {
    const scale = maxDimension / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(outW));
  canvas.height = Math.max(1, Math.round(outH));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const drawW = swap ? canvas.height : canvas.width;
  const drawH = swap ? canvas.width : canvas.height;
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  applyPixelFilter(ctx, canvas.width, canvas.height, edits.filter, edits.brightness, edits.contrast);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Simple automatic document edge heuristic: inspects luminance contrast
 * around a bright page inside a darker background and returns normalized corners.
 */
export async function detectDocumentCorners(
  dataUrl: string
): Promise<[Point2D, Point2D, Point2D, Point2D]> {
  const fallback: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0.08, y: 0.08 },
    { x: 0.92, y: 0.08 },
    { x: 0.92, y: 0.92 },
    { x: 0.08, y: 0.92 },
  ];

  try {
    const img = await loadImageElement(dataUrl);
    const sampleW = 160;
    const sampleH = Math.max(80, Math.round((img.height / img.width) * sampleW));
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

    let sum = 0;
    const lums = new Float32Array(sampleW * sampleH);
    for (let i = 0; i < sampleW * sampleH; i++) {
      const lum = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      lums[i] = lum;
      sum += lum;
    }
    const avg = sum / (sampleW * sampleH);
    const threshold = Math.min(220, avg + 18);

    let minX = sampleW, maxX = 0, minY = sampleH, maxY = 0;
    let brightCount = 0;
    for (let y = 2; y < sampleH - 2; y++) {
      for (let x = 2; x < sampleW - 2; x++) {
        if (lums[y * sampleW + x] > threshold) {
          brightCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const ratio = brightCount / (sampleW * sampleH);
    if (ratio < 0.15 || ratio > 0.92 || maxX - minX < sampleW * 0.35 || maxY - minY < sampleH * 0.35) {
      return fallback;
    }

    const pad = 0.02;
    const x0 = Math.max(0.02, minX / sampleW - pad);
    const y0 = Math.max(0.02, minY / sampleH - pad);
    const x1 = Math.min(0.98, maxX / sampleW + pad);
    const y1 = Math.min(0.98, maxY / sampleH + pad);

    return [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  } catch {
    return fallback;
  }
}

/**
 * Solves 8x8 linear system for projective homography H mapping dst(u,v) -> src(x,y)
 */
function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dst[i].x;
    const v = dst[i].y;
    const x = src[i].x;
    const y = src[i].y;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];

    const pivot = A[i][i] || 1e-12;
    for (let j = i; j < n; j++) A[i][j] /= pivot;
    b[i] /= pivot;

    for (let k = 0; k < n; k++) {
      if (k !== i) {
        const factor = A[k][i];
        for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
        b[k] -= factor * b[i];
      }
    }
  }

  return [...b, 1];
}

export async function perspectiveWarpImage(
  originalDataUrl: string,
  corners: [Point2D, Point2D, Point2D, Point2D],
  filter: ImageFilterMode = 'auto',
  brightness = 0,
  contrast = 0,
  rotation = 0
): Promise<string> {
  const img = await loadImageElement(originalDataUrl);
  const srcW = Math.min(img.width, 1600);
  const srcH = Math.round((img.height / img.width) * srcW);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) throw new Error('Canvas unavailable');
  sCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcPixels = sCtx.getImageData(0, 0, srcW, srcH).data;

  const pxCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: corners[0].x * srcW, y: corners[0].y * srcH },
    { x: corners[1].x * srcW, y: corners[1].y * srcH },
    { x: corners[2].x * srcW, y: corners[2].y * srcH },
    { x: corners[3].x * srcW, y: corners[3].y * srcH },
  ];

  const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);
  const topW = dist(pxCorners[0], pxCorners[1]);
  const botW = dist(pxCorners[3], pxCorners[2]);
  const leftH = dist(pxCorners[0], pxCorners[3]);
  const rightH = dist(pxCorners[1], pxCorners[2]);

  let outW = Math.max(120, Math.round(Math.max(topW, botW)));
  let outH = Math.max(120, Math.round(Math.max(leftH, rightH)));
  const maxOut = 1400;
  if (Math.max(outW, outH) > maxOut) {
    const s = maxOut / Math.max(outW, outH);
    outW = Math.round(outW * s);
    outH = Math.round(outH * s);
  }

  const dstCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(pxCorners, dstCorners);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dCtx = dstCanvas.getContext('2d');
  if (!dCtx) throw new Error('Canvas unavailable');
  const dstImg = dCtx.createImageData(outW, outH);
  const dstData = dstImg.data;

  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const w = H[6] * u + H[7] * v + H[8];
      const x = (H[0] * u + H[1] * v + H[2]) / w;
      const y = (H[3] * u + H[4] * v + H[5]) / w;

      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const dstIdx = (v * outW + u) * 4;

      if (x0 >= 0 && y0 >= 0 && x0 < srcW - 1 && y0 < srcH - 1) {
        const fx = x - x0;
        const fy = y - y0;
        const i00 = (y0 * srcW + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + srcW * 4;
        const i11 = i01 + 4;

        for (let c = 0; c < 3; c++) {
          const top = srcPixels[i00 + c] * (1 - fx) + srcPixels[i10 + c] * fx;
          const bot = srcPixels[i01 + c] * (1 - fx) + srcPixels[i11 + c] * fx;
          dstData[dstIdx + c] = top * (1 - fy) + bot * fy;
        }
        dstData[dstIdx + 3] = 255;
      } else {
        dstData[dstIdx] = 255;
        dstData[dstIdx + 1] = 255;
        dstData[dstIdx + 2] = 255;
        dstData[dstIdx + 3] = 255;
      }
    }
  }

  dCtx.putImageData(dstImg, 0, 0);
  applyPixelFilter(dCtx, outW, outH, filter, brightness, contrast);

  const rot = ((rotation % 360) + 360) % 360;
  if (rot === 0) {
    return dstCanvas.toDataURL('image/jpeg', 0.88);
  }

  const swap = rot === 90 || rot === 270;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = swap ? outH : outW;
  rCanvas.height = swap ? outW : outH;
  const rCtx = rCanvas.getContext('2d');
  if (!rCtx) return dstCanvas.toDataURL('image/jpeg', 0.88);
  rCtx.translate(rCanvas.width / 2, rCanvas.height / 2);
  rCtx.rotate((rot * Math.PI) / 180);
  rCtx.drawImage(dstCanvas, -outW / 2, -outH / 2);
  return rCanvas.toDataURL('image/jpeg', 0.88);
}

export async function createThumbnailFromDataUrl(dataUrl: string, maxW = 240): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const scale = Math.min(1, maxW / img.width);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.7);
}

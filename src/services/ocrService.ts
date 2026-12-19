import { createWorker, Worker } from 'tesseract.js';
import { OcrLanguage } from '../types/models';

let activeWorker: Worker | null = null;

export async function recognizeTextFromImage(params: {
  imageDataUrl: string;
  language: OcrLanguage;
  onProgress?: (progress: number, status: string) => void;
}): Promise<string> {
  const { imageDataUrl, language, onProgress } = params;
  onProgress?.(5, 'Initializing local OCR engine...');

  const worker = await createWorker(language, 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        const pct = Math.max(5, Math.min(99, Math.round(m.progress * 100)));
        onProgress?.(pct, formatStatus(m.status));
      }
    },
  });

  activeWorker = worker;
  try {
    const result = await worker.recognize(imageDataUrl);
    onProgress?.(100, 'Complete');
    return result.data.text.trim();
  } finally {
    await worker.terminate();
    if (activeWorker === worker) activeWorker = null;
  }
}

export async function cancelActiveOcr(): Promise<void> {
  if (activeWorker) {
    const w = activeWorker;
    activeWorker = null;
    try {
      await w.terminate();
    } catch {
      // Ignore termination errors
    }
  }
}

function formatStatus(raw: string): string {
  if (!raw) return 'Processing...';
  if (raw.includes('loading tesseract core')) return 'Loading OCR runtime...';
  if (raw.includes('loading language')) return 'Loading language model...';
  if (raw.includes('initializing api')) return 'Preparing recognizer...';
  if (raw.includes('recognizing text')) return 'Recognizing text...';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val < 10 && exp > 0 ? val.toFixed(1) : Math.round(val)} ${units[exp]}`;
}

export function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) {
    return `Today, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function sanitizeFilename(name: string, fallbackPrefix = 'Document'): string {
  const trimmed = name.trim().replace(/\.pdf$/i, '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  if (!trimmed) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    return `${fallbackPrefix}_${stamp}.pdf`;
  }
  return `${trimmed}.pdf`;
}

export function buildDefaultFilename(prefix: string, suffix: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  const cleanPrefix = (prefix || 'PDFMaker').replace(/[<>:"/\\|?*]/g, '_');
  return `${cleanPrefix}_${suffix}_${stamp}`;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareOrDownloadPdf(bytes: Uint8Array, filename: string): Promise<'shared' | 'downloaded'> {
  const safeName = sanitizeFilename(filename);
  const blob = new Blob([bytes.slice()], { type: 'application/pdf' });
  const file = new File([blob], safeName, { type: 'application/pdf' });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] }) &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({ title: safeName, files: [file] });
      return 'shared';
    } catch {
      // User cancelled or share failed; fall back to download if not AbortError
    }
  }
  triggerDownload(blob, safeName);
  return 'downloaded';
}

export function parsePageRange(input: string, maxPages: number): { pages: number[]; error?: string } {
  const cleaned = input.trim();
  if (!cleaned) {
    return { pages: [], error: 'Enter at least one page or range (for example: 1-3, 5).' };
  }
  const tokens = cleaned.split(',').map((t) => t.trim()).filter(Boolean);
  const result: number[] = [];
  const seen = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const p = Number(token);
      if (p < 1 || p > maxPages) {
        return { pages: [], error: `Page ${p} is out of range (1–${maxPages}).` };
      }
      if (!seen.has(p)) {
        seen.add(p);
        result.push(p);
      }
    } else if (/^\d+\s*-\s*\d+$/.test(token)) {
      const [aStr, bStr] = token.split('-');
      const start = Number(aStr.trim());
      const end = Number(bStr.trim());
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        return { pages: [], error: `Range "${token}" exceeds document pages (1–${maxPages}).` };
      }
      if (start > end) {
        return { pages: [], error: `Invalid range "${token}". Start page must be ≤ end page.` };
      }
      for (let p = start; p <= end; p++) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
    } else {
      return { pages: [], error: `Could not parse "${token}". Use format like 1-3, 5, 8.` };
    }
  }

  return { pages: result };
}

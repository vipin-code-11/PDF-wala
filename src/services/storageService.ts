import { AppSettings, DEFAULT_SETTINGS, PdfFile, SignatureItem } from '../types/models';
import { appFetch, hasSession } from '../lib/appAuth';
import { generateId } from '../utils/formatters';

const DB_NAME = 'pdf_maker_offline_db';
const DB_VERSION = 1;
const STORE_PDF_META = 'pdf_files';
const STORE_PDF_BLOBS = 'pdf_blobs';
const STORE_SIGNATURES = 'signatures';
const STORE_SETTINGS = 'settings';
const SETTINGS_KEY = 'app_settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function isSignedIn(): boolean {
  return hasSession();
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PDF_META)) {
        db.createObjectStore(STORE_PDF_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PDF_BLOBS)) {
        db.createObjectStore(STORE_PDF_BLOBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SIGNATURES)) {
        db.createObjectStore(STORE_SIGNATURES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Unable to open local IndexedDB storage.'));
    };
  });
  return dbPromise;
}

export async function listPdfFiles(): Promise<PdfFile[]> {
  if (isSignedIn()) {
    const res = await appFetch('/api/pdfs');
    if (!res.ok) throw new Error('Unable to load documents.');
    const data = (await res.json()) as { files: PdfFile[] };
    return data.files;
  }

  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PDF_META, 'readonly');
      const req = tx.objectStore(STORE_PDF_META).getAll();
      req.onsuccess = () => {
        const items = (req.result as PdfFile[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function savePdfFile(params: {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  sourceTool: string;
  isEncrypted?: boolean;
  thumbnailDataUrl?: string;
}): Promise<PdfFile> {
  const safeName = params.name.endsWith('.pdf') ? params.name : `${params.name}.pdf`;

  if (isSignedIn()) {
    const res = await appFetch('/api/pdfs', {
      method: 'POST',
      body: JSON.stringify({
        name: safeName,
        pdfBase64: uint8ToBase64(params.bytes),
        pageCount: params.pageCount,
        sourceTool: params.sourceTool,
        isEncrypted: Boolean(params.isEncrypted),
        thumbnailDataUrl: params.thumbnailDataUrl,
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error((errBody as { error?: string }).error || 'Unable to save PDF.');
    }
    const data = (await res.json()) as { file: PdfFile };
    return data.file;
  }

  const db = await openDatabase();
  const now = Date.now();
  const record: PdfFile = {
    id: generateId(),
    name: safeName,
    sizeBytes: params.bytes.byteLength,
    pageCount: params.pageCount,
    createdAt: now,
    updatedAt: now,
    isFavorite: false,
    isEncrypted: Boolean(params.isEncrypted),
    sourceTool: params.sourceTool,
    thumbnailDataUrl: params.thumbnailDataUrl,
  };

  const bufferCopy = params.bytes.slice().buffer;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PDF_META, STORE_PDF_BLOBS], 'readwrite');
    tx.objectStore(STORE_PDF_META).put(record);
    tx.objectStore(STORE_PDF_BLOBS).put({ id: record.id, buffer: bufferCopy });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save PDF locally.'));
  });

  return record;
}

export async function getPdfBytes(id: string): Promise<Uint8Array | null> {
  if (isSignedIn()) {
    const res = await appFetch(`/api/pdfs/${encodeURIComponent(id)}/content`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Unable to load document.');
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDF_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_PDF_BLOBS).get(id);
    req.onsuccess = () => {
      const result = req.result as { id: string; buffer: ArrayBuffer } | undefined;
      if (!result?.buffer) {
        resolve(null);
        return;
      }
      resolve(new Uint8Array(result.buffer));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function updatePdfMeta(
  id: string,
  patch: Partial<Pick<PdfFile, 'name' | 'isFavorite'>>
): Promise<PdfFile | null> {
  if (isSignedIn()) {
    const res = await appFetch(`/api/pdfs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Unable to update document.');
    const data = (await res.json()) as { file: PdfFile };
    return data.file;
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDF_META, 'readwrite');
    const store = tx.objectStore(STORE_PDF_META);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as PdfFile | undefined;
      if (!existing) {
        resolve(null);
        return;
      }
      const updated: PdfFile = {
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      };
      store.put(updated);
      resolve(updated);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deletePdfFile(id: string): Promise<void> {
  if (isSignedIn()) {
    const res = await appFetch(`/api/pdfs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      throw new Error('Unable to delete document.');
    }
    return;
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PDF_META, STORE_PDF_BLOBS], 'readwrite');
    tx.objectStore(STORE_PDF_META).delete(id);
    tx.objectStore(STORE_PDF_BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listSignatures(): Promise<SignatureItem[]> {
  if (isSignedIn()) {
    const res = await appFetch('/api/signatures');
    if (!res.ok) throw new Error('Unable to load signatures.');
    const data = (await res.json()) as { signatures: SignatureItem[] };
    return data.signatures;
  }

  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SIGNATURES, 'readonly');
      const req = tx.objectStore(STORE_SIGNATURES).getAll();
      req.onsuccess = () => {
        const items = (req.result as SignatureItem[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveSignature(label: string, dataUrl: string, inkColor: string): Promise<SignatureItem> {
  if (isSignedIn()) {
    const res = await appFetch('/api/signatures', {
      method: 'POST',
      body: JSON.stringify({ label: label.trim() || 'Signature', dataUrl, inkColor }),
    });
    if (!res.ok) throw new Error('Unable to save signature.');
    const data = (await res.json()) as { signature: SignatureItem };
    return data.signature;
  }

  const db = await openDatabase();
  const item: SignatureItem = {
    id: generateId(),
    label: label.trim() || 'Signature',
    dataUrl,
    inkColor,
    createdAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return item;
}

export async function deleteSignature(id: string): Promise<void> {
  if (isSignedIn()) {
    const res = await appFetch(`/api/signatures/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) throw new Error('Unable to delete signature.');
    return;
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
    tx.objectStore(STORE_SIGNATURES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSettings(): Promise<AppSettings> {
  if (isSignedIn()) {
    try {
      const res = await appFetch('/api/settings');
      if (res.ok) {
        const data = (await res.json()) as { settings: AppSettings };
        return { ...DEFAULT_SETTINGS, ...data.settings };
      }
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get(SETTINGS_KEY);
      req.onsuccess = () => {
        const row = req.result as { key: string; value: AppSettings } | undefined;
        resolve(row?.value ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS);
      };
      req.onerror = () => resolve(DEFAULT_SETTINGS);
    });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (isSignedIn()) {
    const res = await appFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error('Unable to save settings.');
    return;
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key: SETTINGS_KEY, value: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageSummary(): Promise<{ pdfCount: number; totalBytes: number; signatureCount: number }> {
  const [pdfs, sigs] = await Promise.all([listPdfFiles(), listSignatures()]);
  const totalBytes = pdfs.reduce((sum, item) => sum + item.sizeBytes, 0);
  return {
    pdfCount: pdfs.length,
    totalBytes,
    signatureCount: sigs.length,
  };
}

/**
 * Ensures the signed-in user exists in the database and migrates any PDFs or
 * signatures previously created while signed out in IndexedDB into PostgreSQL.
 */
export async function syncLocalDataToDatabase(): Promise<{ syncedPdfs: number; syncedSignatures: number }> {
  if (!isSignedIn()) return { syncedPdfs: 0, syncedSignatures: 0 };

  // Ensure user row exists in the users table immediately on sign-in
  await appFetch('/api/me');

  let syncedPdfs = 0;
  let syncedSignatures = 0;

  try {
    const db = await openDatabase();

    // Migrate local PDFs
    const localPdfs: PdfFile[] = await new Promise((resolve) => {
      const tx = db.transaction(STORE_PDF_META, 'readonly');
      const req = tx.objectStore(STORE_PDF_META).getAll();
      req.onsuccess = () => resolve((req.result as PdfFile[]) ?? []);
      req.onerror = () => resolve([]);
    });

    for (const meta of localPdfs) {
      const blobRow: { id: string; buffer: ArrayBuffer } | undefined = await new Promise((resolve) => {
        const tx = db.transaction(STORE_PDF_BLOBS, 'readonly');
        const req = tx.objectStore(STORE_PDF_BLOBS).get(meta.id);
        req.onsuccess = () => resolve(req.result as { id: string; buffer: ArrayBuffer } | undefined);
        req.onerror = () => resolve(undefined);
      });
      if (!blobRow?.buffer) continue;

      const res = await appFetch('/api/pdfs', {
        method: 'POST',
        body: JSON.stringify({
          name: meta.name,
          pdfBase64: uint8ToBase64(new Uint8Array(blobRow.buffer)),
          pageCount: meta.pageCount,
          sourceTool: meta.sourceTool,
          isEncrypted: meta.isEncrypted,
          thumbnailDataUrl: meta.thumbnailDataUrl,
        }),
      });
      if (res.ok) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction([STORE_PDF_META, STORE_PDF_BLOBS], 'readwrite');
          tx.objectStore(STORE_PDF_META).delete(meta.id);
          tx.objectStore(STORE_PDF_BLOBS).delete(meta.id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        syncedPdfs++;
      }
    }

    // Migrate local signatures
    const localSigs: SignatureItem[] = await new Promise((resolve) => {
      const tx = db.transaction(STORE_SIGNATURES, 'readonly');
      const req = tx.objectStore(STORE_SIGNATURES).getAll();
      req.onsuccess = () => resolve((req.result as SignatureItem[]) ?? []);
      req.onerror = () => resolve([]);
    });

    for (const sig of localSigs) {
      const res = await appFetch('/api/signatures', {
        method: 'POST',
        body: JSON.stringify({
          label: sig.label,
          dataUrl: sig.dataUrl,
          inkColor: sig.inkColor,
        }),
      });
      if (res.ok) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_SIGNATURES, 'readwrite');
          tx.objectStore(STORE_SIGNATURES).delete(sig.id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        syncedSignatures++;
      }
    }
  } catch {
    // Keep any unsynced local items safely intact for the next sign-in
  }

  return { syncedPdfs, syncedSignatures };
}


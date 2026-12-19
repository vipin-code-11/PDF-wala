export type RouteId =
  | 'home'
  | 'photo-to-pdf'
  | 'scanner'
  | 'library'
  | 'tools'
  | 'merge'
  | 'split'
  | 'compress'
  | 'id-card'
  | 'passport'
  | 'signature'
  | 'protect'
  | 'ocr'
  | 'settings';

export type ThemeMode = 'system' | 'light' | 'dark';
export type PageSize = 'A4' | 'LETTER' | 'LEGAL' | 'FIT';
export type PageOrientation = 'auto' | 'portrait' | 'landscape';
export type MarginSize = 'none' | 'small' | 'medium';
export type FitMode = 'contain' | 'cover' | 'stretch';
export type ImageFilterMode = 'original' | 'auto' | 'grayscale' | 'bw';
export type OcrLanguage = 'eng' | 'hin' | 'eng+hin';

export interface PdfFile {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  createdAt: number;
  updatedAt: number;
  isFavorite: boolean;
  isEncrypted: boolean;
  sourceTool: string;
  thumbnailDataUrl?: string;
}

export interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface ImageEdits {
  rotation: number; // 0 | 90 | 180 | 270
  brightness: number; // -100..100
  contrast: number; // -100..100
  filter: ImageFilterMode;
  crop: CropRect;
}

export interface ImageItem {
  id: string;
  name: string;
  originalDataUrl: string;
  processedDataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  edits: ImageEdits;
}

export interface Point2D {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface ScanPage {
  id: string;
  originalDataUrl: string;
  warpedDataUrl: string;
  processedDataUrl: string;
  corners: [Point2D, Point2D, Point2D, Point2D]; // TL, TR, BR, BL
  filter: ImageFilterMode;
  brightness: number;
  contrast: number;
  rotation: number;
}

export interface SignatureItem {
  id: string;
  label: string;
  dataUrl: string; // transparent PNG
  inkColor: string;
  createdAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  defaultPageSize: PageSize;
  defaultOrientation: PageOrientation;
  defaultMargin: MarginSize;
  defaultQuality: number; // 0.4 .. 0.95
  filenamePrefix: string;
  defaultOcrLanguage: OcrLanguage;
}

export const DEFAULT_EDITS: ImageEdits = {
  rotation: 0,
  brightness: 0,
  contrast: 0,
  filter: 'original',
  crop: { x: 0, y: 0, w: 1, h: 1 },
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultPageSize: 'A4',
  defaultOrientation: 'auto',
  defaultMargin: 'small',
  defaultQuality: 0.85,
  filenamePrefix: 'PDFMaker',
  defaultOcrLanguage: 'eng',
};

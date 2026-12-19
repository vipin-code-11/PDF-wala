import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createSessionToken, hashPassword, verifyPassword } from './src/lib/session.ts';
import {
  createLocalUser,
  deleteUserPdfFile,
  deleteUserSignature,
  findUserAuthByEmail,
  getOrCreateUser,
  getUserPdfContent,
  getUserSettings,
  insertUserPdfFile,
  insertUserSignature,
  listUserPdfFiles,
  listUserSignatures,
  updateUserPdfMeta,
  upsertUserSettings,
} from './src/db/queries.ts';
import type { AppSettings } from './src/types/models.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_THUMB_CHARS = 500_000;
const MAX_SIGNATURE_CHARS = 600_000;

const VALID_THEMES = new Set(['system', 'light', 'dark']);
const VALID_PAGE_SIZES = new Set(['A4', 'LETTER', 'LEGAL', 'FIT']);
const VALID_ORIENTATIONS = new Set(['auto', 'portrait', 'landscape']);
const VALID_MARGINS = new Set(['none', 'small', 'medium']);
const VALID_OCR_LANGS = new Set(['eng', 'hin', 'eng+hin']);

function sanitizePdfFilename(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = str.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 140);
  if (!cleaned) return 'Document.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
  return getOrCreateUser(uid, email, displayName);
}

const authAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

function isValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '40mb' }));

  app.post('/api/auth/register', async (req, res) => {
    try {
      const ipKey = `reg:${req.ip || 'unknown'}`;
      if (!checkAuthRateLimit(ipKey)) {
        res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
        return;
      }

      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 80) : '';

      if (!isValidEmail(rawEmail)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (rawPassword.length < 6 || rawPassword.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }

      const existing = await findUserAuthByEmail(rawEmail);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(rawPassword);
      const user = await createLocalUser({
        uid: `local_${crypto.randomUUID()}`,
        email: rawEmail,
        displayName: rawName || rawEmail.split('@')[0],
        passwordHash,
      });

      const token = createSessionToken({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      });

      res.status(201).json({
        token,
        user: {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create account.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const ipKey = `login:${req.ip || 'unknown'}:${rawEmail}`;

      if (!checkAuthRateLimit(ipKey)) {
        res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
        return;
      }

      if (!rawEmail || !rawPassword) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const user = await findUserAuthByEmail(rawEmail);
      if (!user || !user.passwordHash || !verifyPassword(rawPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = createSessionToken({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      });

      res.json({
        token,
        user: {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to sign in.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      res.json({
        user: {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load account.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/pdfs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const files = await listUserPdfFiles(user.id);
      res.json({ files });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load documents.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/pdfs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const name = sanitizePdfFilename(body.name);
      const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
      if (!pdfBase64) {
        res.status(400).json({ error: 'PDF content is required.' });
        return;
      }

      const decoded = Buffer.from(pdfBase64, 'base64');
      if (decoded.byteLength === 0 || decoded.byteLength > MAX_PDF_BYTES) {
        res.status(400).json({ error: 'PDF file must be between 1 byte and 25 MB.' });
        return;
      }

      const pageCount = Number.isInteger(body.pageCount) && body.pageCount >= 0 && body.pageCount <= 5000
        ? body.pageCount
        : 0;
      const isEncrypted = Boolean(body.isEncrypted);
      const sourceTool = typeof body.sourceTool === 'string' && body.sourceTool.trim()
        ? body.sourceTool.trim().slice(0, 60)
        : 'PDF wala';

      let thumbnailDataUrl: string | undefined;
      if (
        typeof body.thumbnailDataUrl === 'string' &&
        body.thumbnailDataUrl.length <= MAX_THUMB_CHARS &&
        (body.thumbnailDataUrl.startsWith('data:image/jpeg;base64,') ||
          body.thumbnailDataUrl.startsWith('data:image/png;base64,'))
      ) {
        thumbnailDataUrl = body.thumbnailDataUrl;
      }

      const created = await insertUserPdfFile({
        id: crypto.randomUUID(),
        userId: user.id,
        name,
        sizeBytes: decoded.byteLength,
        pageCount,
        isEncrypted,
        sourceTool,
        thumbnailDataUrl,
        pdfBase64,
      });

      res.status(201).json({ file: created });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save PDF.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/pdfs/:id/content', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const pdfId = String(req.params.id ?? '').trim();
      if (!pdfId || pdfId.length > 100) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }

      const row = await getUserPdfContent(user.id, pdfId);
      if (!row) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const buf = Buffer.from(row.pdfBase64, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${sanitizePdfFilename(row.name)}"`);
      res.setHeader('Content-Length', String(buf.byteLength));
      res.send(buf);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load PDF content.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/pdfs/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const pdfId = String(req.params.id ?? '').trim();
      if (!pdfId || pdfId.length > 100) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }

      const patch: { name?: string; isFavorite?: boolean } = {};
      if (typeof req.body?.name === 'string') {
        patch.name = sanitizePdfFilename(req.body.name);
      }
      if (typeof req.body?.isFavorite === 'boolean') {
        patch.isFavorite = req.body.isFavorite;
      }

      if (patch.name === undefined && patch.isFavorite === undefined) {
        res.status(400).json({ error: 'No valid update fields provided.' });
        return;
      }

      const updated = await updateUserPdfMeta(user.id, pdfId, patch);
      if (!updated) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ file: updated });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to update document.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/pdfs/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const pdfId = String(req.params.id ?? '').trim();
      if (!pdfId || pdfId.length > 100) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }

      const removed = await deleteUserPdfFile(user.id, pdfId);
      if (!removed) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to delete document.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/signatures', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const items = await listUserSignatures(user.id);
      res.json({ signatures: items });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load signatures.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/signatures', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const label = typeof body.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 80)
        : 'Signature';
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
      const inkColor = typeof body.inkColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.inkColor)
        ? body.inkColor
        : '#0F172A';

      if (!dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > MAX_SIGNATURE_CHARS) {
        res.status(400).json({ error: 'Invalid signature image payload.' });
        return;
      }

      const created = await insertUserSignature({
        id: crypto.randomUUID(),
        userId: user.id,
        label,
        dataUrl,
        inkColor,
      });
      res.status(201).json({ signature: created });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save signature.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/signatures/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const sigId = String(req.params.id ?? '').trim();
      if (!sigId || sigId.length > 100) {
        res.status(400).json({ error: 'Invalid signature ID.' });
        return;
      }

      const removed = await deleteUserSignature(user.id, sigId);
      if (!removed) {
        res.status(404).json({ error: 'Signature not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to delete signature.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const settings = await getUserSettings(user.id);
      res.json({ settings });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load settings.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const theme = VALID_THEMES.has(body.theme) ? body.theme : 'system';
      const defaultPageSize = VALID_PAGE_SIZES.has(body.defaultPageSize) ? body.defaultPageSize : 'A4';
      const defaultOrientation = VALID_ORIENTATIONS.has(body.defaultOrientation) ? body.defaultOrientation : 'auto';
      const defaultMargin = VALID_MARGINS.has(body.defaultMargin) ? body.defaultMargin : 'small';
      const defaultOcrLanguage = VALID_OCR_LANGS.has(body.defaultOcrLanguage) ? body.defaultOcrLanguage : 'eng';
      const qualityNum = Number(body.defaultQuality);
      const defaultQuality = Number.isFinite(qualityNum)
        ? Math.max(0.4, Math.min(0.95, qualityNum))
        : 0.85;
      const filenamePrefix = typeof body.filenamePrefix === 'string' && body.filenamePrefix.trim()
        ? body.filenamePrefix.trim().replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 40)
        : 'PDFMaker';

      const sanitized: AppSettings = {
        theme,
        defaultPageSize,
        defaultOrientation,
        defaultMargin,
        defaultQuality,
        filenamePrefix,
        defaultOcrLanguage,
      };
      const saved = await upsertUserSettings(user.id, sanitized);
      res.json({ settings: saved });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save settings.';
      res.status(500).json({ error: message });
    }
  });

  // Catch unknown /api routes with clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { pdfFiles, signatures, userSettings, users } from './schema.ts';
import type { AppSettings, PdfFile, SignatureItem } from '../types/models.ts';
import { DEFAULT_SETTINGS } from '../types/models.ts';

function wrapDbError(label: string, error: unknown): never {
  console.error(`${label}:`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
      });
    return result[0];
  } catch (error) {
    wrapDbError('User upsert failed', error);
  }
}

export async function findUserAuthByEmail(email: string) {
  try {
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('Find user failed', error);
  }
}

export async function createLocalUser(params: {
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
}) {
  try {
    const [inserted] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email.trim().toLowerCase(),
        displayName: params.displayName.trim(),
        passwordHash: params.passwordHash,
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
      });
    return inserted;
  } catch (error) {
    wrapDbError('Create user failed', error);
  }
}

export async function listUserPdfFiles(userId: number): Promise<PdfFile[]> {
  try {
    const rows = await db
      .select({
        id: pdfFiles.id,
        name: pdfFiles.name,
        sizeBytes: pdfFiles.sizeBytes,
        pageCount: pdfFiles.pageCount,
        isFavorite: pdfFiles.isFavorite,
        isEncrypted: pdfFiles.isEncrypted,
        sourceTool: pdfFiles.sourceTool,
        thumbnailDataUrl: pdfFiles.thumbnailDataUrl,
        createdAt: pdfFiles.createdAt,
        updatedAt: pdfFiles.updatedAt,
      })
      .from(pdfFiles)
      .where(eq(pdfFiles.userId, userId))
      .orderBy(desc(pdfFiles.createdAt));

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sizeBytes: row.sizeBytes,
      pageCount: row.pageCount,
      isFavorite: row.isFavorite,
      isEncrypted: row.isEncrypted,
      sourceTool: row.sourceTool,
      thumbnailDataUrl: row.thumbnailDataUrl ?? undefined,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    }));
  } catch (error) {
    wrapDbError('List PDF files failed', error);
  }
}

export async function insertUserPdfFile(params: {
  id: string;
  userId: number;
  name: string;
  sizeBytes: number;
  pageCount: number;
  isEncrypted: boolean;
  sourceTool: string;
  thumbnailDataUrl?: string;
  pdfBase64: string;
}): Promise<PdfFile> {
  try {
    const now = new Date();
    const [inserted] = await db
      .insert(pdfFiles)
      .values({
        id: params.id,
        userId: params.userId,
        name: params.name,
        sizeBytes: params.sizeBytes,
        pageCount: params.pageCount,
        isFavorite: false,
        isEncrypted: params.isEncrypted,
        sourceTool: params.sourceTool,
        thumbnailDataUrl: params.thumbnailDataUrl ?? null,
        pdfBase64: params.pdfBase64,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: pdfFiles.id,
        name: pdfFiles.name,
        sizeBytes: pdfFiles.sizeBytes,
        pageCount: pdfFiles.pageCount,
        isFavorite: pdfFiles.isFavorite,
        isEncrypted: pdfFiles.isEncrypted,
        sourceTool: pdfFiles.sourceTool,
        thumbnailDataUrl: pdfFiles.thumbnailDataUrl,
        createdAt: pdfFiles.createdAt,
        updatedAt: pdfFiles.updatedAt,
      });

    return {
      id: inserted.id,
      name: inserted.name,
      sizeBytes: inserted.sizeBytes,
      pageCount: inserted.pageCount,
      isFavorite: inserted.isFavorite,
      isEncrypted: inserted.isEncrypted,
      sourceTool: inserted.sourceTool,
      thumbnailDataUrl: inserted.thumbnailDataUrl ?? undefined,
      createdAt: inserted.createdAt.getTime(),
      updatedAt: inserted.updatedAt.getTime(),
    };
  } catch (error) {
    wrapDbError('Insert PDF file failed', error);
  }
}

export async function getUserPdfContent(userId: number, pdfId: string): Promise<{ name: string; pdfBase64: string } | null> {
  try {
    const rows = await db
      .select({
        name: pdfFiles.name,
        pdfBase64: pdfFiles.pdfBase64,
      })
      .from(pdfFiles)
      .where(and(eq(pdfFiles.id, pdfId), eq(pdfFiles.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('Get PDF content failed', error);
  }
}

export async function updateUserPdfMeta(
  userId: number,
  pdfId: string,
  patch: { name?: string; isFavorite?: boolean }
): Promise<PdfFile | null> {
  try {
    const values: Partial<typeof pdfFiles.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.name !== undefined) values.name = patch.name;
    if (patch.isFavorite !== undefined) values.isFavorite = patch.isFavorite;

    const [updated] = await db
      .update(pdfFiles)
      .set(values)
      .where(and(eq(pdfFiles.id, pdfId), eq(pdfFiles.userId, userId)))
      .returning({
        id: pdfFiles.id,
        name: pdfFiles.name,
        sizeBytes: pdfFiles.sizeBytes,
        pageCount: pdfFiles.pageCount,
        isFavorite: pdfFiles.isFavorite,
        isEncrypted: pdfFiles.isEncrypted,
        sourceTool: pdfFiles.sourceTool,
        thumbnailDataUrl: pdfFiles.thumbnailDataUrl,
        createdAt: pdfFiles.createdAt,
        updatedAt: pdfFiles.updatedAt,
      });

    if (!updated) return null;
    return {
      id: updated.id,
      name: updated.name,
      sizeBytes: updated.sizeBytes,
      pageCount: updated.pageCount,
      isFavorite: updated.isFavorite,
      isEncrypted: updated.isEncrypted,
      sourceTool: updated.sourceTool,
      thumbnailDataUrl: updated.thumbnailDataUrl ?? undefined,
      createdAt: updated.createdAt.getTime(),
      updatedAt: updated.updatedAt.getTime(),
    };
  } catch (error) {
    wrapDbError('Update PDF metadata failed', error);
  }
}

export async function deleteUserPdfFile(userId: number, pdfId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(pdfFiles)
      .where(and(eq(pdfFiles.id, pdfId), eq(pdfFiles.userId, userId)))
      .returning({ id: pdfFiles.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('Delete PDF file failed', error);
  }
}

export async function listUserSignatures(userId: number): Promise<SignatureItem[]> {
  try {
    const rows = await db
      .select()
      .from(signatures)
      .where(eq(signatures.userId, userId))
      .orderBy(desc(signatures.createdAt));

    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      dataUrl: row.dataUrl,
      inkColor: row.inkColor,
      createdAt: row.createdAt.getTime(),
    }));
  } catch (error) {
    wrapDbError('List signatures failed', error);
  }
}

export async function insertUserSignature(params: {
  id: string;
  userId: number;
  label: string;
  dataUrl: string;
  inkColor: string;
}): Promise<SignatureItem> {
  try {
    const [inserted] = await db
      .insert(signatures)
      .values({
        id: params.id,
        userId: params.userId,
        label: params.label,
        dataUrl: params.dataUrl,
        inkColor: params.inkColor,
      })
      .returning();
    return {
      id: inserted.id,
      label: inserted.label,
      dataUrl: inserted.dataUrl,
      inkColor: inserted.inkColor,
      createdAt: inserted.createdAt.getTime(),
    };
  } catch (error) {
    wrapDbError('Insert signature failed', error);
  }
}

export async function deleteUserSignature(userId: number, signatureId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(signatures)
      .where(and(eq(signatures.id, signatureId), eq(signatures.userId, userId)))
      .returning({ id: signatures.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('Delete signature failed', error);
  }
}

export async function getUserSettings(userId: number): Promise<AppSettings> {
  try {
    const rows = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    const row = rows[0];
    if (!row) return DEFAULT_SETTINGS;

    return {
      theme: row.theme as AppSettings['theme'],
      defaultPageSize: row.defaultPageSize as AppSettings['defaultPageSize'],
      defaultOrientation: row.defaultOrientation as AppSettings['defaultOrientation'],
      defaultMargin: row.defaultMargin as AppSettings['defaultMargin'],
      defaultQuality: row.defaultQuality,
      filenamePrefix: row.filenamePrefix,
      defaultOcrLanguage: row.defaultOcrLanguage as AppSettings['defaultOcrLanguage'],
    };
  } catch (error) {
    wrapDbError('Get user settings failed', error);
  }
}

export async function upsertUserSettings(userId: number, settings: AppSettings): Promise<AppSettings> {
  try {
    const now = new Date();
    await db
      .insert(userSettings)
      .values({
        userId,
        theme: settings.theme,
        defaultPageSize: settings.defaultPageSize,
        defaultOrientation: settings.defaultOrientation,
        defaultMargin: settings.defaultMargin,
        defaultQuality: settings.defaultQuality,
        filenamePrefix: settings.filenamePrefix,
        defaultOcrLanguage: settings.defaultOcrLanguage,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          theme: settings.theme,
          defaultPageSize: settings.defaultPageSize,
          defaultOrientation: settings.defaultOrientation,
          defaultMargin: settings.defaultMargin,
          defaultQuality: settings.defaultQuality,
          filenamePrefix: settings.filenamePrefix,
          defaultOcrLanguage: settings.defaultOcrLanguage,
          updatedAt: now,
        },
      });
    return settings;
  } catch (error) {
    wrapDbError('Save user settings failed', error);
  }
}

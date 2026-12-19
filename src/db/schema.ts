import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pdfFiles = pgTable('pdf_files', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  pageCount: integer('page_count').notNull().default(0),
  isFavorite: boolean('is_favorite').notNull().default(false),
  isEncrypted: boolean('is_encrypted').notNull().default(false),
  sourceTool: text('source_tool').notNull(),
  thumbnailDataUrl: text('thumbnail_data_url'),
  pdfBase64: text('pdf_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const signatures = pgTable('signatures', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  dataUrl: text('data_url').notNull(),
  inkColor: text('ink_color').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  theme: text('theme').notNull().default('system'),
  defaultPageSize: text('default_page_size').notNull().default('A4'),
  defaultOrientation: text('default_orientation').notNull().default('auto'),
  defaultMargin: text('default_margin').notNull().default('small'),
  defaultQuality: real('default_quality').notNull().default(0.85),
  filenamePrefix: text('filename_prefix').notNull().default('PDFMaker'),
  defaultOcrLanguage: text('default_ocr_language').notNull().default('eng'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export type StoredImageStatus = 'pending' | 'completed';

export interface HistoryRecord {
  id: string;
  fileName: string;
  originalUrl: string;
  transformedUrl: string;
  publicId: string;
  status: StoredImageStatus;
  createdAt: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '../../data');

fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'history.sqlite'));

db.exec(`
  CREATE TABLE IF NOT EXISTS image_history (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    original_url TEXT NOT NULL,
    transformed_url TEXT NOT NULL,
    public_id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('pending', 'completed')),
    created_at INTEGER NOT NULL
  )
`);

const listStmt = db.prepare(`
  SELECT
    id,
    file_name as fileName,
    original_url as originalUrl,
    transformed_url as transformedUrl,
    public_id as publicId,
    status,
    created_at as createdAt
  FROM image_history
  ORDER BY created_at DESC
`);

const getByIdStmt = db.prepare(`
  SELECT
    id,
    file_name as fileName,
    original_url as originalUrl,
    transformed_url as transformedUrl,
    public_id as publicId,
    status,
    created_at as createdAt
  FROM image_history
  WHERE id = ?
`);

const getByPublicIdStmt = db.prepare(`
  SELECT
    id,
    file_name as fileName,
    original_url as originalUrl,
    transformed_url as transformedUrl,
    public_id as publicId,
    status,
    created_at as createdAt
  FROM image_history
  WHERE public_id = ?
`);

const insertStmt = db.prepare(`
  INSERT INTO image_history (
    id,
    file_name,
    original_url,
    transformed_url,
    public_id,
    status,
    created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const updateStatusStmt = db.prepare(`
  UPDATE image_history
  SET transformed_url = ?, status = ?
  WHERE public_id = ?
`);

const deleteStmt = db.prepare(`
  DELETE FROM image_history
  WHERE public_id = ?
`);

export const listHistory = (): HistoryRecord[] => listStmt.all() as HistoryRecord[];

export const getHistoryById = (id: string): HistoryRecord | undefined =>
  getByIdStmt.get(id) as HistoryRecord | undefined;

export const getHistoryByPublicId = (publicId: string): HistoryRecord | undefined =>
  getByPublicIdStmt.get(publicId) as HistoryRecord | undefined;

export const createHistoryRecord = (record: HistoryRecord) => {
  insertStmt.run(
    record.id,
    record.fileName,
    record.originalUrl,
    record.transformedUrl,
    record.publicId,
    record.status,
    record.createdAt,
  );
};

export const updateHistoryStatus = (
  publicId: string,
  transformedUrl: string,
  status: StoredImageStatus,
) => {
  updateStatusStmt.run(transformedUrl, status, publicId);
};

export const deleteHistoryRecord = (publicId: string) => {
  deleteStmt.run(publicId);
};

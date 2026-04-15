import { Request, Response } from 'express';
import cloudinary from '../config/cloudinary.js';
import { Readable } from 'stream';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import {
  createHistoryRecord,
  deleteHistoryRecord,
  getHistoryByPublicId,
  listHistory,
  type StoredImageStatus,
  updateHistoryStatus,
} from '../db/historyStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../../public/uploads');

const ensureUploadsDir = async () => {
  await fs.mkdir(uploadsDir, { recursive: true });
};

const getBaseUrl = (req: Request) => `${req.protocol}://${req.get('host')}`;

const buildOriginalUrl = (req: Request, fileName: string) =>
  `${getBaseUrl(req)}/public/uploads/${fileName}`;

export const getImageHistory = (_req: Request, res: Response) => {
  return res.status(200).json({ items: listHistory() });
};

export const uploadAndProcessImage = async (req: Request, res: Response) => {
  let storedOriginalPath: string | null = null;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    await ensureUploadsDir();

    const extension = path.extname(req.file.originalname) || '.png';
    const storedOriginalFileName = `${randomUUID()}${extension}`;
    storedOriginalPath = path.join(uploadsDir, storedOriginalFileName);
    await fs.writeFile(storedOriginalPath, req.file.buffer);

    const uploadToCloudinary = (buffer: Buffer): Promise<any> => {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { 
            folder: 'uplane-challenge',
            background_removal: 'cloudinary_ai', 
            transformation: [{ angle: 'hflip' }]
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        const readable = new Readable();
        readable.push(buffer);
        readable.push(null);
        readable.pipe(stream);
      });
    };

    const result = await uploadToCloudinary(req.file.buffer);

    // Initial status check
    const bgInfo = result.info?.background_removal?.cloudinary_ai;
    const status = bgInfo?.status === 'pending' ? 'pending' : 'completed';
    const historyRecord = {
      id: result.public_id,
      fileName: req.file.originalname,
      originalUrl: buildOriginalUrl(req, storedOriginalFileName),
      transformedUrl: result.secure_url,
      publicId: result.public_id,
      status,
      createdAt: Date.now(),
    } as const;

    createHistoryRecord(historyRecord);

    return res.status(200).json({
      message: 'Upload successful',
      item: historyRecord,
    });

  } catch (error: any) {
    if (storedOriginalPath) {
      await fs.unlink(storedOriginalPath).catch(() => undefined);
    }

    console.error('Upload error:', error);
    return res.status(500).json({ error: 'Upload failed', detail: error.message });
  }
};

export const checkStatus = async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    // We need to use the admin API or specific resource call to get info
    const result = await cloudinary.api.resource(id);
    
    console.log(`Checking status for ${id}:`, JSON.stringify(result.info || {}, null, 2));

    let status: StoredImageStatus = 'pending';
    const bgInfo = result.info?.background_removal?.cloudinary_ai;
    
    // Cloudinary uses 'complete' (without d) or we can check confidence_score
    if (bgInfo) {
      if (bgInfo.status === 'complete' || bgInfo.status === 'completed' || bgInfo.data?.confidence_score) {
        status = 'completed'; // Normalize to 'completed' for frontend
      }
    } else {
      // If the field is missing entirely, it usually means it's done or not requested
      status = 'completed';
    }

    updateHistoryStatus(id, result.secure_url, status);

    return res.status(200).json({ status, url: result.secure_url });
  } catch (error: any) {
    console.error('Status check error:', error.message);
    // If it fails because the resource isn't fully indexed yet, keep it pending
    return res.status(200).json({ status: 'pending' });
  }
};

export const deleteImage = async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existingRecord = getHistoryByPublicId(id);

    await cloudinary.uploader.destroy(id);
    deleteHistoryRecord(id);

    if (existingRecord?.originalUrl) {
      const fileName = path.basename(new URL(existingRecord.originalUrl).pathname);
      const originalPath = path.join(uploadsDir, fileName);
      await fs.unlink(originalPath).catch(() => undefined);
    }

    return res.status(200).json({ message: 'Deleted' });
  } catch (error: any) {
    return res.status(500).json({ error: 'Delete failed' });
  }
};

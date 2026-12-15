/**
 * POST /api/qa/inspect/photo
 * Accepts a multipart/form-data upload with a single field "photo".
 * Saves to /shared-storage/public/assets/qa-photos/ and returns the URL.
 */
import type { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';

const PHOTO_DIR = '/shared-storage/public/assets/qa-photos';
const PHOTO_URL_BASE = '/airo-assets/uploads/qa-photos';

// Max 8 MB
const MAX_BYTES = 8 * 1024 * 1024;

export default async function handler(req: Request, res: Response) {
  try {
    // express-fileupload or raw body — we use raw multipart via express built-in
    // The file arrives as req.body (raw Buffer) with Content-Type image/*
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.startsWith('image/')) {
      return res.status(400).json({ error: 'Content-Type must be image/*' });
    }

    const chunks: Buffer[] = [];
    let total = 0;
    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_BYTES) {
          reject(new Error('File too large (max 8 MB)'));
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', resolve);
      req.on('error', reject);
    });

    const ext = contentType.includes('png') ? 'png'
      : contentType.includes('webp') ? 'webp'
      : 'jpg';

    const filename = `${randomUUID()}.${ext}`;
    const filePath = path.join(PHOTO_DIR, filename);

    await fs.mkdir(PHOTO_DIR, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    await fs.writeFile(filePath, Buffer.concat(chunks));

    return res.status(201).json({ photoUrl: `${PHOTO_URL_BASE}/${filename}` });
  } catch (err) {
    return res.status(500).json({ error: 'Photo upload failed', message: String(err) });
  }
}

/**
 * POST /api/ncr/upload-photo
 *
 * Accepts a single image as raw body with Content-Type: image/*.
 * Call up to 5 times (once per photo) from the Step 1 form.
 * Saves to /shared-storage/public/assets/ncr-photos/
 * Returns { ok: true, photoUrl: string } — served via /airo-assets/uploads/ncr-photos/
 *
 * The NCR module has its own session gate (NcrLogin); no portal token required.
 */
import type { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';

const PHOTO_DIR = '/shared-storage/public/assets/ncr-photos';
const PHOTO_URL_BASE = '/airo-assets/uploads/ncr-photos';

// Max 10 MB per photo
const MAX_BYTES = 10 * 1024 * 1024;

export default async function handler(req: Request, res: Response) {
  try {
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
          reject(new Error('File too large (max 10 MB)'));
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', resolve);
      req.on('error', reject);
    });

    const ext = contentType.includes('png') ? 'png'
      : contentType.includes('webp') ? 'webp'
      : contentType.includes('heic') ? 'heic'
      : 'jpg';

    const filename = `ncr-${randomUUID()}.${ext}`;
    const filePath = path.join(PHOTO_DIR, filename);

    await fs.mkdir(PHOTO_DIR, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    await fs.writeFile(filePath, Buffer.concat(chunks));

    return res.status(201).json({ ok: true, photoUrl: `${PHOTO_URL_BASE}/${filename}` });
  } catch (err) {
    return res.status(500).json({ error: 'Photo upload failed', message: String(err) });
  }
}

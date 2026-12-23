import fs from 'fs/promises';
import path from 'path';
import type { Request, Response } from 'express';

const LOGOS_DIR = '/gcs-bucket-vol/logos';

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId = req.body.tenantId?.replace(/[^a-zA-Z0-9_-]/g, '');
    const file = (req as any).file;

    if (!tenantId || !file) {
      return res.status(400).json({ error: 'Missing tenantId or logo file' });
    }

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.mimetype)) {
      return res.status(400).json({ error: 'Unsupported image format' });
    }

    await fs.mkdir(LOGOS_DIR, { recursive: true });
    const ext = file.mimetype === 'image/png' ? 'png' : 'jpg';
    const filename = `${tenantId}-v${Date.now()}.${ext}`;
    const filePath = path.join(LOGOS_DIR, filename);

    await fs.writeFile(filePath, file.buffer);
    await fs.writeFile(path.join(LOGOS_DIR, `${tenantId}.latest`), filename, 'utf8');

    return res.status(200).json({
      success: true,
      logoUrl: `/api/tenant-logo/${tenantId}?v=${Date.now()}`,
    });
  } catch (err) {
    console.error('Logo upload failed:', err);
    return res.status(500).json({ error: 'Failed to save tenant logo' });
  }
}

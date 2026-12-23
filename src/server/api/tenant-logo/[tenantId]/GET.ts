import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import type { Request, Response } from 'express';

const LOGOS_DIR = '/gcs-bucket-vol/logos';

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId = req.params.tenantId?.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!tenantId) {
      return res.status(400).send('Invalid tenantId');
    }

    const pointerPath = path.join(LOGOS_DIR, `${tenantId}.latest`);
    const filename = (await fsPromises.readFile(pointerPath, 'utf8')).trim();
    const filePath = path.join(LOGOS_DIR, filename);

    const contentType = filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');

    fs.createReadStream(filePath).pipe(res);
  } catch {
    return res.redirect(302, '/logo.png');
  }
}

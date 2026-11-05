// Demo endpoint removed. File kept to prevent accidental re-import crashes.
import type { Request, Response } from 'express';
export default function handler(_req: Request, res: Response) {
  res.status(410).json({ error: 'Gone', message: 'Demo endpoint removed.' });
}

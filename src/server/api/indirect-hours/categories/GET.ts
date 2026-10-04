import type { Request, Response } from 'express';
import { INDIRECT_CATEGORIES } from '../clock-in/POST.js';

export default async function handler(_req: Request, res: Response) {
  return res.json({ categories: INDIRECT_CATEGORIES });
}

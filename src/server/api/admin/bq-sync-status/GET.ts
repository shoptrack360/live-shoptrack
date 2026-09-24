import type { Request, Response } from 'express';
import { getBqSyncStats } from '../../../bigquery-sync/scheduler.js';

export default function handler(_req: Request, res: Response) {
  res.json(getBqSyncStats());
}

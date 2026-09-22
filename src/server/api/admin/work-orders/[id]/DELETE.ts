/**
 * DELETE /api/admin/work-orders/:id — BLOCKED
 *
 * Records are immutable. Work order entries cannot be deleted by anyone.
 * Use the PUT endpoint to deactivate an entry instead.
 */
import type { Request, Response } from 'express';

export default async function handler(_req: Request, res: Response) {
  res.status(405).json({
    error: 'Records are immutable — work order entries cannot be deleted.',
    hint:  'To close a work order, use PUT to set active=false.',
  });
}

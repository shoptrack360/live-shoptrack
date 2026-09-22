/**
 * DELETE /api/admin/aircraft/:id — BLOCKED
 *
 * Records are immutable. Aircraft registry entries cannot be deleted by anyone.
 * Use the PUT endpoint to deactivate an entry instead.
 */
import type { Request, Response } from 'express';

export default async function handler(_req: Request, res: Response) {
  res.status(405).json({
    error: 'Records are immutable — aircraft entries cannot be deleted.',
    hint:  'To retire an aircraft, use PUT to set active=false.',
  });
}

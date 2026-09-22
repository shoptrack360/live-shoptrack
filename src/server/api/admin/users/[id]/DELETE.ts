/**
 * DELETE /api/admin/users/:id — BLOCKED
 *
 * Records are immutable. User accounts cannot be deleted by anyone.
 * Use the PUT endpoint to set active=false to deactivate a user instead.
 */
import type { Request, Response } from 'express';

export default async function handler(_req: Request, res: Response) {
  res.status(405).json({
    error: 'Records are immutable — user accounts cannot be deleted.',
    hint:  'To disable a user, use PUT to set active=false.',
  });
}

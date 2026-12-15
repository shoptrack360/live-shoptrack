/**
 * Datastream Bearer Token Middleware
 *
 * Validates the Authorization: Bearer <token> header on all
 * /api/export/* and /api/datastream/* routes.
 *
 * Google Cloud Datastream sends this token in every request when
 * configured in the connection profile's HTTP headers.
 *
 * Secret: DATASTREAM_BEARER_TOKEN (set in Settings → Secrets)
 */
import type { Request, Response, NextFunction } from 'express';
import { getSecret } from '#airo/secrets';

export function datastreamAuth(req: Request, res: Response, next: NextFunction): void {
  const token = getSecret('DATASTREAM_BEARER_TOKEN');

  // If the secret is not yet configured, block all requests with a clear error
  if (!token) {
    res.status(503).json({
      error: 'Datastream integration not configured',
      hint: 'Set DATASTREAM_BEARER_TOKEN in Settings → Secrets',
    });
    return;
  }

  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header' });
    return;
  }

  const provided = authHeader.slice(7).trim();
  // eslint-disable-next-line security/detect-possible-timing-attacks
  if (provided !== token) {
    res.status(403).json({ error: 'Invalid bearer token' });
    return;
  }

  next();
}

/**
 * POST /api/datastream/notify
 * Webhook receiver for Google Cloud Datastream push notifications.
 *
 * Datastream sends event payloads here when:
 *  - A stream starts/stops/errors
 *  - A table sync falls behind (lag alert)
 *  - A connection profile test fails
 *
 * Authentication: DATASTREAM_WEBHOOK_SECRET compared against
 * the X-Datastream-Signature header (or Authorization: Bearer).
 *
 * All events are written to datastream_sync_log for the
 * Phase 2 Sync Status panel in /admin.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { datastreamSyncLog } from '../../../db/schema.js';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const secret = getSecret('DATASTREAM_WEBHOOK_SECRET');

    if (!secret) {
      res.status(503).json({
        error: 'Webhook not configured',
        hint: 'Set DATASTREAM_WEBHOOK_SECRET in Settings → Secrets',
      });
      return;
    }

    // Validate signature — Datastream sends the secret in the
    // X-Datastream-Signature header or as a Bearer token
    const sig =
      (req.headers['x-datastream-signature'] as string | undefined) ||
      (req.headers['authorization'] as string | undefined)?.replace('Bearer ', '');

    if (!sig || sig !== secret) {
      res.status(403).json({ error: 'Invalid webhook signature' });
      return;
    }

    const body = req.body as Record<string, unknown>;

    // Extract table name and event type from the Datastream payload
    // Datastream notification shape varies — we handle both stream-level
    // and table-level events gracefully
    const tableName =
      (body.tableName as string) ||
      (body.table as string) ||
      (body.streamName as string) ||
      'unknown';

    const eventType =
      (body.eventType as string) ||
      (body.type as string) ||
      'webhook';

    const message =
      (body.message as string) ||
      (body.error as string) ||
      JSON.stringify(body).slice(0, 500);

    await db.insert(datastreamSyncLog).values({
      tableName,
      eventType,
      message,
      triggeredBy: 'webhook',
      statusCode: 200,
    });

    console.log('datastream.webhook.received', { tableName, eventType });

    res.json({ ok: true, received: { tableName, eventType } });
  } catch (err) {
    console.error('datastream.webhook.error', err);
    res.status(500).json({ error: 'Webhook processing failed', message: String(err) });
  }
}

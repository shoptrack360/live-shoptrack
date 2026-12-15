/**
 * Cloud Run bootstrap — writes /local/config.json from env vars so that
 * the legacy config.ts loader (TREAT AS IMMUTABLE) does not crash on startup.
 *
 * config.ts reads from $NOMAD_TASK_DIR/config.json (defaults to /local/config.json).
 * On Cloud Run that file does not exist, so we create it here before the
 * server bundle is imported.
 *
 * config.ts expects: { DATABASE: { VALUE: { HOST, PORT, USERNAME, PASSWORD, NAME } } }
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const configDir  = process.env.NOMAD_TASK_DIR || '/local';
const configPath = join(configDir, 'config.json');

const host     = process.env.DB_HOST;
const user     = process.env.DB_USER;
const password = process.env.DB_PASSWORD;
const database = process.env.DB_NAME;
const port     = process.env.DB_PORT ?? '3306';

if (!host || !user || !password || !database) {
  console.error('[bootstrap] FATAL: Missing required DB env vars (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME)');
  process.exit(1);
}

const configPayload = {
  DATABASE: {
    VALUE: {
      HOST: host,
      PORT: port,
      USERNAME: user,
      PASSWORD: password,
      NAME: database,
    },
  },
};

try {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  mkdirSync(configDir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  writeFileSync(configPath, JSON.stringify(configPayload, null, 2), 'utf-8');
  console.log(`[bootstrap] Wrote ${configPath} (host=${host}, db=${database})`);
} catch (err) {
  console.error('[bootstrap] Failed to write config.json:', err);
  process.exit(1);
}

// Now import the server bundle — config.ts will find the file and succeed.
await import('./dist/server.bundle.mjs');

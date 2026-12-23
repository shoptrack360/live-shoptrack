import { db } from '../src/server/db/index.js';

async function run() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS portal_sessions (
      token VARCHAR(64) NOT NULL PRIMARY KEY,
      tenant_id INT NOT NULL,
      username VARCHAR(128) NOT NULL,
      role VARCHAR(32) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_portal_sessions_expires (expires_at)
    )
  `);
  console.log('portal_sessions table created');
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(1); });

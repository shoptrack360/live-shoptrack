import { db } from '../src/server/db/client.js';

async function run() {
  await db.execute(`CREATE TABLE IF NOT EXISTS tooling_certifications (
    id INT PRIMARY KEY AUTO_INCREMENT,
    tool_id VARCHAR(64) NOT NULL UNIQUE,
    tool_name VARCHAR(128) NOT NULL,
    description VARCHAR(255),
    certification_date VARCHAR(16),
    expiry_date VARCHAR(16),
    certified_by VARCHAR(128),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('tooling_certifications OK');

  await db.execute(`CREATE TABLE IF NOT EXISTS employee_training (
    id INT PRIMARY KEY AUTO_INCREMENT,
    training_id VARCHAR(64) NOT NULL UNIQUE,
    employee_name VARCHAR(128) NOT NULL,
    badge_number VARCHAR(32) NOT NULL,
    training_type VARCHAR(128) NOT NULL,
    completion_date VARCHAR(16),
    expiry_date VARCHAR(16),
    instructor VARCHAR(128),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log('employee_training OK');

  process.exit(0);
}

run().catch(err => { console.error(err); process.exit(1); });

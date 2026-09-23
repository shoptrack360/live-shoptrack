import { db } from '../src/server/db/client.ts';
import { sql } from 'drizzle-orm';

async function run() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ncr_workflow (
      id INT PRIMARY KEY AUTO_INCREMENT,
      ncr_number VARCHAR(32) NOT NULL UNIQUE,
      aircraft_sn VARCHAR(64) NOT NULL,
      task_number VARCHAR(64) NOT NULL,
      work_order VARCHAR(64),
      nc_description TEXT,
      nc_type VARCHAR(64),
      severity VARCHAR(32),
      step1_signed_by VARCHAR(128),
      step1_signed_at TIMESTAMP NULL,
      nc_detailed_desc TEXT,
      step2_signed_by VARCHAR(128),
      step2_signed_at TIMESTAMP NULL,
      disposition VARCHAR(64),
      disposition_notes TEXT,
      root_cause_category VARCHAR(64),
      root_cause_description TEXT,
      step3_signed_by VARCHAR(128),
      step3_signed_at TIMESTAMP NULL,
      corrective_action TEXT,
      responsible_party VARCHAR(128),
      due_date VARCHAR(16),
      step4_signed_by VARCHAR(128),
      step4_signed_at TIMESTAMP NULL,
      tech_stamp VARCHAR(64),
      step5_signed_by VARCHAR(128),
      step5_signed_at TIMESTAMP NULL,
      qa_approval_stamp VARCHAR(64),
      step6_signed_by VARCHAR(128),
      step6_signed_at TIMESTAMP NULL,
      current_step INT NOT NULL DEFAULT 1,
      ncr_status VARCHAR(32) NOT NULL DEFAULT 'OPEN',
      supersedes VARCHAR(32),
      superseded_by VARCHAR(32),
      initiated_by VARCHAR(128) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('ncr_workflow OK');

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS rec_ncr_forms (
      id INT PRIMARY KEY AUTO_INCREMENT,
      rec_ncr_number VARCHAR(32) NOT NULL UNIQUE,
      po_number VARCHAR(64) NOT NULL,
      kit_number VARCHAR(64) NOT NULL,
      part_number VARCHAR(64) NOT NULL,
      part_description VARCHAR(255),
      lot_number VARCHAR(64),
      serial_number VARCHAR(64),
      quantity INT NOT NULL DEFAULT 1,
      initiated_by VARCHAR(128) NOT NULL,
      nc_type VARCHAR(64),
      severity VARCHAR(32),
      nc_description TEXT,
      step1_signed_by VARCHAR(128),
      step1_signed_at TIMESTAMP NULL,
      nc_detailed_desc TEXT,
      step2_signed_by VARCHAR(128),
      step2_signed_at TIMESTAMP NULL,
      disposition VARCHAR(64),
      disposition_notes TEXT,
      root_cause_category VARCHAR(64),
      root_cause_description TEXT,
      step3_signed_by VARCHAR(128),
      step3_signed_at TIMESTAMP NULL,
      corrective_action TEXT,
      responsible_party VARCHAR(128),
      due_date VARCHAR(16),
      step4_signed_by VARCHAR(128),
      step4_signed_at TIMESTAMP NULL,
      tech_stamp VARCHAR(64),
      step5_signed_by VARCHAR(128),
      step5_signed_at TIMESTAMP NULL,
      qa_approval_stamp VARCHAR(64),
      step6_signed_by VARCHAR(128),
      step6_signed_at TIMESTAMP NULL,
      current_step INT NOT NULL DEFAULT 1,
      ncr_status VARCHAR(32) NOT NULL DEFAULT 'OPEN',
      supersedes VARCHAR(32),
      superseded_by VARCHAR(32),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('rec_ncr_forms OK');
  process.exit(0);
}

run().catch(e => { console.error(e.message); process.exit(1); });

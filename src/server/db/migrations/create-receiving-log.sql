-- Receiving Log table — full intake tracker
-- PO # required (nothing received without PO), Kit # optional, Part # required
-- result: PASS | FAIL | HOLD
-- rncr_number: populated when a RNCR is opened from this record

CREATE TABLE IF NOT EXISTS receiving_log (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  log_id           VARCHAR(64)  NOT NULL UNIQUE,
  inspector_name   VARCHAR(128) NOT NULL,
  inspector_stamp  VARCHAR(32)  NOT NULL,
  po_number        VARCHAR(64)  NOT NULL,
  kit_number       VARCHAR(64)  NULL,
  part_number      VARCHAR(64)  NOT NULL,
  part_description VARCHAR(255) NULL,
  quantity         INT          NOT NULL DEFAULT 1,
  lot_number       VARCHAR(64)  NULL,
  serial_number    VARCHAR(64)  NULL,
  condition_notes  TEXT         NULL,
  result           VARCHAR(8)   NOT NULL,
  rncr_number      VARCHAR(32)  NULL,
  created_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);

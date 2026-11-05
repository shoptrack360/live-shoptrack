// Migration applied 2026-11-05. Column changes made:
// - receiving_log.part_number: NOT NULL → NULL
// - receiving_log.result: varchar(8) → varchar(16)
// - receiving_log.inspector_stamp: fallback 'N/A' for admin roles (code-level)
export {};

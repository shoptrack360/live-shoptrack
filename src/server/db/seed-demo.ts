/**
 * seed-demo.ts
 *
 * All demo/seed data rows have been cleared as part of the clean-slate
 * practice run (October 2026). Real client data is imported via the
 * Admin → Bulk Import panel.
 *
 * This file intentionally seeds NO rows. The seedDemoData() function
 * is a no-op and safe to call on every server startup.
 *
 * Tables managed via Bulk Import (all empty until Admin imports):
 *   - tasks
 *   - task_planning          (product structure template + per-aircraft rows)
 *   - task_timesheets
 *   - qa_task_approvals
 *   - qa_ncr_reports
 *   - ncr_log
 *   - rec_ncr_log
 *   - receiving_inspection
 *   - work_orders
 *   - wo_timesheets
 *   - tooling_certifications
 *   - employee_training
 *   - inventory_tracker
 *   - team_hours
 *   - aircraft_summary
 *
 * Tables NOT managed here (populated via app usage or other flows):
 *   - aircraft                (28 real S/Ns — managed via Aircraft Registry)
 *   - tenants / users / user_passkeys  (auth — never seeded here)
 */

export async function seedDemoData(): Promise<void> {
  // No-op — all data is imported via Admin → Bulk Import.
}

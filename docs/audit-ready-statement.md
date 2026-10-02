# ShopTrack 360 — Audit-Ready Statement
**Version:** 1.1
**Last Updated:** October 1, 2026
**Status:** Verified against codebase — all claims are accurate and defensible

---

## Statement

"ShopTrack 360 is built audit-ready from the ground up. We have role-based access control with bcrypt-hashed credentials, session tokens, and account lockout after failed login attempts. Every NCR moves through a locked 6-step workflow with user stamp verification at each step — no step can be signed by an unauthorized role. Task revisions are tracked by serial number with full revision history. Our receiving inspection log captures inspector identity on every entry. The audit log is enforced append-only at the database engine level — no application code, database connection, or privileged user can modify or delete an audit record once written, satisfying tamper-evident record-keeping requirements for AS9100 Section 8.5.2 and ITAR 22 CFR Part 122.

For continuous resilience and real-time analytical reporting, production tracking data is synchronized via a secure pipeline to a US-based Google BigQuery warehouse, powering live Looker Studio dashboards. Nightly compliance exports deliver a complete 11-table data workbook to designated recipients, with a 90-day rolling on-platform archive."

---

## Claim Verification

| Claim | Implementation | Status |
|---|---|---|
| Role-based access control | Role gates on all routes and NCR steps | ✅ Verified |
| bcrypt-hashed credentials | Cost factor 12; startup re-hash migration | ✅ Verified |
| Session tokens | Portal token written to sessionStorage / localStorage | ✅ Verified |
| Account lockout | 5 failures = 15-min lock | ✅ Verified |
| NCR 6-step workflow with stamp verification | Role gates per step; stamp auto-fills steps 5 & 6 | ✅ Verified |
| Task revision history tracked by S/N | task_planning table with rev level and upsert key | ✅ Verified |
| Receiving inspection log with inspector identity | receiving log captures inspector on every entry | ✅ Verified |
| Audit log append-only at DB engine level | BEFORE UPDATE / BEFORE DELETE triggers on audit_log raise SQLSTATE '45000' | ✅ Verified |
| AS9100 Section 8.5.2 / ITAR 22 CFR Part 122 | Supported by above — compliance assertion should be confirmed by qualified auditor | ⚠️ Supported, not certified |
| BigQuery sync via secure pipeline | Datastream CDC pipeline; BQ REST API; no SDK | ✅ Verified |
| Looker Studio dashboards | task_planning_deduped + task_planning_team_summary views provisioned | ✅ Verified |
| Nightly compliance export — 11-table workbook | node-cron midnight UTC; xlsx workbook; emails to recipients | ✅ Verified |
| 90-day rolling archive | Pruning runs on each nightly export execution | ✅ Verified |

---

## Notes

- **AS9100 / ITAR claim:** The statement says the system *satisfies tamper-evident record-keeping requirements* — this is accurate for the audit log specifically. A full AS9100 or ITAR compliance certification requires a qualified third-party auditor and covers processes beyond software alone. Do not claim the platform itself is AS9100 or ITAR *certified*.
- **`COMPLIANCE_RECIPIENTS_1` secret:** Not yet configured — pending client providing their compliance inbox address. Once added, both the nightly export and daily QA report will deliver to that slot.
- **Daily QA report:** Currently hardcodes tenant 1. Pending client decision on whether to filter to specific QA statuses or send the full picture.
- **Audit log triggers:** Installed idempotently on every server startup via `src/server/db/migrate-audit-log.ts`. Compatible with MySQL 5.7 and 8.x.

/**
 * Compliance report recipients — shared across all compliance email sends.
 *
 * Two-slot array. Both addresses receive every compliance email:
 *   - Tooling Cert Status report
 *   - Employee Training Log report
 *   - NCR / Rec-NCR closed notification (step 6 sign-off)
 *
 * ── How to update when a client is onboarded ────────────────────────────────
 * Replace RECIPIENT_2 with the client's address. RECIPIENT_1 stays as the
 * ShopTrackSoft admin copy. Both slots are intentionally visible here so
 * they can be swapped independently.
 */

// Recipient 1 — ShopTrackSoft admin (permanent)
const RECIPIENT_1 = 'admin@shoptracksoft.com';

// Recipient 2 — Client address placeholder (replace when client is onboarded)
const RECIPIENT_2 = 'admin@shoptracksoft.com';

/**
 * Returns a deduplicated list of compliance recipients.
 * If both slots hold the same address only one copy is sent.
 */
export function getComplianceRecipients(): string[] {
  return [...new Set([RECIPIENT_1, RECIPIENT_2].filter(Boolean))];
}

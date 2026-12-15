/**
 * NCR shared types used across the NCR workflow page and its sub-components.
 */

export type NcrType = 'shop' | 'rec';

/**
 * NCR Origin — drives required fields on the initiation form.
 *   aircraft_work  — serialized aircraft work; Aircraft S/N + Task # required
 *   component_mfg  — build-to-stock component MFG WO; WO # required, no S/N yet
 */
export type NcrOrigin = 'aircraft_work' | 'component_mfg';

export type NcrRole =
  | 'inspector'
  | 'manufacturing_engineer'
  | 'mrb_engineer'
  | 'qa'
  | 'admin';

export interface NcrSession {
  username: string;
  role: NcrRole;
  stampNumber: string | null;
}

// ── Shop NCR (ncr_workflow) ───────────────────────────────────────────────────

export interface ShopNcr {
  id: number;
  ncrNumber: string;
  ncrOrigin: NcrOrigin | null;
  aircraftSN: string;
  taskNumber: string | null;
  workOrder: string | null;
  ncDescription: string | null;
  ncType: string | null;
  severity: string | null;
  step1SignedBy: string | null;
  step1SignedAt: string | null;
  ncDetailedDesc: string | null;
  step2SignedBy: string | null;
  step2SignedAt: string | null;
  disposition: string | null;
  dispositionNotes: string | null;
  rootCauseCategory: string | null;
  rootCauseDescription: string | null;
  step3SignedBy: string | null;
  step3SignedAt: string | null;
  correctiveAction: string | null;
  responsibleParty: string | null;
  dueDate: string | null;
  step4SignedBy: string | null;
  step4SignedAt: string | null;
  techStamp: string | null;
  step5SignedBy: string | null;
  step5SignedAt: string | null;
  qaApprovalStamp: string | null;
  step6SignedBy: string | null;
  step6SignedAt: string | null;
  currentStep: number;
  ncrStatus: string;
  supersedes: string | null;
  supersededBy: string | null;
  initiatedBy: string;
  photoUrls: string[] | null;
  createdAt: string | null;
}

// ── Receiving NCR (rec_ncr_forms) ─────────────────────────────────────────────

export interface RecNcr {
  id: number;
  recNcrNumber: string;
  poNumber: string;
  recPath: 'kit' | 'part';
  kitNumber: string | null;
  partNumber: string | null;
  partDescription: string | null;
  lotNumber: string | null;
  serialNumber: string | null;
  quantity: number;
  initiatedBy: string;
  ncType: string | null;
  severity: string | null;
  ncDescription: string | null;
  step1SignedBy: string | null;
  step1SignedAt: string | null;
  ncDetailedDesc: string | null;
  step2SignedBy: string | null;
  step2SignedAt: string | null;
  disposition: string | null;
  dispositionNotes: string | null;
  rootCauseCategory: string | null;
  rootCauseDescription: string | null;
  step3SignedBy: string | null;
  step3SignedAt: string | null;
  correctiveAction: string | null;
  responsibleParty: string | null;
  dueDate: string | null;
  step4SignedBy: string | null;
  step4SignedAt: string | null;
  techStamp: string | null;
  step5SignedBy: string | null;
  step5SignedAt: string | null;
  qaApprovalStamp: string | null;
  step6SignedBy: string | null;
  step6SignedAt: string | null;
  currentStep: number;
  ncrStatus: string;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string | null;
}

export type AnyNcr = ShopNcr | RecNcr;

// ── Helpers ───────────────────────────────────────────────────────────────────

export function getNcrNumber(ncr: AnyNcr): string {
  return 'ncrNumber' in ncr ? ncr.ncrNumber : ncr.recNcrNumber;
}

/** Status → badge colour token */
export function statusColor(status: string, step: number): string {
  if (status === 'CLOSED')      return 'hsl(var(--portal-status-blue))';   // Closed   — Blue
  if (status === 'SUPERSEDED')  return 'hsl(var(--muted-foreground))';
  if (step === 1)               return 'hsl(var(--portal-status-red))';    // Description — Red
  if (step === 2)               return 'hsl(var(--metrics-chart-orange))'; // Mfg Eng     — Orange
  if (step === 3)               return 'hsl(var(--portal-status-amber))';  // MRB Eng     — Amber
  if (step === 4)               return 'hsl(var(--metrics-chart-teal))';   // Mfg Plan    — Teal
  if (step === 5)               return 'hsl(var(--metrics-chart-purple))';  // Correction  — Purple
  return 'hsl(var(--portal-status-green))';                                // QA Appr     — Green
}

export function statusLabel(status: string, step: number): string {
  if (status === 'CLOSED') return 'Closed';
  if (status === 'SUPERSEDED') return 'Superseded';
  if (status === 'STEP4_SIGNED') return 'Awaiting Tech';
  const labels: Record<number, string> = {
    1: 'Step 1 — Description',
    2: 'Step 2 — Mfg Eng',
    3: 'Step 3 — MRB Eng',
    4: 'Step 4 — Mfg Plan',
    5: 'Step 5 — Correction',
    6: 'Step 6 — QA Appr',
  };
  // eslint-disable-next-line security/detect-object-injection
  return labels[step] ?? `Step ${step}`;
}

export const NC_TYPES = [
  'Dimensional',
  'Material',
  'Process',
  'Documentation',
  'Workmanship',
  'Foreign Object Damage',
  'Other',
];

export const SEVERITIES = ['Critical', 'Major', 'Minor'];

export const DISPOSITIONS = [
  'Use As Is',
  'Rework',
  'Repair',
  'Scrap',
  'Return to Vendor',
  'Pending Engineering Review',
];

export const ROOT_CAUSE_CATEGORIES = [
  'Human Error',
  'Process Deficiency',
  'Material Defect',
  'Equipment / Tooling',
  'Design / Engineering',
  'Supplier',
  'Environmental',
  'Unknown',
];

export function formatDT(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

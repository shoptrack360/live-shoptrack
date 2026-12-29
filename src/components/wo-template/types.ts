/**
 * Shared types for the WO Planner module.
 */

export type WoType = 'mro' | 'mfg';

export interface WoTemplate {
  id: number;
  woNumber: string;
  woType: WoType;
  // Header
  workOrderNumber: string;
  aircraftSN: string;
  taskNumber: string;
  revLevel: string | null;
  // MRO-only header fields
  serialNumberEffectivity: string | null;
  mroManager: string | null;
  targetCompletionDate: string | null;
  // Mfg-only header fields
  assemblyNumber: string | null;
  assemblyRevLevel: string | null;
  // Shared header
  plannedDate: string | null;
  initiatedBy: string;
  // Step 1
  woDescription: string | null;
  step1SignedBy: string | null;
  step1SignedAt: string | null;
  // Step 2
  scopeNotes: string | null;
  estimatedHours: string | null;
  plannedSteps: string | null;           // JSON: [{seq, description}]
  maintenanceManual: string | null;
  maintenanceManualNumber: string | null;
  chapters: string | null;               // JSON: [{seq, description}]
  drawings: string | null;               // JSON: [{seq, description}]
  specialTooling: string | null;         // JSON: [{seq, description}] (tools list)
  step2SignedBy: string | null;
  step2SignedAt: string | null;
  // Step 3
  parts: string | null;                  // JSON: [{seq, partNumber, description, quantity}]
  partsNotes: string | null;
  materialCertsRequired: string | null;
  step3SignedBy: string | null;
  step3SignedAt: string | null;
  // Step 4
  stepExecutions: string | null;         // JSON: [{seq, description, techNotes, techStamp, qaStamp}]
  completionNotes: string | null;
  actualHours: string | null;
  techStamp: string | null;
  step4SignedBy: string | null;
  step4SignedAt: string | null;
  // Step 5
  qa1Result: string | null;
  qa1Notes: string | null;
  qa1Stamp: string | null;
  step5SignedBy: string | null;
  step5SignedAt: string | null;
  // Step 6
  qaFinalResult: string | null;
  qaFinalNotes: string | null;
  qaFinalStamp: string | null;
  step6SignedBy: string | null;
  step6SignedAt: string | null;
  // Step 7
  closeOutNotes: string | null;
  supervisorStamp: string | null;
  step7SignedBy: string | null;
  step7SignedAt: string | null;
  // State
  currentStep: number;
  woStatus: string;
  createdAt: string | null;
}

export interface WoSession {
  username: string;
  role: string;
  stampNumber?: string;
}

// ── Tracker data pulled from wo_tracker + qa_inspections ─────────────────────
export interface WoTrackerRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  workOrderNumber: string;
  aircraftSN: string | null;
  stepNumber: string;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
  qaStatus: string;
}

export interface QaInspRow {
  id: number;
  inspectionId: string;
  inspectorName: string;
  inspectorStamp: string;
  inspectionType: string;
  aircraftSN: string | null;
  taskNumber: string | null;
  workOrderNumber: string | null;
  stepNumber: string | null;
  result: string;
  ncrRequired: boolean;
  ncrType: string | null;
  notes: string | null;
  createdAt: string | null;
}

export interface TrackerData {
  trackerRows: WoTrackerRow[];
  qaRows: QaInspRow[];
}

// ── Status helpers ────────────────────────────────────────────────────────────
export function woStatusLabel(status: string): string {
  const map: Record<string, string> = {
    OPEN:             'Open',
    STEP4_SIGNED:     'Tech Signed',
    QA1_PASSED:       'QA1 Approved',
    QA1_FAILED:       'QA1 Failed',
    FINAL_APPROVED:   'Final Approved',
    FINAL_REJECTED:   'Final Rejected',
    CLOSED:           'Closed',
  };
  // eslint-disable-next-line security/detect-object-injection
  return map[status] ?? status;
}

export function woStatusColor(status: string): string {
  switch (status) {
    case 'OPEN':           return 'hsl(var(--muted-foreground))';
    case 'STEP4_SIGNED':   return 'hsl(var(--info, 210 100% 56%))';
    case 'QA1_PASSED':     return 'hsl(var(--primary))';
    case 'QA1_FAILED':     return 'hsl(var(--destructive))';
    case 'FINAL_APPROVED': return 'hsl(var(--success, 142 71% 45%))';
    case 'FINAL_REJECTED': return 'hsl(var(--destructive))';
    case 'CLOSED':         return 'hsl(var(--success, 142 71% 45%))';
    default:               return 'hsl(var(--muted-foreground))';
  }
}

export function formatDT(v: string | null | undefined): string {
  if (!v) return '—';
  try { return new Date(v).toLocaleString('en-US'); } catch { return v; }
}

/**
 * Formats a stored date string (YYYY-MM-DD or ISO) to MM/DD/YYYY for display.
 * Treats the value as a local date to avoid UTC-offset day shifts.
 */
export function formatDateMMDDYYYY(v: string | null | undefined): string {
  if (!v) return '—';
  // Handle plain YYYY-MM-DD without time — parse as local to avoid UTC shift
  const plain = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (plain) {
    const [, y, m, d] = plain;
    return `${m}/${d}/${y}`;
  }
  try {
    const dt = new Date(v);
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  } catch { return v; }
}

// ── Role gates per step ───────────────────────────────────────────────────────
export const WO_STEP_ROLE_GATES: Record<number, string[]> = {
  1: ['inspector', 'manufacturing_engineer', 'admin', 'system', 'owner'],
  2: ['manufacturing_engineer', 'admin', 'system', 'owner'],
  3: ['manufacturing_engineer', 'admin', 'system', 'owner'],
  4: ['tech', 'manufacturing_engineer', 'admin', 'system', 'owner'],
  5: ['qa', 'admin', 'system', 'owner'],
  6: ['qa', 'admin', 'system', 'owner'],
  7: ['admin', 'system', 'owner'],
};

export const WO_STEP_LABELS: Record<number, string> = {
  1: 'WO Initiation',
  2: 'Planning Review',
  3: 'Parts & Materials',
  4: 'Tech Execution',
  5: 'QA Inspection #1',
  6: 'QA Final Sign-Off',
  7: 'Supervisor Close-Out',
};

export const WO_STEP_ROLE_LABELS: Record<number, string> = {
  1: 'Inspector / Mfg Engineer / Admin',
  2: 'Manufacturing Engineer',
  3: 'Manufacturing Engineer',
  4: 'Technician / Mfg Engineer',
  5: 'QA Inspector',
  6: 'QA Inspector',
  7: 'Supervisor / Admin',
};

// ── Mfg-specific step labels (Sections 1–3 differ; 4–6 shared; no Section 7) ─
export const MFG_STEP_LABELS: Record<number, string> = {
  1: 'WO Initiation',
  2: 'Planning Review',
  3: 'Parts & Materials',
  4: 'Tech Execution',
  5: 'QA Inspection #1',
  6: 'QA Final Sign-Off',
};

// ── Mfg drawing item (two sub-fields) ────────────────────────────────────────
export interface MfgDrawingItem {
  seq: number;
  drawingNumber: string;
  revLevel: string;
}

// ── Mfg tooling item (two sub-fields) ────────────────────────────────────────
export interface MfgToolingItem {
  seq: number;
  toolingNumber: string;
  description: string;
}

import React, { useState } from 'react';

// ── Types ──────────────────────────────────────────────────────────────────────
interface Section {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  steps: { label: string; detail: string }[];
  footer?: string;
}

// ── All instruction sections ───────────────────────────────────────────────────
const SECTIONS: Section[] = [
  {
    id: 'onboarding',
    icon: '📥',
    title: 'Client Onboarding — CSV Import Workflow',
    subtitle: 'Follow this order every time you onboard a new client. Importing out of order may cause reference errors.',
    steps: [
      {
        label: 'Step 1 — Receive the completed CSV files from the client',
        detail: 'The client will reply to the data request email with all 8 completed CSV files attached. Save them to a folder on your computer before proceeding.'
      },
      {
        label: 'Step 2 — Import Aircraft first',
        detail: 'Go to the Bulk Import tab. Click the ✈ Aircraft button, upload 1-aircraft.csv, review the preview, and click Import. All other files reference aircraft serial numbers — this must go in first.'
      },
      {
        label: 'Step 3 — Import Tasks second',
        detail: 'Click the 📋 Tasks button, upload 2-tasks.csv, and import. Task numbers are referenced by Task Planning and Employee Training files.'
      },
      {
        label: 'Step 4 — Import Users',
        detail: 'Click 👤 Users, upload 3-users.csv. Existing usernames are skipped automatically. New users are created with bcrypt-hashed passcodes.'
      },
      {
        label: 'Step 5 — Import Inventory',
        detail: 'Click 📦 Inventory, upload 4-inventory.csv. Existing aircraft + kit combinations are skipped. Status and stock are managed by the Inventory Tracker after import.'
      },
      {
        label: 'Step 6 — Import Task Planning',
        detail: 'Click 📊 Task Planning, upload 5-task-planning.csv. Only planned baselines are loaded — actual hours and productivity are tracked by the system.'
      },
      {
        label: 'Step 7 — Import Team Hours',
        detail: 'Click ⏱ Team Hours, upload 6-team-hours.csv. Planned hours per team per aircraft are set here; actuals are tracked by the system.'
      },
      {
        label: 'Step 8 — Import Tooling Certs',
        detail: 'Click 🔧 Tooling Certs, upload 7-tooling-certs.csv. Existing tool IDs are updated; new ones are inserted.'
      },
      {
        label: 'Step 9 — Import Employee Training',
        detail: 'Click 🎓 Employee Training, upload 8-employee-training.csv. Existing training IDs are updated; new records are inserted.'
      },
      {
        label: 'Step 10 — Verify using the Registry panels',
        detail: 'After all 8 imports, go to the Bulk Import tab and scroll down to the Registry panels. Use the search and refresh controls in each panel to confirm the data loaded correctly before handing the workspace over to the client.'
      }
    ],
    footer: 'Aircraft and Tasks must always be imported before any other file. If a client sends updated files later, re-import only the files that changed — existing records are skipped or updated safely.'
  },
  {
    id: 'qa-photo',
    icon: '📸',
    title: 'QA Inspection — Approval Photo Capture',
    subtitle: 'The photo capture step is optional and only appears when an inspection result is set to APPROVED.',
    steps: [
      {
        label: 'Step 1 — Open the QA Tracker and select an aircraft S/N',
        detail: 'Navigate to the QA Tracker module from the Workspace Hub. Select the aircraft S/N you are inspecting from the list.'
      },
      {
        label: 'Step 2 — Fill out the inspection form',
        detail: 'Enter your inspector name, stamp number, and inspection type. Select the inspection result.'
      },
      {
        label: 'Step 3 — Set the result to APPROVED to reveal the photo section',
        detail: 'When you select APPROVED, an optional "Approval Photo" section slides into view below the result field. If the result is not APPROVED, no photo section appears.'
      },
      {
        label: 'Step 4 — Capture or attach a photo (optional)',
        detail: 'Tap "Take Photo / Choose File." On mobile, this opens your device camera (rear-facing by default). On desktop, it opens a file picker. Select or capture your approval photo.'
      },
      {
        label: 'Step 5 — Review the preview and remove if needed',
        detail: 'A 72×72 thumbnail preview appears immediately. If you want a different photo, tap the red × Remove button to clear it and choose again.'
      },
      {
        label: 'Step 6 — Submit the inspection',
        detail: 'Tap Submit Inspection. If a photo is attached, the button shows "Uploading Photo…" first, then "Submitting…". Both steps complete automatically — do not close the modal during upload.'
      },
      {
        label: 'Step 7 — View the photo in the QA Live Data report',
        detail: 'After submission, the inspection appears in the QA Live Data report. The Photo column shows a 36×36 thumbnail. Tap it to open the full-size image in a new tab.'
      }
    ],
    footer: 'Photos are stored securely on the server. The photo URL is saved with the inspection record and is always accessible from the QA Live Data report.'
  },
  {
    id: 'user-roles',
    icon: '👥',
    title: 'User Roles & Module Access',
    subtitle: 'Each role controls which modules and features a user can access after login.',
    steps: [
      {
        label: 'owner — Master key login only',
        detail: 'Full Admin Panel access including System Status and Owner Credentials. Cannot be created via CSV import — set via OWNER_USERNAME / OWNER_PASSCODE secrets.'
      },
      {
        label: 'admin / system — Full workspace + Admin Panel',
        detail: 'Access to all workspace modules and the full Admin Panel, except System Status and Owner Credentials. Suitable for internal managers and system administrators.'
      },
      {
        label: 'helpdesk — Read-only workspace + Support KB',
        detail: 'Can view workspace data and access the Support tab in the Admin Panel. Cannot create, edit, or delete any records.'
      },
      {
        label: 'tech — Task timesheets and task module',
        detail: 'Access to the task timesheet entry module. Can log hours, mark rework, and view their own task assignments.'
      },
      {
        label: 'qa — QA Tracker module',
        detail: 'Access to the QA Tracker. Can submit inspections, capture approval photos, and view QA Live Data.'
      },
      {
        label: 'receiving — Receiving Inspection module',
        detail: 'Access to the Receiving Inspection module (Stage 1 of inventory workflow). Can log incoming parts and flag NCRs.'
      },
      {
        label: 'stockroom — Stockroom movement module',
        detail: 'Access to the Stockroom module (Stage 2 of inventory workflow). Can log kit movements and update stock status.'
      },
      {
        label: 'visitor — Demo sandbox (session-scoped)',
        detail: 'Full module access but all data is session-scoped and does not persist. Used for demos and client previews. Data resets on logout.'
      }
    ],
    footer: 'Roles are assigned during CSV import (3-users.csv) or manually in the User Access tab. A user can only hold one role at a time.'
  },
  {
    id: 'biometric-login',
    icon: '🪪',
    title: 'Biometric Login — Face ID / Touch ID (Passkey)',
    subtitle: 'Passkeys let you log in with Face ID or Touch ID instead of typing your passcode. Each user registers their own passkey from their own device after logging in normally.',
    steps: [
      {
        label: 'Step 1 — Log in normally with your Workspace ID and passcode',
        detail: 'Biometric registration requires an active portal session. Log in with your passcode first before registering a passkey.'
      },
      {
        label: 'Step 2 — Click "Register Passkey" in the workspace header',
        detail: 'Once logged in, you will see a "Register Passkey" button in the top-right area of the workspace header (next to Lock Session). Click it to start the registration.'
      },
      {
        label: 'Step 3 — Approve the biometric prompt on your device',
        detail: 'Your device will show a Face ID, Touch ID, or Windows Hello prompt. Approve it to register your passkey. The button will confirm "Passkey Saved" when complete.'
      },
      {
        label: 'Step 4 — Next login: enter your Workspace ID, then tap "Use Biometrics"',
        detail: 'On your next login, type your Workspace ID. A "Use Biometrics" button will appear automatically below the Authorize button. Tap it and approve the biometric prompt — no passcode needed.'
      },
      {
        label: 'Re-registering a passkey',
        detail: 'Each user can have one passkey at a time. If you register again (e.g. on a new device), the previous passkey is replaced. You can always fall back to your passcode if biometrics are unavailable.'
      }
    ],
    footer: 'Passkeys are device-bound. A passkey registered on your phone will not work on a different device. Each device needs its own registration. The passcode login always remains available as a fallback.'
  },
  {
    id: 'registry-panels',
    icon: '🗂',
    title: 'Registry Panels — Verify & Manage Imported Data',
    subtitle: 'All 8 registry panels live at the bottom of the Bulk Import tab. Each panel lets you search, refresh, and delete records for its data type. Use these after every import to confirm data loaded correctly. All panels are read + delete only — new records are created exclusively via CSV import.',
    steps: [
      {
        label: '✈ Aircraft Registry',
        detail: 'Shows: S/N, Model, Active status. Searchable by S/N or model. Delete triggers a two-step confirmation warning — any tasks, planning rows, or inventory linked to that S/N will lose their reference. New aircraft are added via the ✈ Aircraft import mode only.'
      },
      {
        label: '📋 Task Registry',
        detail: 'Shows: Task #, Rev Level, Description, Active status. Searchable by task number, rev level, or description. Use this to confirm all task numbers from 2-tasks.csv loaded correctly before importing Task Planning or Employee Training.'
      },
      {
        label: '👤 User Registry',
        detail: 'Shows: Username, Badge #, Stamp #, Role, Active status. Searchable by username, badge number, or role. Use this to verify users from 3-users.csv and confirm roles were assigned correctly.'
      },
      {
        label: '📦 Inventory Registry',
        detail: 'Shows: S/N, Item Name, Kit/Part #, PO #, Status, Stock. Searchable by S/N, item name, part number, or PO number. Use this to confirm inventory records from 4-inventory.csv loaded against the correct aircraft S/Ns.'
      },
      {
        label: '📅 Task Planning Registry',
        detail: 'Shows: S/N, Task #, Team, Planned Hours, Status. Searchable by S/N, task number, or team. Use this to confirm planned baselines from 5-task-planning.csv loaded correctly. Actual hours and productivity are tracked by the system — not set here.'
      },
      {
        label: '⏱ Team Hours Registry',
        detail: 'Shows: Team, S/N, Actual Hours, Planned Hours. Searchable by team or S/N. Use this to confirm team hour baselines from 6-team-hours.csv. Actual hours are tracked by the system after import.'
      },
      {
        label: '🔧 Tooling Certifications Registry',
        detail: 'Shows: Tool ID, Tool Name, Cert Date, Expiry Date, Certified By, Active status. Searchable by tool ID, tool name, or certified by. Use this to confirm tooling cert records from 7-tooling-certs.csv. Existing tool IDs are updated on re-import; new ones are inserted.'
      },
      {
        label: '🎓 Employee Training Registry',
        detail: 'Shows: Training ID, Employee Name, Badge #, Training Type, Task #, Completion Date, Expiry Date. Searchable by employee name, badge number, training type, or task number. Use this to confirm training records from 8-employee-training.csv. Existing training IDs are updated on re-import.'
      }
    ],
    footer: 'All deletes are permanent and cannot be undone from the UI. Always verify all 8 registry panels after a full client onboarding import before handing the workspace over to the client.'
  }
];

// ── Collapsible section ────────────────────────────────────────────────────────
function InstructionSection({ section }: { section: Section }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="rounded-lg border overflow-hidden"
      style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--card))' }}>

      {/* Header — full-row tap target */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-4 text-left gap-3"
        style={{ background: open ? 'hsl(var(--primary) / 0.08)' : 'transparent' }}>

        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xl flex-shrink-0">{section.icon}</span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
              {section.title}
            </p>
            <p className="text-xs mt-0.5 leading-snug" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {section.steps.length} steps
            </p>
          </div>
        </div>

        <span
          className="text-sm flex-shrink-0 font-bold px-3 py-1 rounded"
          style={{
            background: open ? 'hsl(var(--primary))' : 'hsl(var(--muted))',
            color: open ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))'
          }}>
          {open ? 'Hide ▲' : 'Show ▼'}
        </span>
      </button>

      {/* Body */}
      {open && (
        <div
          className="px-4 pb-5 border-t"
          style={{ borderColor: 'hsl(var(--primary) / 0.12)' }}>

          <p className="text-sm pt-4 pb-3 leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle}
          </p>

          <ol className="space-y-2">
            {section.steps.map((s, i) => (
              <li
                key={i}
                className="rounded-md p-3"
                style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
                <p className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
                  {s.label}
                </p>
                <p className="text-sm leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {s.detail}
                </p>
              </li>
            ))}
          </ol>

          {section.footer && (
            <div
              className="mt-4 rounded-md px-4 py-3"
              style={{ background: 'hsl(var(--primary) / 0.07)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              <p className="text-sm leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
                <span className="font-bold" style={{ color: 'hsl(var(--primary))' }}>Note: </span>
                {section.footer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main export ────────────────────────────────────────────────────────────────
export default function InstructionsTab() {
  return (
    <div className="space-y-3 max-w-3xl">
      <p className="text-sm pb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
        All operational guides for ShopTrack 360 admin workflows. Tap any section to expand.
      </p>
      {SECTIONS.map((s) => (
        <InstructionSection key={s.id} section={s} />
      ))}
    </div>
  );
}

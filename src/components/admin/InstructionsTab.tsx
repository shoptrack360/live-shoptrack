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
    id: 'aircraft-registry',
    icon: '✈',
    title: 'Aircraft Registry — Read & Delete Only',
    subtitle: 'The Aircraft Registry panel in the Bulk Import tab is the master S/N management console.',
    steps: [
      {
        label: 'What the registry shows',
        detail: 'All registered aircraft serial numbers (S/Ns) for the current tenant, including model and active status. Every other table in the system references aircraft by S/N.'
      },
      {
        label: 'How to search',
        detail: 'Use the search box at the top of the panel to filter by S/N or model. Results update as you type.'
      },
      {
        label: 'How to refresh',
        detail: 'Click the Refresh button to reload the list from the database. Use this after an import to confirm new S/Ns were added correctly.'
      },
      {
        label: 'How to delete an aircraft',
        detail: 'Click the red Delete button next to an S/N. A two-step confirmation warning appears — it explicitly states that any tasks, planning rows, or inventory linked to that S/N will lose their reference. Confirm only if you are certain the record should be removed.'
      },
      {
        label: 'How to add new aircraft',
        detail: 'New aircraft S/Ns are created exclusively through the ✈ Aircraft bulk import mode (CSV upload). You cannot add a new S/N directly from the registry panel.'
      }
    ],
    footer: 'Deleting an aircraft S/N is permanent and cannot be undone from the UI. Always verify in the Registry after import to confirm S/Ns loaded correctly.'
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

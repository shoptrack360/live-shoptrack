/**
 * /support-kb — Help Desk Knowledge Base
 *
 * Gated to helpdesk and admin roles via portal session stored in sessionStorage.
 * Provides how-to guides for every module in ShopTrack 360.
 */
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { support_kb } from 'virtual:content';

// ── Auth gate ──────────────────────────────────────────────────────────────────
const SESSION_TOKEN_KEY = 'lst_portal_token';
const SESSION_ROLE_KEY  = 'lst_portal_role';
const SESSION_USER_KEY  = 'lst_portal_user';
const ALLOWED_ROLES     = ['admin', 'helpdesk'];

function useKbAuth() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');

  useEffect(() => {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const role  = sessionStorage.getItem(SESSION_ROLE_KEY) ?? '';
    const user  = sessionStorage.getItem(SESSION_USER_KEY) ?? '';

    if (!token || !ALLOWED_ROLES.includes(role)) {
      setAllowed(false);
      return;
    }

    // Verify token is still valid against the server
    fetch('/api/portal/kpis', { headers: { 'X-Portal-Token': token } })
      .then(r => {
        if (r.ok) {
          setAllowed(true);
          setUsername(user);
        } else {
          setAllowed(false);
        }
      })
      .catch(() => setAllowed(false));
  }, []);

  return { allowed, username };
}

// ── KB content ────────────────────────────────────────────────────────────────
interface KbArticle {
  title: string;
  content: string[];
}

interface KbSection {
  id: string;
  icon: string;
  title: string;
  articles: KbArticle[];
}

const KB_SECTIONS: KbSection[] = [
  {
    id: 'portal',
    icon: '🏠',
    title: 'Portal & Login',
    articles: [
      {
        title: 'How to log in',
        content: [
          'Navigate to shoptrack360.com.',
          'Enter your username and passcode on the login screen.',
          'If you see "Account Locked", the account has had 5 failed attempts. Wait 15 minutes or ask Help Desk to reset the passcode.',
          'QR login is available on mobile — tap the QR tab and scan the code displayed on the workspace screen.',
        ],
      },
      {
        title: 'Passcode reset (Help Desk)',
        content: [
          'Go to Admin Panel → Support tab.',
          'Expand the Passcode Reset Tool section.',
          'Select the user from the dropdown and enter a new passcode (min 4 characters).',
          'Click Reset Passcode. The user can log in immediately with the new passcode.',
          'Note: Admin and System accounts cannot be reset from this tool.',
        ],
      },
      {
        title: 'User is not appearing in the user list',
        content: [
          'The user may be deactivated. In Admin Panel → User Access, look for their name and check the Active column.',
          'Deactivated users cannot log in. Toggle them active to restore access.',
          'If the user does not appear at all, they need to be created: Admin Panel → User Access → Add User.',
        ],
      },
    ],
  },
  {
    id: 'timesheet',
    icon: '⏱',
    title: 'Task Timesheet Tracker',
    articles: [
      {
        title: 'How to clock in',
        content: [
          'From the Workspace, click WO TIMESHEET.',
          'Log in with your Tech credentials.',
          'Select your Aircraft S/N, Task Number, and Work Order from the dropdowns.',
          'Toggle Rework on if this is a rework entry.',
          'Click Clock In. Your session starts immediately.',
        ],
      },
      {
        title: 'How to clock out',
        content: [
          'On the active session screen, click Clock Out.',
          'Total hours are calculated automatically.',
          'The entry moves to the timesheet log with status COMPLETED.',
        ],
      },
      {
        title: 'Entry shows IN PROGRESS but user is not clocked in',
        content: [
          'This can happen if the browser was closed without clocking out.',
          'An admin can correct the record via Admin Panel → Records → Task Timesheets.',
          'Find the row, edit the Date/Time Out, and set status to COMPLETED.',
        ],
      },
    ],
  },
  {
    id: 'wo-tracker',
    icon: '📋',
    title: 'WO Timesheet Tracker',
    articles: [
      {
        title: 'How to start a WO session',
        content: [
          'From the Workspace, click WO TIMESHEET (WO Tracker tab).',
          'Log in with Tech credentials.',
          'Select the Work Order and task from the dropdowns.',
          'Click Start. Hours begin accumulating.',
        ],
      },
      {
        title: 'WO not appearing in dropdown',
        content: [
          'Work Orders are managed in Admin Panel → Records → Work Orders.',
          'Ensure the WO is active and assigned to the correct aircraft.',
          'If recently added, refresh the module page.',
        ],
      },
    ],
  },
  {
    id: 'qa',
    icon: '✅',
    title: 'QA Tracker',
    articles: [
      {
        title: 'How to inspect a task',
        content: [
          'From the Workspace, click QA TRACKER.',
          'Log in with QA credentials.',
          'The queue shows all tasks with status PENDING_QA.',
          'Select a task, review the details, then click Approve or Reject.',
          'Rejected tasks return to the tech for rework.',
        ],
      },
      {
        title: 'Task not appearing in QA queue',
        content: [
          'The task must be clocked out (status COMPLETED) before it enters the QA queue.',
          'Check the timesheet log to confirm the entry is COMPLETED, not IN PROGRESS.',
        ],
      },
      {
        title: 'NCR was raised — what happens next',
        content: [
          'An NCR (Non-Conformance Report) is created when QA rejects a task.',
          'The NCR appears in the NCR Workflow module for disposition.',
          'The tech is notified and must address the finding before re-submitting.',
        ],
      },
    ],
  },
  {
    id: 'receiving',
    icon: '📦',
    title: 'Receiving Inspection',
    articles: [
      {
        title: 'How to log a received item',
        content: [
          'From the Workspace, click RECEIVING INSPECTION.',
          'Log in with Receiving Inspector credentials.',
          'Enter the PO Number — the system auto-fills known PO details.',
          'Fill in the item details and inspection result.',
          'Click Submit to log the entry.',
        ],
      },
      {
        title: 'How to raise a Receiving NCR (RNCR)',
        content: [
          'After logging a receiving entry, if the item fails inspection, click Raise RNCR.',
          'Fill in the non-conformance details and submit.',
          'The RNCR appears in the Receiving NCR log for tracking.',
        ],
      },
    ],
  },
  {
    id: 'inventory',
    icon: '🗄',
    title: 'Inventory Tracker',
    articles: [
      {
        title: 'How to view inventory',
        content: [
          'From the Workspace, click INVENTORY TRACKER.',
          'Log in with Receiving Inspector or QA credentials.',
          'The summary strip shows counts by status: In Stock, Temp Unavail, Repurchase, To Shop, Quarantine.',
          'Click a status chip to filter the table to that status.',
          'Use the S/N dropdown or search box to narrow results further.',
        ],
      },
      {
        title: 'How to update a Kit ID',
        content: [
          'In the inventory table, click any cell in the Kit ID column.',
          'Type the new kit identifier and press Enter or click away to save.',
          'The update is saved immediately.',
        ],
      },
      {
        title: 'Status definitions',
        content: [
          'In Stock — item is available in the stock room.',
          'Temp Unavail — temporarily unavailable, expected to return.',
          'Repurchase — item needs to be reordered.',
          'To Shop — item has been issued to the shop floor.',
          'Quarantine — item is quarantined pending disposition.',
        ],
      },
    ],
  },
  {
    id: 'admin',
    icon: '⚙',
    title: 'Admin Panel',
    articles: [
      {
        title: 'How to access the Admin Panel',
        content: [
          'From the Workspace, click the ADMIN button (top-right area).',
          'Enter the admin passcode to unlock.',
          'The panel has 6 tabs: Records, User Access, Audit Log, System Status, Bulk Import, Support.',
        ],
      },
      {
        title: 'How to add a new user',
        content: [
          'Admin Panel → User Access → Add User.',
          'Enter username, badge number, passcode, and role.',
          'Tech and Inspector roles require a stamp number.',
          'Click Add User. The user can log in immediately.',
        ],
      },
      {
        title: 'How to deactivate a user',
        content: [
          'Admin Panel → User Access → find the user in the table.',
          'Click the toggle in the Active column to deactivate.',
          'Deactivated users cannot log in but their records are preserved.',
        ],
      },
    ],
  },
  {
    id: 'escalation',
    icon: '🔺',
    title: 'Escalation Guide',
    articles: [
      {
        title: 'What Help Desk can handle',
        content: [
          'Passcode resets for any non-admin user.',
          'Answering navigation and "where do I find X" questions.',
          'Explaining module workflows and status definitions.',
          'Logging support issues in the issue tracker.',
        ],
      },
      {
        title: 'What to escalate to the site owner',
        content: [
          'Data corrections (editing or deleting records).',
          'Adding or removing users.',
          'Any bug or unexpected behavior in the application.',
          'Database or sync issues.',
          'Anything requiring access to the System Status tab.',
        ],
      },
      {
        title: 'How to forward a technical issue',
        content: [
          'Step 1: Log the issue in Admin Panel → Support tab with a clear description.',
          'Step 2: Note the tenant/client name and the exact error message or behavior.',
          'Step 3: If possible, include the page URL and what the user was doing.',
          'Step 4: Forward the issue ID and description to the site owner.',
          'Step 5: The site owner will investigate and update the issue status.',
        ],
      },
    ],
  },
];

// ── Shared style helpers ───────────────────────────────────────────────────────
function onFocusBorder(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.borderColor = 'hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onBlurBorder(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

// ── Page component ─────────────────────────────────────────────────────────────
export default function SupportKbPage() {
  const { allowed, username } = useKbAuth();
  const [activeSection, setActiveSection] = useState(KB_SECTIONS[0].id);
  const [expandedArticle, setExpandedArticle] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const section = KB_SECTIONS.find(s => s.id === activeSection) ?? KB_SECTIONS[0];

  const filteredArticles = search.trim()
    ? KB_SECTIONS.flatMap(s =>
        s.articles
          .filter(a =>
            a.title.toLowerCase().includes(search.toLowerCase()) ||
            a.content.some(c => c.toLowerCase().includes(search.toLowerCase()))
          )
          .map(a => ({ ...a, sectionTitle: s.title, sectionIcon: s.icon }))
      )
    : section.articles.map(a => ({ ...a, sectionTitle: section.title, sectionIcon: section.icon }));

  if (allowed === null) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Verifying access…</p>
      </div>
    );
  }

  if (!allowed) {
    return (
      <>
        <Helmet>
          <title>{support_kb.meta.pageTitle}</title>
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
          <div className="text-center space-y-4 p-8 rounded border max-w-sm w-full"
            style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
            <p className="text-2xl">🔒</p>
            <p className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              {support_kb.accessDenied.title}
            </p>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {support_kb.accessDenied.body}
            </p>
            <button
              type="button"
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="inline-block px-4 py-2 rounded text-xs font-bold tracking-wider"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              {support_kb.accessDenied.backLabel}
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>{support_kb.meta.pageTitle}</title>
        <meta name="description" content={support_kb.meta.subheading} />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>

        {/* Top bar */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--muted))'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--muted) / 0.5)'; }}
            >
              ← Workspace
            </button>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              🎧 {support_kb.meta.heading}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              👤 <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{username}</span>
            </span>
            <span style={{ color: 'hsl(var(--primary) / 0.2)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase font-mono"><span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span></span>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">

          {/* Sidebar nav */}
          <div
            className="hidden md:flex flex-col w-56 border-r shrink-0 overflow-y-auto"
            style={{ borderColor: 'hsl(var(--primary) / 0.12)', background: 'hsl(var(--primary) / 0.02)' }}
          >
            <div className="p-3 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={support_kb.search.placeholder}
                className="w-full px-3 py-1.5 rounded text-xs font-mono border outline-none bg-transparent"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={onFocusBorder}
                onBlur={onBlurBorder}
              />            </div>

            {!search && KB_SECTIONS.map(s => (
              <button
                key={s.id}
                onClick={() => { setActiveSection(s.id); setExpandedArticle(null); }}
                className="flex items-center gap-2 px-4 py-2.5 text-left text-xs font-mono transition-all border-b"
                style={{
                  borderColor: 'hsl(var(--primary) / 0.06)',
                  background: activeSection === s.id ? 'hsl(var(--primary) / 0.1)' : 'transparent',
                  color: activeSection === s.id ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                  fontWeight: activeSection === s.id ? 700 : 400,
                }}
              >
                <span>{s.icon}</span>
                <span>{s.title}</span>
              </button>
            ))}
          </div>

          {/* Main content */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6">

            {/* Mobile search */}
            <div className="md:hidden mb-4">
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={support_kb.search.placeholder}
                className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
              />
            </div>

            {/* Mobile section tabs */}
            {!search && (
              <div className="md:hidden flex gap-2 overflow-x-auto pb-2 mb-4">
                {KB_SECTIONS.map(s => (
                  <button
                    key={s.id}
                    onClick={() => { setActiveSection(s.id); setExpandedArticle(null); }}
                    className="px-3 py-1.5 rounded text-xs font-bold whitespace-nowrap transition-all"
                    style={{
                      background: activeSection === s.id ? 'hsl(var(--primary))' : 'transparent',
                      color: activeSection === s.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                      border: '1px solid hsl(var(--primary) / 0.2)',
                    }}
                  >
                    {s.icon} {s.title}
                  </button>
                ))}
              </div>
            )}

            {/* Section heading */}
            {!search && (
              <div className="flex items-center gap-2 mb-5">
                <span className="text-lg">{section.icon}</span>
                <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                  {section.title}
                </h1>
                <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
              </div>
            )}

            {search && (
              <div className="flex items-center gap-2 mb-5">
                <span className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                  Search results for &ldquo;{search}&rdquo;
                </span>
                <button
                  onClick={() => setSearch('')}
                  className="text-xs font-mono ml-2"
                  style={{ color: 'hsl(var(--muted-foreground))' }}
                >
                  {support_kb.search.clearLabel}
                </button>
              </div>
            )}

            {/* Articles */}
            <div className="space-y-3 max-w-3xl">
              {filteredArticles.length === 0 && (
                <p className="text-xs font-mono py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {support_kb.search.noResults}
                </p>
              )}

              {filteredArticles.map((article, idx) => {
                const key = `${article.sectionTitle}-${idx}`;
                const isOpen = expandedArticle === key;
                return (
                  <div
                    key={key}
                    className="rounded border overflow-hidden"
                    style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}
                  >
                    <button
                      className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors"
                      style={{ background: isOpen ? 'hsl(var(--primary) / 0.08)' : 'hsl(var(--primary) / 0.03)' }}
                      onClick={() => setExpandedArticle(isOpen ? null : key)}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {search && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                            {article.sectionIcon} {article.sectionTitle}
                          </span>
                        )}
                        <span className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                          {article.title}
                        </span>
                      </div>
                      <span className="text-xs font-mono ml-4 shrink-0" style={{ color: 'hsl(var(--primary))' }}>
                        {isOpen ? '▲' : '▼'}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="px-4 py-3 border-t space-y-2" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
                        {article.content.map((line, i) => (
                          <div key={i} className="flex gap-2">
                            <span className="text-xs font-mono shrink-0 mt-0.5" style={{ color: 'hsl(var(--primary) / 0.5)' }}>
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <p className="text-sm" style={{ color: 'hsl(var(--foreground))' }}>{line}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

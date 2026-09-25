/**
 * Live-ShopTrack — Playwright Demo Script
 * ─────────────────────────────────────────────────────────────────────────────
 * Runs a fully automated, cursor-driven walkthrough of the portal for screen
 * recording. Opens a real Chromium window and drives itself — you just record
 * your screen while it runs.
 *
 * ── SETUP (one time) ─────────────────────────────────────────────────────────
 *
 *   npm install -D playwright
 *   npx playwright install chromium
 *
 * ── RUN ──────────────────────────────────────────────────────────────────────
 *
 *   node demo/demo.js
 *
 *   The script prints a 3-second countdown before the browser opens — use that
 *   time to start your screen recorder.
 *
 * ── CREDENTIALS ──────────────────────────────────────────────────────────────
 *
 *   Pass as environment variables (recommended — keeps them out of the file):
 *
 *     DEMO_USERNAME=yourname DEMO_PASSCODE=yourcode node demo/demo.js
 *
 *   Or edit the two lines marked ← EDIT below.
 *
 * ── CUSTOMISE ────────────────────────────────────────────────────────────────
 *
 *   BASE_URL    change to http://localhost:5173 to record against local dev
 *   SLOW_MO     ms between Playwright actions — raise for a slower, clearer demo
 *   PAUSE_*     reading pauses at key moments (ms)
 *   VIEWPORT    recording resolution — 1920×1080 looks best
 * ─────────────────────────────────────────────────────────────────────────────
 */

const { chromium } = require('playwright');

// ── Credentials ───────────────────────────────────────────────────────────────
// Reads OWNER_USERNAME / OWNER_PASSCODE from the project's .env file if present,
// then falls back to DEMO_USERNAME / DEMO_PASSCODE env vars, then to the
// hard-coded values below. Edit the hard-coded values only if needed.
let _envLoaded = false;
try {
  require('fs').readFileSync('.env', 'utf8').split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m && !process.env[m[1].trim()]) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
  _envLoaded = true;
} catch (_) { /* no .env file — that's fine */ }

const DEMO_USERNAME = process.env.OWNER_USERNAME || process.env.DEMO_USERNAME || 'owner';   // ← EDIT fallback
const DEMO_PASSCODE = process.env.OWNER_PASSCODE || process.env.DEMO_PASSCODE || '';        // ← EDIT fallback

// ── Config ────────────────────────────────────────────────────────────────────
const BASE_URL    = 'https://live-shoptrack.com';
const SLOW_MO     = 55;                          // ms between actions
const VIEWPORT    = { width: 1920, height: 1080 };

const PAUSE_SHORT = 1200;   // quick beat after a click
const PAUSE_MED   = 2400;   // normal reading pause
const PAUSE_LONG  = 3800;   // "look at this" hold
const PAUSE_INTRO = 3000;   // countdown before browser opens

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Smooth cursor movement — interpolates in small steps so it looks natural */
async function moveTo(page, x, y, steps = 35) {
  const pos = await page.evaluate(() => ({ x: window.__demoX ?? 960, y: window.__demoY ?? 540 }));
  for (let i = 1; i <= steps; i++) {
    const nx = pos.x + ((x - pos.x) * i) / steps;
    const ny = pos.y + ((y - pos.y) * i) / steps;
    await page.mouse.move(nx, ny);
    await page.waitForTimeout(7);
  }
  await page.evaluate(({ x, y }) => { window.__demoX = x; window.__demoY = y; }, { x, y });
}

/** Move cursor to element centre, pause, then click */
async function hoverClick(page, selector, pauseAfter = PAUSE_SHORT) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 12000 });
  const box = await el.boundingBox();
  if (!box) throw new Error(`No bounding box: ${selector}`);
  await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(280);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(pauseAfter);
}

/** Click element by its visible text label */
async function clickText(page, text, pauseAfter = PAUSE_SHORT) {
  const el = page.locator(`text="${text}"`).first();
  await el.waitFor({ state: 'visible', timeout: 10000 });
  const box = await el.boundingBox();
  if (box) await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(280);
  await el.click();
  await page.waitForTimeout(pauseAfter);
}

/** Type into a field one character at a time for a human feel */
async function humanType(page, selector, text, pauseAfter = PAUSE_SHORT) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 10000 });
  const box = await el.boundingBox();
  if (box) await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  await el.click();
  await page.waitForTimeout(150);
  for (const ch of text) {
    await page.keyboard.type(ch);
    await page.waitForTimeout(55 + Math.random() * 65);
  }
  await page.waitForTimeout(pauseAfter);
}

/** Hover the cursor over an element without clicking — draws attention to it */
async function hoverOver(page, selector, holdMs = PAUSE_SHORT) {
  const el = page.locator(selector).first();
  const box = await el.boundingBox().catch(() => null);
  if (!box) return;
  await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(holdMs);
}

/** Slow scroll down then back up — shows content without navigating away */
async function scrollAndReturn(page, distance = 500, pauseMs = PAUSE_MED) {
  await page.mouse.wheel(0, distance);
  await page.waitForTimeout(pauseMs);
  await page.mouse.wheel(0, -distance);
  await page.waitForTimeout(PAUSE_SHORT);
}

// ── Demo sequence ─────────────────────────────────────────────────────────────
(async () => {
  console.log('\n🎬  Live-ShopTrack Demo Script');
  console.log('─────────────────────────────────────────────');
  console.log(`   URL      : ${BASE_URL}`);
  console.log(`   Username : ${DEMO_USERNAME}`);
  console.log(`   Viewport : ${VIEWPORT.width}×${VIEWPORT.height}`);
  console.log('─────────────────────────────────────────────');
  console.log(`\n⏳  Starting in ${PAUSE_INTRO / 1000}s — start your screen recorder NOW\n`);
  await new Promise(r => setTimeout(r, PAUSE_INTRO));

  const browser = await chromium.launch({
    headless: false,
    slowMo: SLOW_MO,
    args: [
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      '--window-position=0,0',
      '--start-maximized',
      '--disable-infobars',
      '--no-default-browser-check',
      '--disable-extensions',
    ],
  });

  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page    = await context.newPage();

  // ── SCENE 1: Login page ────────────────────────────────────────────────────
  console.log('\n[1/9]  Opening login page…');
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(PAUSE_LONG);

  // Pan cursor across the logo / header area
  await moveTo(page, 200, 120);
  await page.waitForTimeout(PAUSE_SHORT);
  await moveTo(page, 960, 300);
  await page.waitForTimeout(PAUSE_MED);

  // ── SCENE 2: Type username ─────────────────────────────────────────────────
  console.log('[2/9]  Typing username…');
  await humanType(page, '#username', DEMO_USERNAME, PAUSE_SHORT);

  // ── SCENE 3: Type passcode ─────────────────────────────────────────────────
  console.log('[3/9]  Typing passcode…');
  await humanType(page, '#passcode', DEMO_PASSCODE, PAUSE_MED);

  // ── SCENE 4: Authorize ────────────────────────────────────────────────────
  console.log('[4/9]  Clicking Authorize…');
  // The Authorize button is the motion.button after the passcode field
  await hoverClick(page, 'button:has-text("Authorize")', PAUSE_LONG);

  // Wait for workspace to mount
  await page.waitForSelector('text=Lock Session', { timeout: 15000 });
  await page.waitForTimeout(PAUSE_LONG);

  // ── SCENE 5: Tour KPI cards ───────────────────────────────────────────────
  console.log('[5/9]  Touring KPI cards…');
  // KPI cards are rendered in the key="kpi-cards" AnimatePresence group
  // Hover across the top strip left → right
  for (const x of [300, 600, 960, 1300, 1600]) {
    await moveTo(page, x, 260);
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(PAUSE_MED);

  // ── SCENE 6: Hover over tracker buttons ──────────────────────────────────
  console.log('[6/9]  Hovering over tracker buttons…');
  // Tracker buttons are motion.buttons in the left column of the workspace
  // Labels: TASK TIMESHEET TRACKER, WO TIMESHEET TRACKER, QA TRACKER, NCR PROCESS TRACKER
  const trackerLabels = [
    'TASK TIMESHEET TRACKER',
    'WO TIMESHEET TRACKER',
    'QA TRACKER',
    'NCR PROCESS TRACKER',
  ];
  for (const label of trackerLabels) {
    const btn = page.locator(`button:has-text("${label}")`).first();
    const box = await btn.boundingBox().catch(() => null);
    if (box) {
      await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
    }
  }
  await page.waitForTimeout(PAUSE_SHORT);

  // ── SCENE 7: Open Task Timesheet Tracker ─────────────────────────────────
  console.log('[7/9]  Opening Task Timesheet Tracker…');
  await hoverClick(page, 'button:has-text("TASK TIMESHEET TRACKER")', PAUSE_LONG);

  // Wait for the timesheet page to load
  await page.waitForURL('**/timesheet', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(PAUSE_LONG);

  // Scroll down to show the table / content
  await scrollAndReturn(page, 450, PAUSE_MED);

  // ── SCENE 8: Navigate to WO Tracker ──────────────────────────────────────
  console.log('[8/9]  Navigating to WO Tracker…');
  await page.goto(`${BASE_URL}/wo-tracker`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(PAUSE_LONG);
  await scrollAndReturn(page, 400, PAUSE_MED);

  // ── SCENE 9: Return home and lock session ─────────────────────────────────
  console.log('[9/9]  Returning home and locking session…');
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Lock Session', { timeout: 12000 });
  await page.waitForTimeout(PAUSE_MED);

  // Move cursor to Lock Session button and click
  await hoverClick(page, 'button:has-text("Lock Session")', PAUSE_LONG);

  // Hold on the login screen so the recording captures the end state cleanly
  await page.waitForTimeout(4500);

  console.log('\n✅  Demo complete — closing browser in 2s…');
  await page.waitForTimeout(2000);
  await browser.close();
  console.log('🎬  Done. Stop your screen recorder.\n');
})();

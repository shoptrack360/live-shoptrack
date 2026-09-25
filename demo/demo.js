/**
 * Live-ShopTrack — Playwright Demo Script
 * ─────────────────────────────────────────────────────────────────────────────
 * Runs a fully automated, cursor-driven walkthrough of the portal for screen
 * recording. The browser opens full-screen so your screen recorder captures
 * the whole thing.
 *
 * SETUP (one time):
 *   npm install -D playwright
 *   npx playwright install chromium
 *
 * RUN:
 *   node demo/demo.js
 *
 * Then start your screen recorder BEFORE running the script, or run the script
 * first — it pauses 3 seconds at the start so you have time to hit record.
 *
 * CREDENTIALS:
 *   Edit DEMO_USERNAME / DEMO_PASSCODE below to match a real account.
 *   The script uses the OWNER bypass by default so it always works regardless
 *   of which tenant is active. Swap to a regular tech/admin account if you
 *   want to show the role-gated module login flow.
 *
 * CUSTOMISE:
 *   - BASE_URL        → change to http://localhost:5173 for local recording
 *   - SLOW_MO         → ms between each Playwright action (higher = slower cursor)
 *   - PAUSE_*         → reading pauses at key moments (ms)
 *   - VIEWPORT        → resolution; 1920×1080 looks best for recordings
 * ─────────────────────────────────────────────────────────────────────────────
 */

const { chromium } = require('playwright');

// ── Config ────────────────────────────────────────────────────────────────────
const BASE_URL     = 'https://live-shoptrack.com';
const DEMO_USERNAME = process.env.DEMO_USERNAME || 'owner';   // ← edit or set env var
const DEMO_PASSCODE = process.env.DEMO_PASSCODE || '';        // ← edit or set env var

const SLOW_MO      = 60;   // ms between actions — increase for a more human feel
const VIEWPORT     = { width: 1920, height: 1080 };

const PAUSE_SHORT  = 1200;  // brief beat after a click
const PAUSE_MED    = 2200;  // reading pause
const PAUSE_LONG   = 3500;  // "look at this" pause
const PAUSE_INTRO  = 3000;  // pre-start countdown

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Smooth cursor move — breaks the path into small steps so it looks natural */
async function moveTo(page, x, y, steps = 30) {
  const current = await page.evaluate(() => ({ x: window._demoX || 960, y: window._demoY || 540 }));
  for (let i = 1; i <= steps; i++) {
    const nx = current.x + ((x - current.x) * i) / steps;
    const ny = current.y + ((y - current.y) * i) / steps;
    await page.mouse.move(nx, ny);
    await page.waitForTimeout(8);
  }
  await page.evaluate(({ x, y }) => { window._demoX = x; window._demoY = y; }, { x, y });
}

/** Move to element centre, hover briefly, then click */
async function hoverClick(page, selector, pauseAfter = PAUSE_SHORT) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 10000 });
  const box = await el.boundingBox();
  if (!box) throw new Error(`No bounding box for: ${selector}`);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await moveTo(page, cx, cy);
  await page.waitForTimeout(300);
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(pauseAfter);
}

/** Type into a field character-by-character for a human feel */
async function humanType(page, selector, text, pauseAfter = PAUSE_SHORT) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 8000 });
  const box = await el.boundingBox();
  if (box) await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  await el.click();
  await page.waitForTimeout(150);
  for (const ch of text) {
    await page.keyboard.type(ch);
    await page.waitForTimeout(60 + Math.random() * 60);
  }
  await page.waitForTimeout(pauseAfter);
}

/** Pan the viewport to an element so it's centred on screen */
async function scrollIntoView(page, selector) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 8000 });
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
}

// ── Main demo sequence ────────────────────────────────────────────────────────
(async () => {
  console.log('\n🎬  Live-ShopTrack Demo Script');
  console.log('─────────────────────────────────────────');
  console.log(`   URL      : ${BASE_URL}`);
  console.log(`   Username : ${DEMO_USERNAME}`);
  console.log(`   Viewport : ${VIEWPORT.width}×${VIEWPORT.height}`);
  console.log('─────────────────────────────────────────');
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
    ],
  });

  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();

  // ── 1. Land on the login page ──────────────────────────────────────────────
  console.log('1/8  Opening portal login page…');
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(PAUSE_MED);

  // ── 2. Enter username ──────────────────────────────────────────────────────
  console.log('2/8  Entering username…');
  await humanType(page, 'input[placeholder*="username" i], input[name="username"], input[id*="username"]', DEMO_USERNAME, PAUSE_SHORT);

  // ── 3. Enter passcode ─────────────────────────────────────────────────────
  console.log('3/8  Entering passcode…');
  // Passcode field uses type="text" with CSS masking — target by placeholder or label
  const passcodeSelector = 'input[placeholder*="passcode" i], input[name="passcode"], input[id*="passcode"], input[autocomplete="new-password"]';
  await humanType(page, passcodeSelector, DEMO_PASSCODE, PAUSE_SHORT);

  // ── 4. Click Authorize ────────────────────────────────────────────────────
  console.log('4/8  Clicking Authorize…');
  await hoverClick(page, 'button:has-text("Authorize"), button:has-text("Log In"), button[type="submit"]', PAUSE_LONG);

  // Wait for workspace to appear
  await page.waitForSelector('text=Portal Home, text=Workspace, [data-testid="workspace"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(PAUSE_LONG);

  // ── 5. Tour the workspace KPI cards ───────────────────────────────────────
  console.log('5/8  Touring workspace KPI cards…');
  // Hover over each KPI card in sequence
  const kpiCards = await page.locator('[class*="kpi"], [class*="KPI"], [data-kpi]').all();
  if (kpiCards.length > 0) {
    for (const card of kpiCards.slice(0, 4)) {
      const box = await card.boundingBox();
      if (box) {
        await moveTo(page, box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(PAUSE_SHORT);
      }
    }
  } else {
    // Fallback: just pan the cursor across the top of the workspace
    await moveTo(page, 400, 300);
    await page.waitForTimeout(PAUSE_SHORT);
    await moveTo(page, 800, 300);
    await page.waitForTimeout(PAUSE_SHORT);
    await moveTo(page, 1200, 300);
    await page.waitForTimeout(PAUSE_MED);
  }

  // ── 6. Open the Timesheet module ──────────────────────────────────────────
  console.log('6/8  Opening Timesheet module…');
  const timesheetBtn = page.locator('button:has-text("Timesheet"), a:has-text("Timesheet"), [href*="timesheet"]').first();
  const timesheetBox = await timesheetBtn.boundingBox().catch(() => null);
  if (timesheetBox) {
    await moveTo(page, timesheetBox.x + timesheetBox.width / 2, timesheetBox.y + timesheetBox.height / 2);
    await page.waitForTimeout(400);
    await timesheetBtn.click();
    await page.waitForTimeout(PAUSE_LONG);
  }

  // ── 7. Navigate to WO Tracker ─────────────────────────────────────────────
  console.log('7/8  Navigating to WO Tracker…');
  await page.goto(`${BASE_URL}/wo-tracker`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(PAUSE_MED);
  // Scroll down to show the table
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(PAUSE_MED);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(PAUSE_SHORT);

  // ── 8. Return home and lock session ───────────────────────────────────────
  console.log('8/8  Returning home and locking session…');
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(PAUSE_MED);

  // Find and click the Lock Session button
  const lockBtn = page.locator('button:has-text("Lock"), button:has-text("Lock Session"), button[aria-label*="lock" i]').first();
  const lockBox = await lockBtn.boundingBox().catch(() => null);
  if (lockBox) {
    await moveTo(page, lockBox.x + lockBox.width / 2, lockBox.y + lockBox.height / 2);
    await page.waitForTimeout(500);
    await lockBtn.click();
    await page.waitForTimeout(PAUSE_LONG);
  }

  // Final hold — let the recorder capture the end state
  console.log('\n✅  Demo complete — holding for 4s then closing browser…');
  await page.waitForTimeout(4000);

  await browser.close();
  console.log('🎬  Browser closed. Stop your screen recorder.\n');
})();

/**
 * Live-ShopTrack — Browser Console Demo Script
 * ─────────────────────────────────────────────────────────────────────────────
 * Paste this entire script into your browser's DevTools console while on
 * https://live-shoptrack.com and press Enter.
 *
 * It will automatically log in, tour the portal, and lock the session —
 * all hands-free while you screen-record.
 *
 * HOW TO USE:
 *   1. Go to https://live-shoptrack.com in Chrome or Edge
 *   2. Press F12 to open DevTools
 *   3. Click the "Console" tab
 *   4. Paste this entire script and press Enter
 *   5. Start your screen recorder (Win+G on Windows, Cmd+Shift+5 on Mac)
 *      — you have 3 seconds before it starts
 *
 * CREDENTIALS:
 *   Fill in your owner username and passcode on the two lines below.
 * ─────────────────────────────────────────────────────────────────────────────
 */

const DEMO_USERNAME = 'your-owner-username';   // ← EDIT THIS
const DEMO_PASSCODE = 'your-owner-passcode';   // ← EDIT THIS

// ── Config ────────────────────────────────────────────────────────────────────
const PAUSE_SHORT = 1200;
const PAUSE_MED   = 2400;
const PAUSE_LONG  = 3800;
const PAUSE_INTRO = 3000;

// ── Helpers ───────────────────────────────────────────────────────────────────

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Wait for an element matching selector to appear in the DOM */
function waitFor(selector, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const el = document.querySelector(selector);
    if (el) return resolve(el);
    const observer = new MutationObserver(() => {
      const found = document.querySelector(selector);
      if (found) { observer.disconnect(); resolve(found); }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { observer.disconnect(); reject(new Error(`Timeout waiting for: ${selector}`)); }, timeout);
  });
}

/** Wait for an element whose text content matches */
function waitForText(text, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const find = () => {
      const all = document.querySelectorAll('button, a, span, div, h1, h2, h3, p');
      for (const el of all) {
        if (el.textContent.trim().includes(text)) return el;
      }
      return null;
    };
    const el = find();
    if (el) return resolve(el);
    const observer = new MutationObserver(() => {
      const found = find();
      if (found) { observer.disconnect(); resolve(found); }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { observer.disconnect(); reject(new Error(`Timeout waiting for text: "${text}"`)); }, timeout);
  });
}

/** Smoothly scroll the page to a Y position */
async function smoothScrollTo(y) {
  window.scrollTo({ top: y, behavior: 'smooth' });
  await sleep(800);
}

/** Type into an input field one character at a time */
async function humanType(selector, text) {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`Field not found: ${selector}`);
  el.focus();
  el.value = '';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(200);
  for (const ch of text) {
    // Simulate React-controlled input by setting nativeInputValueSetter
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    nativeInputValueSetter.call(el, el.value + ch);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(60 + Math.random() * 70);
  }
  await sleep(400);
}

/** Click a button by its text label */
async function clickButton(text, pauseAfter = PAUSE_SHORT) {
  const el = await waitForText(text);
  el.click();
  await sleep(pauseAfter);
}

/** Highlight an element briefly to draw attention to it */
async function highlight(el, durationMs = 600) {
  if (!el) return;
  const orig = el.style.outline;
  el.style.outline = '3px solid hsl(var(--primary))';
  el.style.outlineOffset = '3px';
  await sleep(durationMs);
  el.style.outline = orig;
  el.style.outlineOffset = '';
}

// ── Demo sequence ─────────────────────────────────────────────────────────────
(async () => {
  console.log('%c🎬 Live-ShopTrack Browser Demo Starting…', 'color:#0ea5e9;font-size:14px;font-weight:bold');
  console.log(`%c⏳ Starting in ${PAUSE_INTRO / 1000}s — start your screen recorder NOW`, 'color:#f59e0b;font-size:12px');
  await sleep(PAUSE_INTRO);

  // ── SCENE 1: Ensure we're on the login page ───────────────────────────────
  console.log('%c[1/9] Login page', 'color:#22c55e');
  if (!window.location.pathname.includes('/') || document.querySelector('#username') === null) {
    window.location.href = 'https://live-shoptrack.com';
    await sleep(3000);
  }
  await sleep(PAUSE_LONG);

  // Pan attention across the header
  const header = document.querySelector('header, [class*="header"], [class*="Header"]');
  if (header) await highlight(header, 1500);
  await sleep(PAUSE_MED);

  // ── SCENE 2: Type username ────────────────────────────────────────────────
  console.log('%c[2/9] Typing username…', 'color:#22c55e');
  await waitFor('#username');
  await humanType('#username', DEMO_USERNAME);
  await sleep(PAUSE_SHORT);

  // ── SCENE 3: Type passcode ────────────────────────────────────────────────
  console.log('%c[3/9] Typing passcode…', 'color:#22c55e');
  await waitFor('#passcode');
  await humanType('#passcode', DEMO_PASSCODE);
  await sleep(PAUSE_MED);

  // ── SCENE 4: Click Authorize ──────────────────────────────────────────────
  console.log('%c[4/9] Clicking Authorize…', 'color:#22c55e');
  await clickButton('Authorize', PAUSE_LONG);

  // Wait for workspace to load (Lock Session button appears)
  console.log('      Waiting for workspace…');
  await waitForText('Lock Session', 15000);
  await sleep(PAUSE_LONG);

  // ── SCENE 5: Tour KPI cards ───────────────────────────────────────────────
  console.log('%c[5/9] Touring KPI cards…', 'color:#22c55e');
  const kpiCards = document.querySelectorAll('[class*="kpi"], [class*="KPI"], [class*="card"], [class*="Card"]');
  for (const card of Array.from(kpiCards).slice(0, 4)) {
    await highlight(card, 700);
    await sleep(300);
  }
  await sleep(PAUSE_MED);

  // ── SCENE 6: Hover over tracker buttons ──────────────────────────────────
  console.log('%c[6/9] Highlighting tracker buttons…', 'color:#22c55e');
  const trackerLabels = [
    'TASK TIMESHEET TRACKER',
    'WO TIMESHEET TRACKER',
    'QA TRACKER',
    'NCR PROCESS TRACKER',
  ];
  for (const label of trackerLabels) {
    const all = document.querySelectorAll('button');
    for (const btn of all) {
      if (btn.textContent.trim().includes(label)) {
        btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await highlight(btn, 900);
        await sleep(400);
        break;
      }
    }
  }
  await sleep(PAUSE_SHORT);

  // ── SCENE 7: Open Task Timesheet Tracker ─────────────────────────────────
  console.log('%c[7/9] Opening Task Timesheet Tracker…', 'color:#22c55e');
  await clickButton('TASK TIMESHEET TRACKER', PAUSE_LONG);
  await sleep(PAUSE_LONG);

  // Scroll down to show table content
  await smoothScrollTo(500);
  await sleep(PAUSE_MED);
  await smoothScrollTo(0);
  await sleep(PAUSE_SHORT);

  // ── SCENE 8: Navigate to WO Tracker ──────────────────────────────────────
  console.log('%c[8/9] Navigating to WO Tracker…', 'color:#22c55e');
  window.location.href = 'https://live-shoptrack.com/wo-tracker';
  await sleep(4000);
  await smoothScrollTo(400);
  await sleep(PAUSE_MED);
  await smoothScrollTo(0);
  await sleep(PAUSE_SHORT);

  // ── SCENE 9: Return home and lock session ─────────────────────────────────
  console.log('%c[9/9] Returning home and locking session…', 'color:#22c55e');
  window.location.href = 'https://live-shoptrack.com';
  await sleep(4000);
  await waitForText('Lock Session', 12000);
  await sleep(PAUSE_MED);
  await clickButton('Lock Session', PAUSE_LONG);

  // Hold on login screen for clean recording end
  await sleep(4500);

  console.log('%c✅ Demo complete — stop your screen recorder!', 'color:#0ea5e9;font-size:14px;font-weight:bold');
})().catch(err => console.error('%c❌ Demo error:', 'color:red', err.message));

# Live-ShopTrack — Demo Recording Script

Automated browser walkthrough for screen recording. The script opens a real
Chromium window, moves the cursor smoothly through the portal, and closes when
done. You record your screen while it runs.

---

## One-time setup

You need Node.js (already installed if you've run the app).

```bash
# From the project root:
npm install -D playwright
npx playwright install chromium
```

That's it. No other tools needed.

---

## Set your credentials

Open `demo/demo.js` and edit lines 30–31:

```js
const DEMO_USERNAME = 'your-username-here';
const DEMO_PASSCODE = 'your-passcode-here';
```

Or pass them as environment variables instead:

```bash
DEMO_USERNAME=admin DEMO_PASSCODE=yourcode node demo/demo.js
```

---

## How to record (Mac)

1. Press **Cmd + Shift + 5** → choose "Record Entire Screen" → click Record
2. In a terminal, run: `node demo/demo.js`
3. The script prints a 3-second countdown — the browser opens automatically
4. Watch it run (don't touch the mouse)
5. When the browser closes, press **Cmd + Shift + 5** → Stop Recording
6. The video saves to your Desktop as a `.mov` file

**Add a microphone:** In the Cmd+Shift+5 panel, click Options → Microphone → select your mic. Narrate live as it runs, or record silent and add voiceover in iMovie.

---

## How to record (Windows)

1. Press **Win + G** to open Xbox Game Bar → click the record button (⏺)
   — or use OBS Studio (free, more control)
2. Run: `node demo/demo.js`
3. Stop recording when the browser closes

---

## Make the cursor glow (optional but looks great)

- **Mac:** Install [Cursor Pro](https://thinkcursor.com) (free trial) — adds a spotlight ring
- **Windows:** Install [Cursor Spotlight](https://www.cursor-spotlight.com) (free)

---

## Customise the script

All timing constants are at the top of `demo/demo.js`:

| Constant | Default | What it controls |
|---|---|---|
| `SLOW_MO` | 60ms | Delay between every Playwright action |
| `PAUSE_SHORT` | 1200ms | Quick beat after a click |
| `PAUSE_MED` | 2200ms | Normal reading pause |
| `PAUSE_LONG` | 3500ms | "Look at this" hold |
| `PAUSE_INTRO` | 3000ms | Countdown before browser opens |
| `VIEWPORT` | 1920×1080 | Recording resolution |

Change `BASE_URL` to `http://localhost:5173` to record against the local dev server.

---

## Demo sequence

| Step | What happens |
|---|---|
| 1 | Opens `live-shoptrack.com` login page |
| 2 | Types username with human-speed keystrokes |
| 3 | Types passcode (masked field) |
| 4 | Clicks Authorize → waits for workspace |
| 5 | Cursor tours the KPI cards |
| 6 | Opens Timesheet module |
| 7 | Navigates to WO Tracker, scrolls the table |
| 8 | Returns home, clicks Lock Session |

---

## Add audio afterward (no mic during recording)

1. **iMovie (Mac, free):** drag the `.mov` in → add a voiceover track or background music
2. **Clipchamp (Windows, free):** same idea, built into Windows 11
3. **DaVinci Resolve (free, both):** professional editor, handles long-form narration well

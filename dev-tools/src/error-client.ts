import { advanceCycleId, getCurrentCycleId, hasCurrentCycleErrored, markCurrentCycleErrored } from './cycle-state';
import { initHmrLiveness } from './hmr-liveness';
import { postIframeBootingBeacon } from './iframe-booting';
import { type BusEventType, type BusMessage, send } from './utils/eventBus';
import { injectDevToolsStyles } from './utils/injectDevToolsStyles';
import { isOriginAllowed } from './utils/postMessage';
import { SR_ONLY_STYLE } from './utils/srOnly';
import { setTranslations, t } from './utils/translations';
import { createHmrCatchupReload } from './utils/hmr-catchup-reload';
import { createHmrGateRelay } from './utils/hmr-gate-relay';
import { isInlineEditActive, onInlineEditActiveChange } from './utils/inline-edit-activity';
import { showEditDiscardedNotice } from './utils/text-editing-helpers';

/**
 * postMessage helper that short-circuits when the preview is loaded
 * standalone (`window.parent === window`). Posting to self would be
 * picked up by any listeners installed on this same window and could
 * cause spurious state transitions.
 */
function postToParent<K extends BusEventType>(message: BusMessage<K>): void {
  if (window.parent === window) {
    return;
  }
  send(message);
}

/**
 * The preview is about to apply new files. Called from `vite:beforeUpdate`
 * and `vite:beforeFullReload`. The HMR audit drawer's `HMR_EVENT` is a
 * separate, opt-in stream and is not this signal.
 */
export function postPreviewContentChanged(kind: 'update' | 'full-reload'): void {
  postToParent({ type: 'PREVIEW_CONTENT_CHANGED', kind, timestamp: Date.now() });
}

/**
 * Advance to a new render generation and announce it to the parent.
 * Called from Vite HMR events (`vite:beforeUpdate`, `vite:beforeFullReload`)
 * and once at module init to cover cold-start / full-reload scenarios.
 *
 * The parent is responsible for forwarding the announcement to
 * `POST /apps/:id/runtime-errors/cycle`; that server endpoint then
 * evicts buffered errors tagged with an older cycleId so the post-stream
 * validator only ever sees errors from the currently rendering code.
 *
 * The counter itself lives in `./cycle-state.ts` so `AiroErrorBoundary`
 * can read it without pulling this module's import-time side effects
 * (HMR listeners, initial cycle beacon) into production bundles.
 */
function beginNewRenderCycle(): void {
  const cycleId = advanceCycleId();
  try {
    postToParent({ type: 'runtime-errors-cycle', cycleId });
  } catch (err) {
    console.error('Failed to announce runtime-error cycle to parent:', err);
  }
}

/**
 * Quiet window between a render landing (initial mount, HMR update) and
 * announcing it as successful. Gives an async error (e.g. a failed
 * `useEffect` fetch) a beat to surface and flag the cycle via
 * `markCurrentCycleErrored` before we'd otherwise report it clean.
 */
export const RENDER_SUCCESS_QUIET_WINDOW_MS = 1000;

/**
 * Backstop for waiting on a late first mount of `#app` after the quiet
 * window. Matches the file's other "wait for #app to mount" backstops.
 */
export const RENDER_SUCCESS_MOUNT_WAIT_MS = 30000;

let renderSuccessTimer: ReturnType<typeof setTimeout> | null = null;
let renderSuccessMountObserver: MutationObserver | null = null;
let renderSuccessMountBackstop: ReturnType<typeof setTimeout> | null = null;

function cancelPendingRenderSuccess(): void {
  if (renderSuccessTimer !== null) {
    clearTimeout(renderSuccessTimer);
    renderSuccessTimer = null;
  }
  if (renderSuccessMountBackstop !== null) {
    clearTimeout(renderSuccessMountBackstop);
    renderSuccessMountBackstop = null;
  }
  if (renderSuccessMountObserver !== null) {
    renderSuccessMountObserver.disconnect();
    renderSuccessMountObserver = null;
  }
}

/**
 * Schedule a `render-success` beacon for `cycleId` after a quiet window,
 * provided no error has been recorded for that cycle. If `#app` has not
 * mounted yet when the window ends, wait for its first mount (up to
 * `RENDER_SUCCESS_MOUNT_WAIT_MS`), then apply a fresh quiet window from
 * that mount instead of skipping the load. Called
 * after the initial module-load cycle (covers cold load / full reload)
 * and after every successful HMR update.
 *
 * This is a positive counterpart to the existing error-only beacon
 * pipeline: the server-side post-stream validator uses it to require
 * proof a live preview actually re-rendered cleanly, not just that no
 * error happened to arrive within its own drain window. Accepted
 * limitation: an error that surfaces after this quiet window has already
 * fired keeps the same "quiet window" blind spot the server-side drain
 * already has.
 */
function scheduleRenderSuccessCheck(cycleId: number): void {
  cancelPendingRenderSuccess();
  renderSuccessTimer = setTimeout(() => {
    renderSuccessTimer = null;
    const isStaleOrErrored = (): boolean =>
      cycleId !== getCurrentCycleId() || hasCurrentCycleErrored();
    const post = (): void => {
      if (isStaleOrErrored() || !appHasMounted()) {
        return;
      }
      try {
        postToParent({ type: 'render-success', cycleId });
      } catch (err) {
        console.error('Failed to announce render success to parent:', err);
      }
    };
    if (isStaleOrErrored()) {
      return;
    }
    if (appHasMounted()) {
      post();
      return;
    }
    const appEl = document.getElementById('app');
    if (appEl === null) {
      return;
    }
    renderSuccessMountObserver = new MutationObserver(() => {
      if (!appHasMounted()) {
        return;
      }
      // Give the late mount its own quiet window so an error from its
      // first effects can still flag the cycle before we report it clean.
      cancelPendingRenderSuccess();
      renderSuccessTimer = setTimeout(() => {
        renderSuccessTimer = null;
        post();
      }, RENDER_SUCCESS_QUIET_WINDOW_MS);
    });
    renderSuccessMountObserver.observe(appEl, { childList: true });
    renderSuccessMountBackstop = setTimeout(
      cancelPendingRenderSuccess,
      RENDER_SUCCESS_MOUNT_WAIT_MS
    );
  }, RENDER_SUCCESS_QUIET_WINDOW_MS);
}

function parseViteError(data: any): {
  message: string;
  file?: string;
  frame?: string;
  name?: string;
  stack?: string;
} {
  const err = data?.err || data || {};
  const message = err.message || 'Unknown compilation error occurred';
  const frame = err.frame || '';
  const name = typeof err.name === 'string' && err.name.length > 0 ? err.name : undefined;
  const stack = typeof err.stack === 'string' && err.stack.length > 0 ? err.stack : undefined;

  const loc = err.loc;
  const file =
    loc && loc.file
      ? `${loc.file}${loc.line != null ? `:${loc.line}` : ''}${loc.column != null ? `:${loc.column}` : ''}`
      : undefined;

  return { message, file, frame, name, stack };
}

interface ForwardedErrorData {
  message: string;
  name: string;
  stack?: string;
  url?: string;
  timestamp: number;
  cycleId: number;
}

type ParsedViteError = ReturnType<typeof parseViteError>;

/**
 * Build the parent-bound payload for a parsed Vite error. Shared by the
 * automatic runtime-error buffer POST (`error-fix-request`) and the
 * user-initiated fix (`error-fix-user-requested`) so both describe the
 * error identically.
 *
 * Prefer the underlying error's name (TypeError, ReferenceError, etc.)
 * when available — `vite:initial-error` wraps a genuine runtime throw
 * from the entry module, and the agent fixes it better when it sees the
 * real class. Fall back to `CompileError` only for true Vite compile
 * failures (err.name missing).
 */
function buildForwardedError(parsed: ParsedViteError): ForwardedErrorData {
  const { message, file, frame, name, stack } = parsed;
  const composedStack = [file && `  at ${file}`, frame && `\n${frame}`]
    .filter(Boolean)
    .join('\n');
  return {
    message,
    name: name ?? 'CompileError',
    stack: stack ?? (composedStack || undefined),
    url: file,
    timestamp: Date.now(),
    cycleId: getCurrentCycleId(),
  };
}

/**
 * Forward a Vite compile/initial error to the parent builder so it can
 * post the payload to the agents' authenticated runtime-error buffer for
 * the next-turn post-hook. Async runtime errors take a different path —
 * `AiroErrorBoundary` handles those once React has mounted — so this
 * helper is only used for the Vite-specific events below.
 *
 * On top-level pages (preview loaded standalone rather than embedded in
 * the builder) `window.parent === window`; `postToParent` short-circuits
 * so we don't post messages to ourself.
 */
function notifyParentOfError(errorData: ForwardedErrorData): void {
  try {
    postToParent({
      type: 'error-fix-request',
      errorData
    });
  } catch (err) {
    console.error('Failed to notify parent of error:', err);
  }
}

function sendCompileErrorToParent(parsed: ParsedViteError) {
  try {
    notifyParentOfError(buildForwardedError(parsed));
  } catch (err) {
    console.error('Failed to send message to parent from error-client:', err);
  }
}

// Mirrors AiroErrorBoundary.PROCESSING_STATE_SYNC_TIMEOUT_MS so compile and
// runtime error overlays behave identically: show a quiet placeholder until
// the parent reports whether the agent is actively fixing, then either keep
// the placeholder (processing) or upgrade to the actionable overlay (idle).
const PROCESSING_STATE_SYNC_TIMEOUT_MS = 500;

// Grace window before reloading to recover a blank preview after a compile
// error clears. A parse error in an entry module (main/App/router) breaks the
// initial import, so `createRoot().render()` in `main.tsx` never runs and the
// app never mounts. When the fix lands, HMR swaps the fixed module but doesn't
// re-run the root render — the overlay clears yet `#app` stays empty (black
// screen). The grace lets a genuine HMR remount win before we hard-reload.
export const RECOVERY_RELOAD_GRACE_MS = 500;

// Cap on consecutive automatic recovery reloads so an unfixable parse error
// can't reload-loop. Reset once the app is confirmed mounted again.
export const MAX_CONSECUTIVE_RECOVERY_RELOADS = 2;

// sessionStorage key holding `{ count }` so the budget survives the reloads it
// triggers. Distinct from AiroErrorBoundary's render-error budget key.
const RECOVERY_RELOAD_STORAGE_KEY = 'airo-dev-compile-recovery-reload';

const isStandalonePreview = () => window.parent === window;

let overlayElement: HTMLDivElement | null = null;
// True once an HMR error has been sent — suppresses the generic dynamic-import error
// that fires moments later from index.html's import().catch().
let hasDetailedError = false;
// The compile error currently on screen (null when the preview is healthy).
let currentError: ParsedViteError | null = null;
// Parent agent state, learned via `AGENT_PROCESSING_STATE`. While the agent is
// fixing we keep the quiet placeholder instead of flashing a scary error card;
// compile errors fire transiently mid-edit as the agent rewrites a file.
let isAgentProcessing = false;
let hasProcessingSync = false;
let isFixRequested = false;
let copiedToClipboard = false;
let processingSyncTimer: ReturnType<typeof setTimeout> | null = null;
let processingStateHandler: ((event: MessageEvent) => void) | null = null;
// True once a compile error has been shown this session. Gates the blank-
// preview recovery reload so we never reload a preview that simply hasn't
// painted yet (e.g. an empty route), only one that went blank after a
// compile error broke the initial mount.
let sawCompileError = false;
let recoveryReloadTimer: ReturnType<typeof setTimeout> | null = null;
let copyStatusLiveRegion: HTMLDivElement | null = null;

function ensureCopyStatusLiveRegion(): HTMLDivElement {
  if (copyStatusLiveRegion && document.body.contains(copyStatusLiveRegion)) {
    return copyStatusLiveRegion;
  }
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  el.setAttribute('data-airo-copy-status', '');
  Object.assign(el.style, SR_ONLY_STYLE);
  el.textContent = '';
  document.body.appendChild(el);
  copyStatusLiveRegion = el;
  return el;
}

function updateCopyStatusAnnouncement(): void {
  const el = ensureCopyStatusLiveRegion();
  const next = isStandalonePreview() && copiedToClipboard
    ? t('devtools_error_overlay_copied', 'Copied')
    : '';
  if (el.textContent !== next) {
    el.textContent = next;
  }
}

function removeCopyStatusLiveRegion(): void {
  if (copyStatusLiveRegion) {
    copyStatusLiveRegion.remove();
    copyStatusLiveRegion = null;
  }
}

function removeErrorOverlay() {
  if (overlayElement) {
    overlayElement.remove();
    overlayElement = null;
  }
}

/**
 * Tear down the compile-error surface and reset all related state. Called
 * when an HMR update clears the error, when React recovers on its own, or
 * when the user dismisses the overlay.
 *
 * Exported for tests; at runtime it's driven by the HMR/initial-error
 * handlers below.
 */
export function clearCompileError() {
  currentError = null;
  isFixRequested = false;
  copiedToClipboard = false;
  hasDetailedError = false;
  if (processingSyncTimer !== null) {
    clearTimeout(processingSyncTimer);
    processingSyncTimer = null;
  }
  removeErrorOverlay();
  removeCopyStatusLiveRegion();
}

/**
 * Full state reset for tests. Clears the current error and the agent-state
 * singletons that `clearCompileError` intentionally leaves intact at
 * runtime (processing state outlives any single error), and detaches the
 * `AGENT_PROCESSING_STATE` listener so each test starts clean.
 */
export function resetErrorClientForTest() {
  clearCompileError();
  isAgentProcessing = false;
  hasProcessingSync = false;
  sawCompileError = false;
  cancelPendingRenderSuccess();
  if (recoveryReloadTimer !== null) {
    clearTimeout(recoveryReloadTimer);
    recoveryReloadTimer = null;
  }
  if (processingStateHandler) {
    window.removeEventListener('message', processingStateHandler);
    processingStateHandler = null;
  }
}

/** The app is mounted when React has rendered children into `#app`. */
function appHasMounted(): boolean {
  const appEl = document.getElementById('app');
  return appEl !== null && appEl.children.length > 0;
}

/**
 * Consecutive recovery reloads already spent. Fails closed (returns the cap)
 * when sessionStorage is unreadable so a storage failure disables auto-reload
 * rather than risking a loop.
 */
function recoveryReloadCount(): number {
  try {
    const raw = sessionStorage.getItem(RECOVERY_RELOAD_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { count?: number };
    return typeof parsed.count === 'number' ? parsed.count : 0;
  } catch (err) {
    console.warn(
      '[dev-tools] compile-error recovery reload disabled: failed to read sessionStorage budget',
      err,
    );
    return MAX_CONSECUTIVE_RECOVERY_RELOADS;
  }
}

function clearRecoveryReloadBudget(): void {
  try {
    sessionStorage.removeItem(RECOVERY_RELOAD_STORAGE_KEY);
  } catch {
    // best-effort
  }
}

function clearRecoveryReloadBudgetAfterCleanMount(): void {
  if (appHasMounted()) {
    clearRecoveryReloadBudget();
    return;
  }
  const appEl = document.getElementById('app');
  if (!appEl) return;

  const observer = new MutationObserver(function observe() {
    if (!appHasMounted()) return;
    observer.disconnect();
    clearRecoveryReloadBudget();
  });
  observer.observe(appEl, { childList: true });
  setTimeout(function timeout() {
    observer.disconnect();
  }, 30000);
}

/**
 * After a compile error clears, the preview can be left blank: a parse error
 * in an entry module breaks the initial mount, and the HMR update that
 * applies the fix swaps the module without re-running `createRoot().render()`,
 * so `#app` stays empty. Reload once the agent's turn is done and the app is
 * confirmed still blank. Budget-guarded so an unfixable error can't loop.
 *
 * Only fires when embedded (an agent is present) and idle — never mid-edit
 * (a reload would race a half-written fix) and never in standalone mode
 * (no agent; the user refreshes manually).
 */
function maybeRecoverBlankPreview(): void {
  if (isStandalonePreview()) return;
  if (isAgentProcessing) return;
  if (currentError) return;
  if (recoveryReloadTimer !== null) return;
  if (appHasMounted()) {
    // The app is healthy, whether HMR recovered it in this session or a prior
    // auto-reload remounted it before this module saw a new compile error.
    // Reset recovery bookkeeping so later unrelated errors get a fresh budget.
    sawCompileError = false;
    clearRecoveryReloadBudget();
    return;
  }
  if (!sawCompileError) return;
  if (recoveryReloadCount() >= MAX_CONSECUTIVE_RECOVERY_RELOADS) return;
  recoveryReloadTimer = setTimeout(() => {
    recoveryReloadTimer = null;
    // A new error appeared, or React mounted during the grace window — the
    // overlay/HMR path owns those, so don't reload.
    if (currentError) return;
    if (appHasMounted()) {
      sawCompileError = false;
      clearRecoveryReloadBudget();
      return;
    }
    try {
      sessionStorage.setItem(
        RECOVERY_RELOAD_STORAGE_KEY,
        JSON.stringify({ count: recoveryReloadCount() + 1 }),
      );
    } catch (err) {
      console.warn(
        '[dev-tools] compile-error recovery reload budget write failed; reload-loop protection may be limited',
        err,
      );
    }
    window.location.reload();
  }, RECOVERY_RELOAD_GRACE_MS);
}

function createOverlayCheckIcon(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('data-airo-copy-success', '');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M20 6 9 17l-5-5');
  svg.appendChild(path);
  return svg;
}

function createOverlayButton(
  text: string,
  variant: 'primary' | 'secondary',
  onClick: () => void,
  opts: { disabled?: boolean; success?: boolean } = {},
): HTMLButtonElement {
  const isPrimary = variant === 'primary';
  const disabled = Boolean(opts.disabled);
  const success = Boolean(opts.success);
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-airo-dev-tools', '');
  button.disabled = disabled;
  button.style.cssText = `
    background-color: ${isPrimary ? 'var(--color-primary)' : 'var(--color-surface)'};
    color: ${isPrimary ? 'var(--color-surface)' : 'var(--color-primary)'};
    padding: 0.5rem 1rem;
    border-radius: 0.375rem;
    border: ${isPrimary ? 'none' : '2px solid var(--color-primary)'};
    cursor: ${disabled ? 'not-allowed' : 'pointer'};
    transition: all 0.2s ease-in-out;
    font-size: 0.875rem;
    font-weight: 500;
    opacity: ${disabled ? '0.6' : '1'};
    display: flex;
    align-items: center;
    gap: 0.5rem;
  `;
  if (success) {
    button.appendChild(createOverlayCheckIcon());
  }
  button.appendChild(document.createTextNode(text));
  if (!disabled) {
    button.addEventListener('click', onClick);
  }
  return button;
}

/**
 * Quiet translucent placeholder shown while the agent is actively fixing
 * (or before the first processing-state sync). The old `#app` content stays
 * visible underneath; we only dim it so the user knows the preview is being
 * worked on without flashing a full error card on every mid-edit HMR.
 */
function buildPlaceholderOverlay(): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.id = 'airo-error-overlay';
  overlay.setAttribute('data-airo-dev-tools', '');
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9999;
    background-color: rgba(255, 255, 255, 0.7);
    pointer-events: all;
  `;
  return overlay;
}

/**
 * The actionable error overlay shown when the agent is idle and the compile
 * error is unresolved. Mirrors `AiroErrorBoundary`'s `MessageOverlay`: title,
 * intro + error details, and a "Fix this issue" action (or a clipboard
 * affordance when the preview is loaded standalone).
 */
function formatCompileOverlayIntro(standalone: boolean): string | undefined {
  // Embedded: title + error detail + CTA carry the meaning; no soft intro.
  if (!standalone) return undefined;
  return t(
    'devtools_error_overlay_standalone_intro',
    'Copy the error message and use the chat to find a fix.',
  );
}

function formatCompileOverlayDetail(parsed: ParsedViteError): string {
  const fallback = t('devtools_error_overlay_fallback_message', 'An unexpected error occurred');
  return parsed.file
    ? `${parsed.message || fallback}\n\n${parsed.file}`
    : (parsed.message || fallback);
}

function buildActionableOverlay(parsed: ParsedViteError): HTMLDivElement {
  const standalone = isStandalonePreview();

  const overlay = document.createElement('div');
  overlay.id = 'airo-error-overlay';
  overlay.setAttribute('data-airo-dev-tools', '');
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9999998;
    background-color: rgba(0, 0, 0, 0.15);
    backdrop-filter: blur(2px);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  `;

  const card = document.createElement('div');
  card.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 40rem;
    text-align: left;
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    background-color: var(--color-surface);
    padding: 2rem;
    border-radius: 1rem;
    box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.1);
    width: calc(100vw - 2em);
  `;

  const title = document.createElement('h1');
  title.textContent = t('devtools_error_overlay_title', 'Airo caught an issue');
  title.style.cssText = 'font-size: 1.5rem; font-weight: 600; color: var(--color-text-primary); margin: 0;';

  const introText = formatCompileOverlayIntro(standalone);
  const message = introText ? document.createElement('p') : null;
  if (message && introText) {
    message.textContent = introText;
    message.style.cssText = `
      color: var(--color-text-tertiary);
      font-size: 0.875rem;
      margin: 0;
      line-height: 1.4;
    `;
  }

  const detail = document.createElement('pre');
  detail.setAttribute('data-airo-error-detail', '');
  detail.textContent = formatCompileOverlayDetail(parsed);
  detail.style.cssText = `
    color: var(--color-text-secondary);
    background-color: var(--color-surface-hover);
    font-size: 0.75rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    margin: 0;
    padding: 0.5rem 0.75rem;
    border-radius: 0.375rem;
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 1.4;
  `;

  const actions = document.createElement('div');
  actions.style.cssText = 'display: flex; gap: 1rem; justify-content: flex-end; flex-wrap: wrap;';
  actions.appendChild(createOverlayButton(t('devtools_error_overlay_dismiss', 'Dismiss'), 'secondary', clearCompileError));
  if (standalone) {
    actions.appendChild(
      createOverlayButton(
        copiedToClipboard
          ? t('devtools_error_overlay_copied', 'Copied')
          : t('devtools_error_overlay_copy', 'Copy message'),
        'primary',
        () => copyErrorToClipboard(parsed),
        { success: copiedToClipboard },
      ),
    );
  } else {
    actions.appendChild(
      createOverlayButton(
        isFixRequested
          ? t('devtools_error_overlay_processing', 'Processing...')
          : t('devtools_error_overlay_ask_airo_fix', 'Fix this issue'),
        'primary',
        () => requestAgentFix(parsed),
        { disabled: isFixRequested },
      ),
    );
  }

  card.appendChild(title);
  if (message) card.appendChild(message);
  card.appendChild(detail);
  card.appendChild(actions);
  overlay.appendChild(card);
  return overlay;
}

/**
 * Render (or re-render) the overlay for `currentError`. While the agent is
 * processing — or before the first processing-state sync, and never in
 * standalone mode where there's no agent — we show the quiet placeholder;
 * otherwise the actionable overlay. Rebuilt from scratch each call so stale
 * click handlers and button states never linger.
 */
function renderErrorOverlay() {
  if (!currentError) {
    removeErrorOverlay();
    removeCopyStatusLiveRegion();
    return;
  }
  injectDevToolsStyles();
  removeErrorOverlay();
  const showPlaceholder = !isStandalonePreview() && (!hasProcessingSync || isAgentProcessing);
  overlayElement = showPlaceholder
    ? buildPlaceholderOverlay()
    : buildActionableOverlay(currentError);
  document.body.appendChild(overlayElement);
  if (!showPlaceholder && isStandalonePreview()) {
    updateCopyStatusAnnouncement();
  } else {
    removeCopyStatusLiveRegion();
  }
}

function ensureProcessingStateListener() {
  if (processingStateHandler) return;
  processingStateHandler = (event: MessageEvent) => {
    if (!event.origin || !isOriginAllowed(event)) return;
    if (event.data?.type === 'DEVTOOLS_TRANSLATIONS') {
      if (event.data.translations && typeof event.data.translations === 'object') {
        setTranslations(event.data.translations);
        renderErrorOverlay();
      }
      return;
    }
    if (event.data?.type !== 'AGENT_PROCESSING_STATE') return;
    const nowProcessing = Boolean(event.data.isProcessing);
    isAgentProcessing = nowProcessing;
    hasProcessingSync = true;
    // The agent stopped while a fix was outstanding: it either applied a
    // fix (HMR/reload will clear us) or gave up. Re-enable the button so
    // the user can retry from the re-shown overlay.
    if (!nowProcessing) isFixRequested = false;
    renderErrorOverlay();
    // When the agent finishes, a parse error that broke the initial mount
    // leaves the preview blank even though the overlay cleared. Recover it.
    if (!nowProcessing) maybeRecoverBlankPreview();
  };
  window.addEventListener('message', processingStateHandler);
}

function requestProcessingState() {
  try {
    send({ type: 'request-processing-state' });
  } catch (err) {
    console.warn('[dev-tools] request-processing-state postMessage failed:', err);
  }
}

/**
 * Present a parsed Vite compile/parse error to the user. Forwards the
 * payload to the parent for the runtime-error buffer (auto-fix path) and,
 * when embedded, syncs the agent's processing state so the overlay only
 * escalates to the actionable card once the agent is idle.
 *
 * Exported for tests; at runtime it's driven by the HMR/initial-error
 * handlers below.
 */
export function presentCompileError(parsed: ParsedViteError) {
  currentError = parsed;
  isFixRequested = false;
  copiedToClipboard = false;
  sawCompileError = true;
  markCurrentCycleErrored();
  sendCompileErrorToParent(parsed);

  if (isStandalonePreview()) {
    hasProcessingSync = true;
    isAgentProcessing = false;
    renderErrorOverlay();
    return;
  }

  ensureProcessingStateListener();
  requestProcessingState();
  if (!hasProcessingSync && processingSyncTimer === null) {
    processingSyncTimer = setTimeout(() => {
      processingSyncTimer = null;
      if (!hasProcessingSync) {
        hasProcessingSync = true;
        renderErrorOverlay();
      }
    }, PROCESSING_STATE_SYNC_TIMEOUT_MS);
  }
  renderErrorOverlay();
}

function requestAgentFix(parsed: ParsedViteError) {
  if (isFixRequested) return;
  isFixRequested = true;
  try {
    send({
      type: 'error-fix-user-requested',
      errorData: buildForwardedError(parsed),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'SecurityError') {
      // Cross-origin misconfiguration (wrong VITE_PARENT_ORIGIN). Leave the
      // button disabled — re-clicking would hit the same failure — and log
      // a diagnostic pointing at the likely cause.
      console.error('Failed to send fix request to parent: SecurityError (check VITE_PARENT_ORIGIN):', err);
    } else {
      console.error('Failed to send fix request to parent:', err);
      isFixRequested = false;
    }
  }
  renderErrorOverlay();
}

async function copyErrorToClipboard(parsed: ParsedViteError) {
  const parts = [
    `${parsed.name ?? 'CompileError'}: ${parsed.message}`,
    parsed.file && `\nLocation: ${parsed.file}`,
    parsed.frame && `\n${parsed.frame}`,
  ].filter(Boolean);
  try {
    await navigator.clipboard.writeText(parts.join('\n'));
    copiedToClipboard = true;
    renderErrorOverlay();
    setTimeout(() => {
      copiedToClipboard = false;
      if (currentError) renderErrorOverlay();
    }, 2000);
  } catch (err) {
    console.error('Failed to copy error to clipboard:', err);
  }
}

// Signal app execution before the optional dev-tools entry loads, then
// announce the initial cycle. Full-page reloads re-run this module and the
// server sees a fresh cycleId before the next render starts throwing.
postIframeBootingBeacon();
beginNewRenderCycle();
scheduleRenderSuccessCheck(getCurrentCycleId());
clearRecoveryReloadBudgetAfterCleanMount();

// Catch initial page load failures (import errors before HMR is connected).
//
// Global `window.error` / `unhandledrejection` capture is owned by
// `AiroErrorBoundary` (see its `componentDidMount`) so there's a single
// path from "async error" → parent POST, which also drives the in-iframe
// overlay. Doubling the capture here would produce two POSTs per error
// (the buffer's push-dedup window collapses them today, but that's a
// correctness trap if the dedup ever loosens). This file is now solely
// responsible for Vite-specific events.
if (import.meta.env.MODE === 'development') {
  window.addEventListener('vite:initial-error', ((event: CustomEvent) => {
    if (hasDetailedError) return; // HMR already sent a detailed error; ignore the generic import failure
    presentCompileError(parseViteError(event.detail));

    // The error may be transient (e.g. Vite dep optimization). Watch for React
    // mounting into #app -- if children appear, the app recovered on its own,
    // so we can tear down the local overlay.
    const appEl = document.getElementById('app');
    if (appEl) {
      const observer = new MutationObserver(() => {
        if (appEl.children.length > 0) {
          observer.disconnect();
          clearCompileError();
        }
      });
      observer.observe(appEl, { childList: true });
      // Stop watching after 30s if nothing mounts
      setTimeout(() => observer.disconnect(), 30000);
    }
  }) as EventListener);
}

/**
 * Pure message filter for the HMR gate relay.
 * Returns the payload to forward, or null when the message should be ignored.
 * Exported for unit testing; the relay handler in the import.meta.hot block
 * calls this and passes the result straight to import.meta.hot.send.
 */
export function hmrGateMessagePayload(e: MessageEvent): { active: boolean } | null {
  if (!e.origin || !isOriginAllowed(e)) return null;
  if (e.data?.type !== 'AGENT_PROCESSING_STATE') return null;
  return { active: Boolean(e.data.isProcessing) };
}

/** Vite `beforeUpdate`. Posts even when the HMR audit drawer is off. */
export function handlePreviewBeforeUpdate(): void {
  beginNewRenderCycle();
  postPreviewContentChanged('update');
}

/** Vite `beforeFullReload`, including the reload the HMR gate sends at turn end. */
export function handlePreviewBeforeFullReload(): void {
  if (currentError || overlayElement) {
    clearCompileError();
  }
  beginNewRenderCycle();
  postPreviewContentChanged('full-reload');
}

// Hook into Vite HMR for errors during development
if (import.meta.env.MODE === 'development' && import.meta.hot) {
  const disposeHmrLiveness: () => void = initHmrLiveness(import.meta.hot);

  const handleHmrError = (data: any) => {
    const parsed = parseViteError(data);
    console.error('Vite compile error:', parsed.file ? `${parsed.message} (${parsed.file})` : parsed.message);
    hasDetailedError = true;
    presentCompileError(parsed);
  };

  const handleAfterUpdate = () => {
    // Broadcast to window so waitForHmrSettle() can detect activity.
    window.dispatchEvent(new CustomEvent('__dev_tools_hmr_update'));
    // On a successful HMR update that follows an error, tear down the
    // overlay we showed (covers both HMR and initial-error surfaces).
    if (currentError || overlayElement) {
      clearCompileError();
    }
    // The overlay is gone, but if the fix landed for a parse error that
    // broke the initial mount, `#app` is still empty. Reload to remount
    // (no-op while the agent is mid-edit; the grace + budget guard the rest).
    maybeRecoverBlankPreview();
    scheduleRenderSuccessCheck(getCurrentCycleId());
  };

  // Start a fresh render generation before each HMR update applies.
  // Fires BEFORE the new module code runs, so the cycle rotation lands
  // at the server first and any buffered errors from the about-to-be-
  // replaced render are evicted. Errors thrown by the subsequent render
  // will be POSTed under the new cycleId and surface on the next
  // validator drain.
  // Standard Vite error event
  import.meta.hot.on('vite:error', handleHmrError);

  // Custom compile error event emitted by our error interceptor plugin
  import.meta.hot.on('compile-error', handleHmrError);

  // Recover after a successful HMR update clears a previous error
  import.meta.hot.on('vite:afterUpdate', handleAfterUpdate);

  // New render generation marker
  import.meta.hot.on('vite:beforeUpdate', handlePreviewBeforeUpdate);

  // Clear overlay before full reload so a stale one doesn't flash as the
  // new page is initializing. Also start a new cycle here: even though
  // the full reload will re-run this module (and fire `beginNewRenderCycle`
  // again at top-level), announcing it now guarantees a rotation lands
  // at the server even if the new page's init never runs (e.g. the
  // reload fails partway).
  import.meta.hot.on('vite:beforeFullReload', handlePreviewBeforeFullReload);

  // HMR audit: conditionally emit events to the parent builder for the
  // debug drawer. Toggled at runtime via SET_HMR_AUDIT postMessage — no
  // Vite restart needed. The flag resets to false on a full page reload
  // or if this file itself is edited; the builder re-sends SET_HMR_AUDIT
  // on IFRAME_READY to re-sync.
  let hmrAuditEnabled = false;
  const hmrAuditMessageHandler = (e: MessageEvent): void => {
    if (!e.origin || !isOriginAllowed(e)) return;
    if (e.data?.type === 'SET_HMR_AUDIT' && typeof e.data.enabled === 'boolean') {
      hmrAuditEnabled = e.data.enabled;
    }
  };
  window.addEventListener('message', hmrAuditMessageHandler);

  // Relay agent processing state to the Vite server so the HMR gate plugin
  // can suppress mid-turn file updates that would break the preview. The relay
  // defers the gate's turn-end full-reload while an inline edit is open, so a
  // reload never silently discards an in-progress edit (AIROBUILD-7781).
  const hmrGateRelay = createHmrGateRelay({
    send: (payload: { active: boolean }): void => import.meta.hot!.send('airo:hmr-gate', payload),
    isEditActive: isInlineEditActive,
  });
  // Catchup reload: the plugin asks us to reload instead of sending a Vite
  // full-reload we cannot cancel. The gate only emits this when it has given up
  // holding — a vanished client, or the edit-hold cap (finding #1) — so it is a
  // force-recovery. If an edit is still open we are at the cap and it is being
  // discarded, so surface the notice first.
  const hmrCatchupReload = createHmrCatchupReload({
    reload: (): void => {
      window.location.reload();
    },
    isEditActive: isInlineEditActive,
    onDiscardWhileEditing: (): void => {
      showEditDiscardedNotice();
    },
  });
  const hmrGateRelayHandler = (e: MessageEvent): void => {
    hmrGateRelay.handlePayload(hmrGateMessagePayload(e));
  };
  window.addEventListener('message', hmrGateRelayHandler);
  // Flush a held gate-clear / catchup once the edit is fully settled — closed
  // (cancel) or committed AND its save acknowledged. useTextEditing keeps the
  // signal active through the save-pending window, so the deferred reload lands
  // on written files, not stale disk text mid-save. Also publish the signal to
  // the parent so PreviewPane can defer builder refresh the same way.
  const unsubscribeInlineEdit = onInlineEditActiveChange((active: boolean): void => {
    hmrGateRelay.handleEditActiveChange(active);
    postToParent({ type: 'INLINE_EDIT_ACTIVE', active });
    // Tell the server too, so its 5-minute safety timer extends (rather than
    // opening the gate) while a long edit is held — otherwise a later
    // no-HMR-boundary write could full-reload beneath the edit (AIROBUILD-7781).
    import.meta.hot!.send('airo:edit-hold', { active });
  });
  postToParent({ type: 'INLINE_EDIT_ACTIVE', active: isInlineEditActive() });
  import.meta.hot.send('airo:edit-hold', { active: isInlineEditActive() });
  // Bootstrap the gate state for iframes that load while a turn is already in
  // progress. The builder responds with AGENT_PROCESSING_STATE, which the
  // handler above relays to Vite immediately.
  postToParent({ type: 'request-processing-state' });

  const handleHmrGateTimeout = (data: { suppressedCount?: unknown }): void => {
    postToParent({ type: 'HMR_GATE_TIMEOUT', suppressedCount: Number(data.suppressedCount ?? 0) });
  };
  import.meta.hot.on('airo:hmr-gate-timeout', handleHmrGateTimeout);

  const handleHmrCatchupReload = (): void => {
    hmrCatchupReload.handleCatchupRequest();
  };
  import.meta.hot.on('airo:hmr-catchup-reload', handleHmrCatchupReload);

  const handleAuditBeforeUpdate = (payload: { updates?: Array<{ path?: string; type?: string }> }): void => {
    if (!hmrAuditEnabled) return;
    const paths: string[] = (payload.updates ?? [])
      .map((u) => u.path)
      .filter((p): p is string => typeof p === 'string');
    postToParent({ type: 'HMR_EVENT', kind: 'update', timestamp: Date.now(), paths });
  };

  const handleAuditBeforeFullReload = (payload: { path?: string } | undefined): void => {
    if (!hmrAuditEnabled) return;
    postToParent({ type: 'HMR_EVENT', kind: 'full-reload', timestamp: Date.now(), reason: payload?.path ?? 'unknown' });
  };

  const handleAuditError = (payload: { err?: { message?: string } }): void => {
    if (!hmrAuditEnabled) return;
    postToParent({ type: 'HMR_EVENT', kind: 'error', timestamp: Date.now(), error: payload?.err?.message ?? 'compile error' });
  };

  import.meta.hot.on('vite:beforeUpdate', handleAuditBeforeUpdate);
  import.meta.hot.on('vite:beforeFullReload', handleAuditBeforeFullReload);
  import.meta.hot.on('vite:error', handleAuditError);

  // Clean up listeners on module disposal to prevent accumulation
  import.meta.hot.dispose(() => {
    disposeHmrLiveness();
    clearCompileError();
    if (recoveryReloadTimer !== null) {
      clearTimeout(recoveryReloadTimer);
      recoveryReloadTimer = null;
    }
    if (processingStateHandler) {
      window.removeEventListener('message', processingStateHandler);
      processingStateHandler = null;
    }
    window.removeEventListener('message', hmrAuditMessageHandler);
    window.removeEventListener('message', hmrGateRelayHandler);
    unsubscribeInlineEdit();
    import.meta.hot!.off('vite:error', handleHmrError);
    import.meta.hot!.off('compile-error', handleHmrError);
    import.meta.hot!.off('vite:afterUpdate', handleAfterUpdate);
    import.meta.hot!.off('vite:beforeUpdate', handlePreviewBeforeUpdate);
    import.meta.hot!.off('vite:beforeFullReload', handlePreviewBeforeFullReload);
    import.meta.hot!.off('vite:beforeUpdate', handleAuditBeforeUpdate);
    import.meta.hot!.off('vite:beforeFullReload', handleAuditBeforeFullReload);
    import.meta.hot!.off('vite:error', handleAuditError);
    import.meta.hot!.off('airo:hmr-gate-timeout', handleHmrGateTimeout);
    import.meta.hot!.off('airo:hmr-catchup-reload', handleHmrCatchupReload);
  });
}

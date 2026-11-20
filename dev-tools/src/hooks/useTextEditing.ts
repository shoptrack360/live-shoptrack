import { type MutableRefObject, useEffect, useState, useCallback, useRef, type RefObject } from "react";
import { createRoot, Root } from "react-dom/client";
import { isOriginAllowed } from "../utils/postMessage";
import { type BusTextUpdatePayload, REPAIR_ITEM_ID_OP, REPAIR_ITEM_ID_REPLY, send, TextEditErrorCode, trackEventBus } from "../utils/eventBus";
import { t } from "../utils/translations";
import { trackInlineEdit, trackNonEditableTextAttempt } from "../utils/inline-edit-tracking";
import {
  generatePreciseSelector,
  extractDevContext,
} from "../utils/element-helpers";
import {
  isDevToolsElement,
  generateSelector,
  isBodyTextElement,
  resolveContentKey,
  resolveConformTarget,
  resolveRepairTarget,
  isWithinItem,
  isInsideNavSurface,
  type ConformTarget,
  type ItemAddress,
} from "../utils/element-detection";
import { trySaveContentEdit } from "../utils/save-text-edit";
import { isInlineEditLockedForViewport, setInlineEditActive } from "../utils/inline-edit-activity";
import { generateUniqueId } from "../utils/crypto-utils";
import { classifyDeleteStrategy, DELETE_DISPATCH_RESULT, dispatchElementDelete } from "../utils/delete-strategy";
import { resolveHoverableAnchorAtPoint } from "./useImageHoverDetection";
import InlineLexicalEditor from "../components/InlineLexicalEditor";
import { htmlToJsxStructured } from "../utils/html-to-jsx";
import { insertPlainTextOnPaste, insertLineBreakOnEnter } from "../utils/contenteditable-paste";
import { createElement } from "react";
import {
  INDICATOR_MS,
  resolveEditableContainer,
  type TextEditTargetResolution,
  findBrSegment,
  unwrapAiroSpans,
  unwrapAiroSegments,
  unwrapOrReveal,
  wrapBareChildTextNodes,
  normalizeHtml,
  safeSetInnerHtml,
  getComputedStyleMap,
  isSingleLine,
  showIndicator,
  createFixedOverlay,
  watchTextReflected,
  waitForContentBacked,
  CONTENT_BACKED_TIMEOUT_REASON,
  type ContentBackedTimeoutReason,
  mergeRootAttrsOntoOverlay,
  mergeOriginalClasses,
  injectEditorCss,
  ensureBoldFontLoaded,
  extractEditableText,
  shouldNotifyDroppedEdit,
  showEditDiscardedNotice,
} from "../utils/text-editing-helpers";

// After TEXT_EDIT_DELEGATED the Builder watches the Develop turn and answers TEXT_EDIT_SUCCEEDED or
// TEXT_EDIT_FAILED (its own watcher gives up at 120 s). This is the backstop for a Builder that never
// answers; it marks the save failed without reverting the canvas.
const DELEGATED_NO_RESULT_TIMEOUT_MS: number = 150_000;
const STALL_WINDOW_MS = 2000;
const RECOVERY_WATCH_MS = 2000;

// doReveal()'s indicator/overlay writes land on document.body; excluded so a save whose edited element's parent IS document.body doesn't mistake them for HMR.
const SELF_INFLICTED_UI_SELECTOR = "#edit-mode-save-indicator, [data-airo-overlay]";

function isOwnUiMutation(record: MutationRecord): boolean {
  if (record.type !== "childList") return false;
  const nodes: Node[] = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)];
  return nodes.length > 0 && nodes.every(
    (node: Node): boolean => node instanceof Element && node.matches(SELF_INFLICTED_UI_SELECTOR),
  );
}

// Narrows a subtree-level mutation to ones that actually touch `element`, not a sibling.
function mutationTouchesElement(record: MutationRecord, element: HTMLElement): boolean {
  if (record.target === element || element.contains(record.target)) return true;
  return record.type === "childList" && Array.from(record.removedNodes).includes(element);
}

export interface PendingConform extends ConformTarget {
  selector: string;
  requestId: string;
}

/** An in-flight repair of a collection item id that cannot anchor a content key. */
export interface PendingRepair extends ItemAddress {
  selector: string;
  requestId: string;
}

/**
 * Whether an in-flight request already covers this click. Compared by address, not by selector,
 * because a repair invalidates the positional selector. Same item is a duplicate to suppress; a
 * different one supersedes and sends its own request.
 *
 * `expectedItemId` is in the comparison because the mapper peels `filter`/`slice`/`sort`, so two
 * derived lists over one array share a `collectionKey` and index 0 of each is a different item.
 * An absent id matches only an absent id — two id-less targets at one index stay a duplicate.
 */
function isSameTarget(pend: ItemAddress | null, next: ItemAddress): boolean {
  return (
    pend !== null &&
    pend.collectionKey === next.collectionKey &&
    pend.itemIndex === next.itemIndex &&
    pend.expectedItemId === next.expectedItemId
  );
}

/**
 * The conform counterpart of {@link isSameTarget}: whether an in-flight conform already covers
 * this click.
 *
 * Compared at ARRAY granularity, not item, because one conform heals the whole `.map()`.
 * `conformId` is the array declarator's loc-id, stamped on every item of that array, so it
 * discriminates two arrays in one page rather than two items. It is optional in the markup, and
 * `undefined === undefined` treats two id-less targets in one array as the same. A mismatch
 * supersedes rather than refusing: the branch cancels the earlier waits and sends its own.
 */
function isSameConformTarget(pend: ConformTarget | null, next: ConformTarget): boolean {
  return (
    pend !== null &&
    pend.page === next.page &&
    pend.arrayName === next.arrayName &&
    pend.conformId === next.conformId
  );
}

/**
 * How long a repair or conform request waits for its reply before it is abandoned.
 *
 * Generous: the reply crosses the builder, the agents service, a git commit and a preview reload.
 * Expiring early costs a click; never expiring leaves the item refusing clicks all session.
 */
const PENDING_REQUEST_TIMEOUT_MS = 30000;

/** The part of a pending round-trip that settling it needs. */
interface PendingReopen {
  selector: string;
  requestId: string;
}

/** How a reopen round-trip failed. See {@link handleReopenReply}'s `onFailure`. */
export const REOPEN_FAILURE = {
  Refused: "refused",
  HmrTimeout: "hmr-timeout",
  IdentityMismatch: "identity-mismatch",
} as const;

export type ReopenFailure = (typeof REOPEN_FAILURE)[keyof typeof REOPEN_FAILURE];

/**
 * How a round-trip settled, as {@link handleReopenReply} takes it.
 *
 * Not a wire value: each caller maps its own reply type ({@link REPAIR_ITEM_ID_REPLY}, or
 * `CONFORM_SUCCEEDED` / `CONFORM_FAILED`) onto these two members.
 */
export const REOPEN_OUTCOME = {
  Succeeded: "succeeded",
  Failed: "failed",
} as const;

export type ReopenOutcome = (typeof REOPEN_OUTCOME)[keyof typeof REOPEN_OUTCOME];

/**
 * Settle a round-trip that makes a clicked element editable and then opens it:
 * the server changed the file, HMR re-renders, and the element becomes
 * content-backed. Shared by the conform cycle and by an item-id repair, which
 * have the same shape and the same staleness hazard.
 *
 * `canReopen` is a predicate, not a boolean: the reply listener's effect bottoms out at `[]` and
 * edit mode arrives later by message, so a captured boolean stays at its mount-time `false`.
 *
 * Returns `null`, not a no-op, when this reply armed no wait, so the caller can tell "nothing to
 * cancel" from "cancel this" — a no-op would overwrite the live handle of the newer request and
 * leave its observer running on the superseded item.
 *
 * `accept` lets a caller that knows its own identity reject a match at the right POSITION but the
 * wrong element, since `pend.selector` is pure `nth-child`. Omitting it keeps the positional
 * behaviour, which is all a conform can do.
 *
 * `onFailure` takes three causes because `accept` adds one: `identity-mismatch` means the write
 * rendered and the element moved, `hmr-timeout` that nothing resolved there at all, and `refused`
 * is the server's answer. Reporting the first as the second blames a working HMR pipeline.
 */
export function handleReopenReply<P extends PendingReopen>(
  outcome: ReopenOutcome,
  incomingRequestId: string | undefined,
  pendingRef: { current: P | null },
  startEditing: (el: HTMLElement) => void,
  waitForContentBackedFn: (
    selector: string,
    cb: (el: HTMLElement) => void,
    timeout: number,
    onTimeout?: (reason: ContentBackedTimeoutReason) => void,
    accept?: (el: HTMLElement) => boolean,
  ) => () => void,
  canReopen: () => boolean,
  onFailure?: (pend: P, settled: ReopenFailure) => void,
  accept?: (el: HTMLElement) => boolean,
): (() => void) | null {
  // Ignore stale replies from a previous click (A's reply arriving after user
  // clicked B) — including stale failures, which must not clear B's ref.
  if (incomingRequestId !== pendingRef.current?.requestId) return null;
  const pend: P | null = pendingRef.current;
  pendingRef.current = null;
  if (!pend) return null;
  if (outcome === REOPEN_OUTCOME.Failed) {
    onFailure?.(pend, REOPEN_FAILURE.Refused);
    return null;
  }
  if (canReopen()) {
    // After HMR re-render, the same element is now content-backed. Poll briefly
    // for the element to reappear with a content marker, then open it.
    // A reply that said it succeeded but never re-renders is the same OUTCOME as an outright
    // refusal and takes the same path, but it is a different cause — the repair committed —
    // so it is distinguished for the caller. `onFailure` is called at most once either way.
    return waitForContentBackedFn(pend.selector, (el: HTMLElement): void => {
      if (canReopen()) startEditing(el);
    }, 4000, (reason: ContentBackedTimeoutReason): void =>
      onFailure?.(
        pend,
        reason === CONTENT_BACKED_TIMEOUT_REASON.Rejected
          ? REOPEN_FAILURE.IdentityMismatch
          : REOPEN_FAILURE.HmrTimeout,
      ), accept);
  }
  return null;
}

export function handleConformReply(
  eventType: string,
  incomingRequestId: string | undefined,
  pendingConformRef: { current: PendingConform | null },
  startEditing: (el: HTMLElement) => void,
  waitForContentBackedFn: (selector: string, cb: (el: HTMLElement) => void, timeout: number) => () => void,
  canReopen: () => boolean,
): (() => void) | null {
  if (eventType !== "CONFORM_SUCCEEDED" && eventType !== "CONFORM_FAILED") return null;
  // No `onFailure`: a conform failure stays silent, which is the behaviour this
  // path shipped with. A repair failure is not silent — see `reportRepairFailure`.
  return handleReopenReply(
    eventType === "CONFORM_SUCCEEDED" ? REOPEN_OUTCOME.Succeeded : REOPEN_OUTCOME.Failed,
    incomingRequestId,
    pendingConformRef,
    startEditing,
    waitForContentBackedFn,
    canReopen,
  );
}

/** Guards `handleEditResult` against an unrelated concurrent save's ack settling this one. */
export function shouldIgnoreContentAck(
  eventType: string,
  eventCommitId: string | undefined,
  pendingCommitId: string,
): boolean {
  const isContentAck: boolean = eventType === "CONTENT_EDIT_SUCCEEDED" || eventType === "CONTENT_EDIT_FAILED";
  return isContentAck && eventCommitId !== pendingCommitId;
}

export type SaveStatus = "idle" | "saving" | "saved";

interface TextEditingState {
  editingElement: HTMLElement | null;
  originalText: string | null;
  saveStatus: SaveStatus;
}

/** Deep-clone an element's children into a fragment for cancel/empty restore (no innerHTML). */
function snapshotElementChildren(element: HTMLElement): DocumentFragment {
  const fragment: DocumentFragment = document.createDocumentFragment();
  for (const child of Array.from(element.childNodes)) {
    fragment.appendChild(child.cloneNode(true));
  }
  return fragment;
}

/** Replace live children with a clone of a prior snapshot — avoids innerHTML (Semgrep XSS). */
function restoreElementChildren(element: HTMLElement, snapshot: DocumentFragment): void {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
  element.appendChild(snapshot.cloneNode(true));
}

/**
 * Revert `live` to `baseline` IN PLACE, reusing the live nodes rather than
 * swapping in clones — so React keeps ownership of the nodes it rendered and
 * later updates still reach the visible DOM (AIROBUILD-7781 #1). Works only when
 * the structure matches (same child count, node types, tags) — the dominant
 * case for a text edit, which mutates existing text nodes without adding or
 * removing elements. Returns false when the structure diverged so the caller can
 * fall back; sets text on each live text node (same node identity, Semgrep-safe
 * — never assigns innerHTML).
 */
function restoreChildrenInPlace(live: Node, baseline: Node): boolean {
  const liveKids: ChildNode[] = Array.from(live.childNodes);
  const baseKids: ChildNode[] = Array.from(baseline.childNodes);
  if (liveKids.length !== baseKids.length) return false;
  for (let i = 0; i < liveKids.length; i++) {
    const l: ChildNode = liveKids[i];
    const b: ChildNode = baseKids[i];
    if (l.nodeType !== b.nodeType) return false;
    if (l.nodeType === Node.TEXT_NODE) {
      if (l.textContent !== b.textContent) l.textContent = b.textContent;
    } else if (l instanceof HTMLElement && b instanceof HTMLElement) {
      if (l.tagName !== b.tagName) return false;
      syncAttributesInPlace(l, b);
      if (!restoreChildrenInPlace(l, b)) return false;
    } else {
      return false;
    }
  }
  return true;
}

/** Revert `live`'s attributes to `baseline`'s, in place (same node). */
function syncAttributesInPlace(live: HTMLElement, baseline: HTMLElement): void {
  for (const attr of Array.from(live.attributes)) {
    if (!baseline.hasAttribute(attr.name)) live.removeAttribute(attr.name);
  }
  for (const attr of Array.from(baseline.attributes)) {
    if (live.getAttribute(attr.name) !== attr.value) live.setAttribute(attr.name, attr.value);
  }
}

interface PendingSave {
  element: HTMLElement;
  originalText: string;
  commitId: string;
  /** Set on TEXT_EDIT_DELEGATED: a Develop turn is applying this edit, so a later failure keeps the customer's text. */
  delegated?: boolean;
  /** The agents server's id for that Develop turn, when the Builder forwarded one on TEXT_EDIT_DELEGATED. */
  fallbackTurnId?: string;
  /** Re-sends this exact save (same payload, same commitId); offered on the failure indicator after a delegated turn. */
  retry?: () => void;
}

export function useTextEditing(isEditModeActive: boolean, cmsInlineEditEnabled: boolean) {
  const [state, setState] = useState<TextEditingState>({
    editingElement: null,
    originalText: null,
    saveStatus: "idle",
  });
  // Legacy contentEditable baseline DOM (not an HTML string). Lexical leaves this
  // null — it edits an overlay and never mutates the target's children.
  const originalChildrenSnapshotRef = useRef<DocumentFragment | null>(null);
  // The element's markup when editing began, so cancel can tell whether anything
  // actually changed. An unchanged cancel must NOT swap in clones — that would
  // detach React's own child nodes, leaving later React updates to mutate the
  // orphaned originals while the stale clones stay on screen (AIROBUILD-7781).
  const originalMarkupSnapshotRef = useRef<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const isEditModeActiveRef: RefObject<boolean> = useRef<boolean>(isEditModeActive);
  isEditModeActiveRef.current = isEditModeActive;
  const updateState = useCallback((patch: Partial<TextEditingState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState((prev) => ({ ...prev, ...patch }));
  }, []);
  // Mirror whether an edit is in flight to error-client, so it can defer an HMR
  // full-reload that would otherwise discard the edit (AIROBUILD-7781). This
  // stays true through the save-pending window ("saving"), not just while the
  // editor is open: committing nulls `editingElement` synchronously, but the
  // save is a parent→agents→file round trip, so flushing the held reload on
  // commit would reload stale disk text and drop the pending ack. `saveStatus`
  // returns to "idle"/"saved" on the ack (or the 30s timeout), releasing it.
  useEffect(() => {
    setInlineEditActive(state.editingElement !== null || state.saveStatus === "saving");
  }, [state.editingElement, state.saveStatus]);
  useEffect(() => (): void => setInlineEditActive(false), []);

  const pendingConformRef = useRef<PendingConform | null>(null);
  const pendingRepairRef: RefObject<PendingRepair | null> = useRef<PendingRepair | null>(null);
  const pendingSaveRef = useRef<PendingSave | null>(null);
  // A delegated save this hook settled as failed (Builder's TEXT_EDIT_FAILED at its 120 s watcher, or
  // the 150 s backstop) while its text and the persistent failure indicator stay up. Kept for the
  // retry button, whose save inherits `delegated` and the turn id from it; cleared by the next save
  // (the retry included) or with the hook. No result is adopted from it — see the message handler.
  const settledDelegatedRef: MutableRefObject<PendingSave | null> = useRef<PendingSave | null>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conformWaitCancelRef = useRef<(() => void) | null>(null);
  // Its own ref rather than sharing the conform one: the two waits can overlap
  // across clicks, and overwriting a live cancel leaks its MutationObserver.
  const repairWaitCancelRef: RefObject<(() => void) | null> = useRef<(() => void) | null>(null);
  /**
   * The bound on an unanswered request. Neither reply is guaranteed to arrive — the builder can
   * drop the message, or the parent frame can navigate — and a pending ref left set makes every
   * later click on that item a silent no-op until edit mode is toggled.
   */
  const pendingRequestTimerRef: RefObject<ReturnType<typeof setTimeout> | null> = useRef<
    ReturnType<typeof setTimeout> | null
  >(null);
  /**
   * Drops everything an earlier click left behind, so only the newest click can open an editor.
   * Three things outlive a click:
   *
   * - A still-armed reopen wait. A settled reply does not mean none is armed: the observer stays
   *   live for 4s on HMR, and `startEditing` on the old element first commits the editor it
   *   replaces, closing the customer's newer one early. `editSessionRef` does not cover this.
   * - An unsettled pending ref of EITHER kind — the repair and conform refs are separate.
   * - The unanswered-request timer belonging to the abandoned request.
   */
  const cancelPendingReopenWaits: () => void = useCallback((): void => {
    conformWaitCancelRef.current?.();
    conformWaitCancelRef.current = null;
    repairWaitCancelRef.current?.();
    repairWaitCancelRef.current = null;
    pendingConformRef.current = null;
    pendingRepairRef.current = null;
    if (pendingRequestTimerRef.current !== null) {
      clearTimeout(pendingRequestTimerRef.current);
      pendingRequestTimerRef.current = null;
    }
  }, []);
  /**
   * Release a request whose reply never came, after {@link PENDING_REQUEST_TIMEOUT_MS}.
   *
   * Without this the pending ref stays set and the click handler's duplicate-suppression check
   * ({@link isSameTarget} for a repair, {@link isSameConformTarget} for a conform) silently
   * ignores every later click on that same target until edit mode is toggled. Keyed on
   * `requestId`, so a timer firing after its request settled, or after a newer click replaced it,
   * clears nothing. Cleared by `cancelPendingReopenWaits` and by the exit and unmount effects.
   */
  const armPendingRequestTimeout: <P extends PendingReopen>(
    pendingRef: RefObject<P | null>,
    requestId: string,
    onTimeout?: () => void,
  ) => void = useCallback(
    <P extends PendingReopen>(
      pendingRef: RefObject<P | null>,
      requestId: string,
      onTimeout?: () => void,
    ): void => {
      pendingRequestTimerRef.current = setTimeout((): void => {
        pendingRequestTimerRef.current = null;
        if (pendingRef.current?.requestId !== requestId) return;
        pendingRef.current = null;
        onTimeout?.();
      }, PENDING_REQUEST_TIMEOUT_MS);
    },
    [],
  );
  /**
   * Whether a settled repair or conform may open its editor. Declines while another editor is
   * open or saving. Every click path now cancels an earlier wait first — a repair, a conform and
   * an ordinary click all call `cancelPendingReopenWaits` — so this is the guard for a reply that
   * arrives while an editor opened by something other than a click is still up, not the only thing
   * standing between a stale wait and the customer's editor.
   */
  const canReopenAfterReply: () => boolean = useCallback(
    (): boolean =>
      isEditModeActiveRef.current &&
      stateRef.current.editingElement === null &&
      stateRef.current.saveStatus !== "saving",
    [],
  );
  const currentSaveTokenRef = useRef<string>("");
  const earlyMutationRef = useRef<{ commitId: string; at: number } | null>(null);
  const earlyObserverCancelRef = useRef<(() => void) | null>(null);
  // Suppresses content-HMR telemetry once unmounted; timers/observers still run untouched.
  const isMountedRef = useRef(true);
  // The still-pending save's own reveal/finish pair, so unmount can reveal and tear it down immediately.
  const activeWatchRef = useRef<{ doReveal: () => void; finish: () => void } | null>(null);

  // Lexical overlay management
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const editorRootRef = useRef<Root | null>(null);
  const lexicalCommitRef = useRef<(() => void) | null>(null);
  // Monotonic editing-session token. Bumped every time the editor is torn down so callbacks
  // captured by an earlier (possibly still-unmounting) editor instance can recognise they are
  // stale and must not touch the session that replaced them.
  const editSessionRef = useRef(0);

  // Optimistic preview overlay — shows new content without mutating React DOM
  const overlayRef = useRef<HTMLElement | null>(null);
  // The element hidden under the overlay; whoever removes the overlay reveals it again.
  const overlayHiddenRef: MutableRefObject<HTMLElement | null> = useRef<HTMLElement | null>(null);
  // Disconnects the MutationObserver that retires the overlay once the real
  // element reflects the saved value (see watchTextReflected).
  const overlayWatcherRef = useRef<(() => void) | null>(null);

  // ── Cleanup Lexical overlay ──

  const cleanupEditor = useCallback(() => {
    editSessionRef.current += 1;
    if (editorRootRef.current) {
      editorRootRef.current.unmount();
      editorRootRef.current = null;
    }
    if (editorContainerRef.current) {
      editorContainerRef.current.remove();
      editorContainerRef.current = null;
    }
    document
      .querySelectorAll("#__airo-lexical-editor")
      .forEach((el) => el.remove());
  }, []);

  const cleanupOverlay = useCallback((element?: HTMLElement) => {
    if (overlayWatcherRef.current) {
      overlayWatcherRef.current();
      overlayWatcherRef.current = null;
    }
    if (overlayRef.current) {
      overlayRef.current.remove();
      overlayRef.current = null;
    }
    if (overlayHiddenRef.current) {
      overlayHiddenRef.current.style.visibility = "";
      overlayHiddenRef.current = null;
    }
    if (element) element.style.visibility = "";
  }, []);

  const commitCleanup = useCallback(
    (onReveal?: () => void) => {
      cleanupEditor();
      onReveal?.();
      originalChildrenSnapshotRef.current = null;
      originalMarkupSnapshotRef.current = null;
      updateState({ editingElement: null, originalText: null });
    },
    [cleanupEditor, updateState],
  );

  // A delegated turn that failed, or never answered: the customer's text stays on the canvas (the
  // optimistic overlay is kept, nothing is reverted) and the indicator says so and offers a retry.
  // Reverting here would show the customer their edit disappearing while an agent turn they could
  // not see might still land it, or land something else. Shared by the message handler and the
  // pre-answer timer, so a retry that inherited `delegated` settles the same way.
  const settleDelegatedFailure: (pend: PendingSave) => void = useCallback(
    (pend: PendingSave): void => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      earlyObserverCancelRef.current?.();
      earlyObserverCancelRef.current = null;
      // Kept for the retry button: a retry of this save inherits `delegated` and the turn id.
      settledDelegatedRef.current = pend;
      const retry: (() => void) | undefined = pend.retry;
      showIndicator(
        pend.element,
        "error",
        retry
          ? t("devtools_agent_edit_not_applied_retry", "Airo couldn't apply this edit. Click here to try again.")
          : t("devtools_agent_edit_not_applied", "Airo couldn't apply this edit."),
        { persistent: retry !== undefined, onClick: retry },
      );
      pendingSaveRef.current = null;
      updateState({ saveStatus: "idle", originalText: pend.originalText });
    },
    [updateState],
  );

  const beginSave = useCallback(
    (
      element: HTMLElement,
      originalText: string,
      commitId: string,
      // A retry of a settled delegated save carries the delegation forward: whatever the retry's
      // own outcome (the server answers `skipped` while the first turn still runs, a plain failure,
      // or no answer), the customer's text is kept and the button re-offered instead of reverting.
      inherit?: Pick<PendingSave, "delegated" | "fallbackTurnId">,
    ): void => {
      currentSaveTokenRef.current = commitId;
      earlyMutationRef.current = null;
      settledDelegatedRef.current = null;
      pendingSaveRef.current = { element, originalText, commitId, ...inherit };
      updateState({ saveStatus: "saving" });
      showIndicator(element, "saving");

      earlyObserverCancelRef.current?.();
      const earlyTarget: HTMLElement = element.parentElement ?? element;
      const earlyObserver = new MutationObserver((mutations: MutationRecord[]) => {
        const isRelevant: boolean = mutations.some(
          (record: MutationRecord): boolean => !isOwnUiMutation(record) && mutationTouchesElement(record, element),
        );
        if (!isRelevant) return;
        earlyMutationRef.current = { commitId, at: Date.now() };
        earlyObserver.disconnect();
      });
      earlyObserver.observe(earlyTarget, { childList: true, characterData: true, subtree: true });
      earlyObserverCancelRef.current = (): void => earlyObserver.disconnect();

      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => {
        const pend: PendingSave | null = pendingSaveRef.current;
        if (!pend) return;
        if (pend.delegated) {
          settleDelegatedFailure(pend);
          return;
        }
        pend.element.textContent = pend.originalText;
        cleanupOverlay(pend.element);
        showIndicator(pend.element, "error");
        pendingSaveRef.current = null;
        updateState({ saveStatus: "idle" });
      }, 30_000);
    },
    [cleanupOverlay, settleDelegatedFailure, updateState],
  );

  // Offered when a delegated Develop turn fails: the same payload goes out again under the same
  // commitId while the customer's text stays on the canvas.
  const armRetry = useCallback(
    (element: HTMLElement, originalText: string, commitId: string, payload: BusTextUpdatePayload): void => {
      const retrySave: () => void = (): void => {
        // Read before beginSave clears it: the retry stays a delegated save (same turn id), so a
        // `skipped`/failed/unanswered retry re-settles with the text kept instead of reverting.
        const settled: PendingSave | null = settledDelegatedRef.current;
        const inherit: Pick<PendingSave, "delegated" | "fallbackTurnId"> | undefined =
          settled?.commitId === commitId && settled.delegated
            ? { delegated: true, fallbackTurnId: settled.fallbackTurnId }
            : undefined;
        beginSave(element, originalText, commitId, inherit);
        if (pendingSaveRef.current?.commitId === commitId) pendingSaveRef.current.retry = retrySave;
        send({ type: "TEXT_UPDATED", data: payload });
      };
      if (pendingSaveRef.current?.commitId === commitId) pendingSaveRef.current.retry = retrySave;
    },
    [beginSave],
  );

  const silentCleanup = useCallback(
    (element: HTMLElement) => {
      cleanupOverlay(element);
      cleanupEditor();
      originalChildrenSnapshotRef.current = null;
      originalMarkupSnapshotRef.current = null;
      updateState({ editingElement: null, originalText: null });
    },
    [cleanupEditor, cleanupOverlay, updateState],
  );

  const handleCommit = useCallback(
    (
      element: HTMLElement,
      originalText: string,
      newText: string,
      newHtml: string | null,
    ) => {
      if (newText === originalText && !newHtml) {
        silentCleanup(element);
        return;
      }

      // Clearing all text expresses intent to remove the element, not to keep an
      // empty box. Route to the existing delete pipeline (direct for leaf/container,
      // agent-fallback otherwise). If the element can't be classified for deletion,
      // restore rather than commit an empty edit.
      if (!newText.trim()) {
        const deleteStrategy = classifyDeleteStrategy(element);
        if (dispatchElementDelete(element, deleteStrategy) === DELETE_DISPATCH_RESULT.Refused) {
          send({ type: "MEDIA_DELETE_UNSUPPORTED" });
        }
        silentCleanup(element);
        return;
      }

      let devContext = extractDevContext(element);
      const selector = generateSelector(element);
      const preciseSelector = generatePreciseSelector(element);

      // commitId is minted up front, before either save path, so a concurrent
      // save's ack can never settle this one (see shouldIgnoreContentAck).
      const commitId = generateUniqueId();
      beginSave(element, originalText, commitId);

      // Prefer the content-layer path when the element is attributed to a
      // CMS field. Falls back to the JSX-literal AST-edit path otherwise.
      const contentSave = trySaveContentEdit(element, originalText, newText, commitId);
      if (contentSave) {
        trackInlineEdit("save", contentSave.contentTarget);

        cleanupOverlay();
        // The content edit triggers an HMR re-render that updates this element
        // to newText, usually before the save-success ACK. Only show the
        // optimistic overlay if the element doesn't already reflect newText,
        // and retire it the moment the re-render lands — otherwise the overlay
        // and the re-rendered element both paint, slightly offset (a ghost).
        if ((element.textContent ?? "").trim() !== newText.trim()) {
          const overlay = createFixedOverlay(element);
          if (overlay) {
            overlay.textContent = newText;
            overlayRef.current = overlay;
            if (element.style.visibility === "hidden") overlayHiddenRef.current = element;
            overlayWatcherRef.current = watchTextReflected(element, newText, () =>
              cleanupOverlay(element),
            );
          }
        }
        commitCleanup();
        return;
      }

      // For bound-text elements backed by a markdown content file (e.g. ReactMarkdown
      // blog paragraphs), redirect the save to that file so the AST editor performs
      // plain-text replacement in the markdown body rather than failing on {children}.
      if (element.getAttribute("data-dev-bound-text") === "true") {
        const contentFile = element.closest("[data-dev-content-file]")?.getAttribute("data-dev-content-file");
        if (contentFile) {
          devContext = { fileName: contentFile, componentName: "content", lineNumber: 1 };
        }
      }

      const payload: BusTextUpdatePayload = {
        selector,
        preciseSelector,
        oldText: originalText,
        newText,
        devContext,
      };
      if (newHtml) {
        const mergedHtml = mergeOriginalClasses(newHtml, element.getAttribute("class") || "");
        const structured = htmlToJsxStructured(mergedHtml);
        payload.newHtml = structured.childrenJsx;
        const elementTag = element.tagName.toLowerCase();
        const outputTag = structured.rootTag || "p";
        if (outputTag !== elementTag) {
          payload.newTag = outputTag;
        }
        if (structured.rootAttributes) payload.newAttributes = structured.rootAttributes;
      }

      send({
        type: "TEXT_UPDATED",
        data: payload,
      });
      armRetry(element, originalText, commitId, payload);

      // Overlay with new content — avoids mutating React-managed DOM which
      // causes removeChild crashes when HMR reconciles the fiber tree.
      cleanupOverlay();

      if (payload.newTag) {
        // Tag change: visually morph the old element toward the target tag's
        // appearance so the brief flash (~100ms until HMR) is nearly invisible.
        const targetTag = payload.newTag as string;
        const isList = targetTag === "ul" || targetTag === "ol";
        if (isList) {
          // p → list: make old element look like a list item
          element.style.display = "list-item";
          element.style.listStyleType = targetTag === "ol" ? "decimal" : "disc";
          element.style.marginLeft = "1.5rem";
        } else {
          // list → p: strip markers from old list
          element.style.listStyle = "none";
          element.style.paddingLeft = "0";
          element.style.marginLeft = "0";
        }
        element.style.visibility = "";
        commitCleanup();
      } else {
        const parsed = newHtml
          ? new DOMParser().parseFromString(newHtml, "text/html")
          : null;
        const source = parsed?.body.firstElementChild as HTMLElement | null;
        const overlay = createFixedOverlay(element);
        if (overlay) {
          if (source) {
            safeSetInnerHtml(overlay, normalizeHtml(source.innerHTML));
            mergeRootAttrsOntoOverlay(overlay, source);
          } else {
            overlay.textContent = newText;
          }
          overlayRef.current = overlay;
          if (element.style.visibility === "hidden") overlayHiddenRef.current = element;
        }
        commitCleanup();
      }
    },
    [silentCleanup, beginSave, armRetry, cleanupOverlay, commitCleanup],
  );

  // ── Segment commit (text segment inside element with <br>) ──

  const handleSegmentCommit = useCallback(
    (
      segment: HTMLElement,
      parent: HTMLElement,
      parentOriginalText: string,
      newSegmentText: string,
      newSegmentHtml: string | null,
    ) => {
      // Clone parent to compute new HTML without mutating React-managed DOM
      const clone = parent.cloneNode(true) as HTMLElement;
      const segmentIdx = Array.from(parent.childNodes).indexOf(segment);
      if (segmentIdx === -1) {
        showIndicator(parent, "error");
        unwrapOrReveal(segment);
        silentCleanup(parent);
        return;
      }
      const clonedSegment = clone.childNodes[segmentIdx] as HTMLElement;

      if (newSegmentHtml) {
        const parsed = new DOMParser().parseFromString(newSegmentHtml, "text/html");
        // ILE passes outerHTML which includes Lexical's <p> wrapper — unwrap it
        const source = parsed.body.firstElementChild?.tagName === "P"
          ? parsed.body.firstElementChild
          : parsed.body;
        const ref = clonedSegment.parentNode!;
        while (source.firstChild) ref.insertBefore(source.firstChild, clonedSegment);
        clonedSegment.remove();
      } else if (segment.hasAttribute("data-airo-wrapped")) {
        const text = clone.ownerDocument.createTextNode(newSegmentText);
        clonedSegment.parentNode!.replaceChild(text, clonedSegment);
      } else {
        clonedSegment.textContent = newSegmentText;
      }

      unwrapAiroSpans(clone);
      unwrapAiroSegments(clone);
      wrapBareChildTextNodes(clone);

      const newParentText = clone.textContent?.trim() || "";

      if (newParentText === parentOriginalText && !newSegmentHtml) {
        unwrapOrReveal(segment);
        silentCleanup(parent);
        return;
      }

      const parentInnerHtml = normalizeHtml(clone.innerHTML);
      const structured = htmlToJsxStructured("<p>" + parentInnerHtml + "</p>", !!newSegmentHtml);

      const devContext = extractDevContext(parent);
      const selector = generateSelector(parent);
      const preciseSelector = generatePreciseSelector(parent);

      // Must run before beginSave arms the pre-ack observer, or this teardown gets misread as HMR landing.
      unwrapOrReveal(segment);

      // This path always goes to TEXT_UPDATED, but a commitId is still minted
      // so pendingSaveRef is never left without one (see shouldIgnoreContentAck).
      const commitId: string = generateUniqueId();
      beginSave(parent, parentOriginalText, commitId);

      const payload: BusTextUpdatePayload = {
        selector,
        preciseSelector,
        oldText: parentOriginalText,
        newText: newParentText,
        newHtml: structured.childrenJsx,
        devContext,
      };
      send({ type: "TEXT_UPDATED", data: payload });
      armRetry(parent, parentOriginalText, commitId, payload);

      cleanupOverlay();
      const overlay = createFixedOverlay(parent);
      if (overlay) {
        safeSetInnerHtml(overlay, parentInnerHtml);
        overlayRef.current = overlay;
        overlayHiddenRef.current = parent;
        parent.style.visibility = "hidden";
      }

      commitCleanup();
    },
    [silentCleanup, beginSave, armRetry, cleanupOverlay, commitCleanup],
  );

  // ── Cancel handler ──

  const handleCancel = useCallback(
    (element: HTMLElement) => {
      trackInlineEdit("cancel", resolveContentKey(element));
      cleanupOverlay();
      // Legacy contentEditable mutates the live DOM — restore cloned children so
      // Escape/cancel shows the prior version without assigning innerHTML
      // (Semgrep XSS). Lexical never sets the snapshot (overlay-only edits).
      // Only rebuild children when the customer actually changed the markup.
      // On an unchanged cancel the live nodes are still React's own — leave them
      // untouched so React keeps ownership (restoring clones would orphan them).
      const snapshot: DocumentFragment | null = originalChildrenSnapshotRef.current;
      const changed: boolean =
        originalMarkupSnapshotRef.current === null || element.innerHTML !== originalMarkupSnapshotRef.current;
      if (snapshot !== null && element.isConnected && changed) {
        // Revert onto React's OWN nodes (same identities) so React keeps
        // ownership and later updates reach the visible DOM. Only swap clones
        // when the structure diverged — never for the common text-only edit,
        // where cloning would orphan React's nodes (#1).
        if (!restoreChildrenInPlace(element, snapshot)) {
          restoreElementChildren(element, snapshot);
        }
      }
      originalChildrenSnapshotRef.current = null;
      originalMarkupSnapshotRef.current = null;
      unwrapOrReveal(element);
      cleanupEditor();
      updateState({ editingElement: null, originalText: null });
    },
    [cleanupEditor, cleanupOverlay, updateState],
  );

  // ── Start editing (legacy contentEditable fallback) ──

  const blurHandlerRef = useRef<(() => void) | null>(null);
  const escapeKeyHandlerRef = useRef<((e: KeyboardEvent) => void) | null>(null);

  // ── Stop editing (public API, used by useHoverHint via stateRef) ──

  const stopEditing = useCallback(
    (save: boolean) => {
      const { editingElement } = stateRef.current;
      if (!editingElement) return;

      if (save) {
        if (lexicalCommitRef.current) {
          lexicalCommitRef.current();
        } else if (blurHandlerRef.current) {
          editingElement.blur();
        } else {
          showIndicator(editingElement, "error");
          handleCancel(editingElement);
        }
      } else {
        if (blurHandlerRef.current) {
          editingElement.removeEventListener("blur", blurHandlerRef.current);
          editingElement.removeEventListener("paste", insertPlainTextOnPaste);
          editingElement.removeEventListener("keydown", insertLineBreakOnEnter);
          blurHandlerRef.current = null;
          editingElement.contentEditable = "false";
        }
        if (escapeKeyHandlerRef.current) {
          editingElement.removeEventListener("keydown", escapeKeyHandlerRef.current);
          escapeKeyHandlerRef.current = null;
        }
        handleCancel(editingElement);
      }
    },
    [handleCancel],
  );

  const startEditingLegacy = useCallback(
    (element: HTMLElement, brParent?: HTMLElement) => {
      if (stateRef.current.editingElement && stateRef.current.editingElement !== element) {
        stopEditing(true);
      }

      const originalText = extractEditableText(element);
      // Snapshot for Escape/empty restore (DOM clone — not an HTML string).
      const baselineChildren: DocumentFragment = snapshotElementChildren(element);
      originalChildrenSnapshotRef.current = baselineChildren;
      // String compare only for "did markup change" — never assigned back via innerHTML.
      const originalMarkup: string = element.innerHTML;
      originalMarkupSnapshotRef.current = originalMarkup;
      const originalHasStructure = element.querySelector("a, span, em, strong, b, i, code, br") !== null;
      const parentOriginalText = brParent?.textContent?.trim() || "";
      element.contentEditable = "true";
      element.style.outline = "none";
      element.addEventListener("paste", insertPlainTextOnPaste);
      element.addEventListener("keydown", insertLineBreakOnEnter);
      element.focus();

      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }

      const onBlur = (): void => {
        // removeAttribute (not = "false") so outerHTML below doesn't carry contenteditable="false".
        element.removeAttribute("contenteditable");
        element.style.outline = "";
        element.removeEventListener("blur", onBlur);
        element.removeEventListener("paste", insertPlainTextOnPaste);
        element.removeEventListener("keydown", insertLineBreakOnEnter);
        if (escapeKeyHandlerRef.current) {
          element.removeEventListener("keydown", escapeKeyHandlerRef.current);
          escapeKeyHandlerRef.current = null;
        }
        blurHandlerRef.current = null;
        const newText = extractEditableText(element);
        const hasStructureNow = element.querySelector("a, span, em, strong, b, i, code, br") !== null;
        const htmlChanged = element.innerHTML !== originalMarkup;
        const newHtml = (originalHasStructure || hasStructureNow) && htmlChanged ? element.outerHTML : null;
        if (!newText.trim()) {
          // The browser already emptied the live DOM. handleCommit's/handleSegmentCommit's
          // empty branch only opens the delete-confirmation flow — it never restores text —
          // so a cancelled or unclassifiable delete would otherwise leave the element blank.
          // Restore before routing so cancel leaves content intact; a confirmed delete still
          // removes the element via HMR regardless of what its children currently hold.
          // Prefer the in-place revert (keeps React's node identities) when the
          // structure survived the clear; only clone-rebuild when it didn't — the
          // same orphaning-avoidance as the cancel path (#1/#2).
          if (!restoreChildrenInPlace(element, baselineChildren)) {
            restoreElementChildren(element, baselineChildren);
          }
        }
        if (brParent) {
          handleSegmentCommit(element, brParent, parentOriginalText, newText, newHtml);
        } else {
          handleCommit(element, originalText, newText, newHtml);
        }
      };

      const onEscapeKeyDown = (e: KeyboardEvent): void => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        element.removeEventListener("blur", onBlur);
        element.removeEventListener("paste", insertPlainTextOnPaste);
        element.removeEventListener("keydown", insertLineBreakOnEnter);
        element.removeEventListener("keydown", onEscapeKeyDown);
        escapeKeyHandlerRef.current = null;
        blurHandlerRef.current = null;
        element.removeAttribute("contenteditable");
        element.style.outline = "";
        handleCancel(element);
      };

      blurHandlerRef.current = onBlur;
      escapeKeyHandlerRef.current = onEscapeKeyDown;
      element.addEventListener("blur", onBlur);
      element.addEventListener("keydown", onEscapeKeyDown);

      updateState({ editingElement: element, originalText });
      // Publish before the React effect flushes so a same-tick builder refresh
      // can already see the session (AIROBUILD-7781 deferral race).
      setInlineEditActive(true);
    },
    [stopEditing, handleCommit, handleSegmentCommit, handleCancel, updateState],
  );

  // ── Start editing (Lexical) ──

  const startEditing = useCallback(
    (element: HTMLElement, brParent?: HTMLElement) => {
      if (isInlineEditLockedForViewport()) return;
      trackInlineEdit("field", resolveContentKey(element));
      if (!import.meta.env.VITE_ENABLE_LEXICAL_EDITOR) {
        startEditingLegacy(element, brParent);
        return;
      }

      if (
        stateRef.current.editingElement &&
        stateRef.current.editingElement !== element
      ) {
        stopEditing(!!lexicalCommitRef.current);
      }

      injectEditorCss();
      ensureBoldFontLoaded(element);

      const parentOriginalText = brParent?.textContent?.trim() || "";
      const originalText = extractEditableText(element);
      const elementTag = element.tagName.toLowerCase();
      const isListRoot = elementTag === "ul" || elementTag === "ol";
      const initialHtml = isListRoot
        ? normalizeHtml(element.outerHTML)
        : normalizeHtml(element.innerHTML);
      const computedStyles = getComputedStyleMap(element);

      element.style.visibility = "hidden";

      const container = document.createElement("div");
      container.id = "__airo-lexical-editor";
      container.setAttribute("data-dev-tools", "true");
      document.body.appendChild(container);
      editorContainerRef.current = container;

      const root = createRoot(container);
      editorRootRef.current = root;

      const allowBlockFormatting = !brParent && isBodyTextElement(element);

      // Token for THIS session. `cleanupEditor` bumps `editSessionRef` on every teardown, so a
      // callback fired by an outgoing editor instance (deferred unmount, late outside-mousedown,
      // late Escape) after this session has been replaced sees a mismatch and does nothing —
      // it must neither save its stale text nor tear down the replacement session.
      const mySession: number = editSessionRef.current;
      const isCurrentSession = (): boolean => editSessionRef.current === mySession;

      root.render(
        createElement(InlineLexicalEditor, {
          initialHtml,
          computedStyles,
          singleLine: isSingleLine(element),
          allowBlockFormatting,
          targetElement: element,
          onCommit: (newText: string, newHtml: string | null) => {
            if (!isCurrentSession()) return;
            if (brParent) {
              handleSegmentCommit(element, brParent, parentOriginalText, newText, newHtml);
            } else {
              handleCommit(element, originalText, newText, newHtml);
            }
          },
          onCancel: () => {
            if (!isCurrentSession()) return;
            handleCancel(element);
          },
          externalCommitRef: lexicalCommitRef,
        }),
      );

      originalChildrenSnapshotRef.current = null;
      originalMarkupSnapshotRef.current = null;
      updateState({ editingElement: element, originalText });
      setInlineEditActive(true);
    },
    [stopEditing, startEditingLegacy, handleCommit, handleSegmentCommit, handleCancel, updateState],
  );

  // Close an open edit WITHOUT committing it, and tell the customer if they had
  // typed unsaved changes. Used when the edit cannot be preserved and must not
  // write stale text — the target was replaced (detached), or the builder is
  // about to reload the preview for a destructive action such as a Restore
  // (AIROBUILD-7781 findings #1/#2). Tearing the blur handler down first is
  // what prevents a late blur-commit from writing the typed text into files
  // that the restore has already rewritten.
  const discardEditSession = useCallback((): void => {
    const element: HTMLElement | null = stateRef.current.editingElement;
    if (!element) return;
    const droppedDirty: boolean = shouldNotifyDroppedEdit(
      extractEditableText(element),
      stateRef.current.originalText,
    );
    if (blurHandlerRef.current) {
      element.removeEventListener("blur", blurHandlerRef.current); // onBlur closes over `element`, not the ref — a late blur would commit and clear the replacement session
      element.removeEventListener("paste", insertPlainTextOnPaste);
      element.removeEventListener("keydown", insertLineBreakOnEnter);
      blurHandlerRef.current = null;
      element.contentEditable = "false";
    }
    if (escapeKeyHandlerRef.current) {
      element.removeEventListener("keydown", escapeKeyHandlerRef.current);
      escapeKeyHandlerRef.current = null;
    }
    silentCleanup(element);
    if (droppedDirty) showEditDiscardedNotice();
  }, [silentCleanup]);

  const dropEditSessionWithDetachedTarget = useCallback((): void => {
    const element: HTMLElement | null = stateRef.current.editingElement;
    // Only the detach case: the element was replaced out from under an open
    // edit (e.g. the agent rewrote its content file). A still-connected target
    // is handled by its own blur/cancel path, not here.
    if (!element || element.isConnected) return;
    discardEditSession();
  }, [discardEditSession]);

  // While an edit is open, detect its target being replaced out of the DOM the
  // MOMENT it happens — an agent content rewrite does this via a surgical
  // re-render. Without this the detach is only noticed on the next click, so
  // `editingElement` stays non-null, the edit-active signal stays true, and
  // every reload hold (gate relay, builder refresh, catch-up, safety timer)
  // stays engaged — freezing the preview on the agent's changes until the user
  // clicks. Dropping it here releases the signal and surfaces the discard
  // notice immediately (AIROBUILD-7781).
  useEffect(() => {
    const element: HTMLElement | null = state.editingElement;
    if (!element) return undefined;
    const observer: MutationObserver = new MutationObserver((): void => {
      if (!element.isConnected) {
        observer.disconnect();
        dropEditSessionWithDetachedTarget();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return (): void => observer.disconnect();
  }, [state.editingElement, dropEditSessionWithDetachedTarget]);

  // The builder asks us to discard an open inline edit before it reloads the
  // preview for a destructive action — chiefly a Restore, which rewrites every
  // file. Discarding (rather than letting the edit blur-commit) stops stale
  // text from being written into the just-restored files, and surfaces the
  // discard notice (AIROBUILD-7781 finding #2). An older builder simply never
  // sends this, so there is nothing to ignore on the version-skew path.
  useEffect(() => {
    const handleDiscardRequest = (event: MessageEvent): void => {
      if (!isOriginAllowed(event)) return;
      if (event.data?.type !== "DISCARD_INLINE_EDIT") return;
      discardEditSession();
    };
    window.addEventListener("message", handleDiscardRequest);
    return (): void => window.removeEventListener("message", handleDiscardRequest);
  }, [discardEditSession]);

  // ── Click handler ──

  useEffect(() => {
    if (!isEditModeActive) return;

    const handleClick = (e: MouseEvent) => {
      if (!e.isTrusted) return;
      const rawTarget = e.target as HTMLElement;
      if (!rawTarget || isDevToolsElement(rawTarget)) return;

      // Nav links pass through to native navigation in Edit mode. Bail out
      // before we preventDefault or open the inline editor so the SPA router
      // handles the click cleanly.
      if (isInsideNavSurface(rawTarget)) return;

      // Always block navigation on clickable elements (links, buttons) in edit mode
      if (rawTarget.closest("a, button, [role='button']")) {
        e.preventDefault();
      }

      dropEditSessionWithDetachedTarget();
      if (stateRef.current.editingElement) return;
      if (stateRef.current.saveStatus === "saving") return;

      let target: HTMLElement | null = null;
      let brParent: HTMLElement | undefined;

      // Check for br-segment first — inline children of br-containing blocks
      // must be handled as segments, not standalone editable containers
      const brResult = findBrSegment(rawTarget, e.clientX, e.clientY, cmsInlineEditEnabled);
      const resolution: TextEditTargetResolution | undefined = brResult
        ? undefined : resolveEditableContainer(rawTarget, cmsInlineEditEnabled);
      if (brResult) {
        target = brResult.segment;
        brParent = brResult.parent;
      } else {
        target = resolution?.reason === null ? resolution.element : null;
      }
      if (!target) {
        if (!resolution) return;
        if (resolveHoverableAnchorAtPoint(rawTarget, e.clientX, e.clientY)?.type === "image") {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // A collection item whose id cannot anchor a content key is permanently uneditable until
        // the id is re-minted: repair it, then open. Same shape as the conform cycle below; order
        // does not currently matter (a conform target carries no content-key template), but this
        // is the narrower marker, so it goes first.
        const repair: ItemAddress | null = resolveRepairTarget(rawTarget);
        if (repair) {
          if (!isSameTarget(pendingRepairRef.current, repair)) {
            e.preventDefault();
            e.stopPropagation();
            // Emitted here because this branch returns before the funnel call at the end of the
            // block, and `content_readonly` is exactly the population a repair serves. Bounded to
            // one event per element per tab session, so the refuse path's later call is a no-op.
            trackNonEditableTextAttempt(rawTarget, e.clientX, e.clientY, resolution);
            // This click is now the authoritative one, so an earlier request's wait must go.
            cancelPendingReopenWaits();
            const requestId: string = Math.random().toString(36).slice(2);
            const pend: PendingRepair = { ...repair, selector: generatePreciseSelector(rawTarget), requestId };
            pendingRepairRef.current = pend;
            send({ type: REPAIR_ITEM_ID_OP.Request, data: repair, requestId });
            armPendingRequestTimeout(pendingRepairRef, requestId, (): void =>
              reportRepairFailure(pend, "no-reply"),
            );
          }
          return;
        }

        const conform = resolveConformTarget(rawTarget);
        if (conform) {
          if (!isSameConformTarget(pendingConformRef.current, conform)) {
            e.preventDefault();
            e.stopPropagation();
            cancelPendingReopenWaits();
            const requestId: string = Math.random().toString(36).slice(2);
            pendingConformRef.current = { ...conform, selector: generatePreciseSelector(rawTarget), requestId };
            send({ type: "CONFORM_REQUEST", data: conform, requestId });
            // No failure report: a conform failure is silent, as this path shipped.
            armPendingRequestTimeout(pendingConformRef, requestId);
          }
          return;
        }
        trackNonEditableTextAttempt(rawTarget, e.clientX, e.clientY, resolution);
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      // This click is the authoritative one too: an earlier repair's 4s reopen wait is still
      // armed here, and `canReopenAfterReply` only declines while an editor is open — so once
      // the customer closes this one, that wait would open an item they have left.
      cancelPendingReopenWaits();
      startEditing(target, brParent);
    };

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [isEditModeActive, cmsInlineEditEnabled, startEditing, dropEditSessionWithDetachedTarget, cancelPendingReopenWaits]);

  // ── Repair failures ──

  /**
   * The single path every non-success repair outcome takes — a refusal, a failed write, an older
   * per-project image answering 400 `invalid-value`, a repair that never re-rendered, or one that
   * re-rendered on a different item. Reuses `showIndicator`, the chip the other inline-edit
   * failures use; a dedicated hand-to-the-agent affordance is deferred to UX review.
   *
   * **No chip on `identity-mismatch`.** That outcome IS the proof `pend.selector` no longer
   * addresses the repaired item, so anchoring there would mark an item that is fine. The event
   * still fires, as it does when the element has left the DOM and the chip has no rect.
   */
  const reportRepairFailure: (pend: PendingRepair, reason: string) => void = useCallback(
    (pend: PendingRepair, reason: string): void => {
      trackEventBus.click("devtools.inline_edit.repair_failed", { reason });
      if (reason === REOPEN_FAILURE.IdentityMismatch) return;
      const el: HTMLElement | null = document.querySelector<HTMLElement>(pend.selector);
      if (el) showIndicator(el, "error");
    },
    [],
  );

  // ── Listen for save result from parent ──

  useEffect(() => {
    const handleEditResult = (event: MessageEvent) => {
      if (!isOriginAllowed(event)) return;
      if (!event.data?.type) return;

      if (
        event.data.type === REPAIR_ITEM_ID_REPLY.Succeeded ||
        event.data.type === REPAIR_ITEM_ID_REPLY.Failed
      ) {
        // The refusal's own bounded code, which `reportRepairFailure` reports instead of the
        // `refused` marker. The other two reasons come from the wait — see `handleReopenReply`.
        const refusalCode: string =
          typeof event.data.code === "string" && event.data.code.length > 0
            ? event.data.code
            : "unspecified";
        // The id the repair minted, which is the only non-positional thing the reply carries and
        // so the only way `accept` below can refuse a moved sibling. An older Builder's reply
        // omits it, and the wait then stays positional.
        const mintedId: string | undefined =
          typeof event.data.id === "string" && event.data.id.length > 0
            ? event.data.id
            : undefined;
        // Only a reply that armed a wait owns the handle. A stale one returns null and must
        // leave the live handle alone — see `handleReopenReply`.
        const armed: (() => void) | null = handleReopenReply(
          event.data.type === REPAIR_ITEM_ID_REPLY.Succeeded
            ? REOPEN_OUTCOME.Succeeded
            : REOPEN_OUTCOME.Failed,
          event.data.requestId as string | undefined,
          pendingRepairRef,
          startEditing,
          waitForContentBacked,
          canReopenAfterReply,
          (pend: PendingRepair, settled: ReopenFailure): void =>
            reportRepairFailure(pend, settled === REOPEN_FAILURE.Refused ? refusalCode : settled),
          mintedId === undefined
            ? undefined
            : (el: HTMLElement): boolean => isWithinItem(el, mintedId),
        );
        if (armed) repairWaitCancelRef.current = armed;
        return;
      }

      if (event.data.type === "CONFORM_SUCCEEDED" || event.data.type === "CONFORM_FAILED") {
        const armed: (() => void) | null = handleConformReply(
          event.data.type,
          event.data.requestId as string | undefined,
          pendingConformRef,
          startEditing,
          waitForContentBacked,
          canReopenAfterReply,
        );
        if (armed) conformWaitCancelRef.current = armed;
        return;
      }

      // A result for a save this hook has already settled (the Builder gave the delegated turn up, or
      // the 150 s backstop fired) is ignored: the Builder never reports on a turn again after its
      // timeout, so there is no genuine late success to adopt, and adopting a TEXT_EDIT_SUCCEEDED
      // for an already-settled save would let an unrelated result discard the kept text. A settled
      // failure is cleared by the retry button, a new edit on the element, or a reload.
      const pending: PendingSave | null = pendingSaveRef.current;
      if (!pending) return;
      if (shouldIgnoreContentAck(event.data.type, event.data.commitId as string | undefined, pending.commitId)) return;

      if (event.data.type === "TEXT_EDIT_SUCCEEDED" || event.data.type === "CONTENT_EDIT_SUCCEEDED") {
        if (saveTimeoutRef.current) {
          clearTimeout(saveTimeoutRef.current);
          saveTimeoutRef.current = null;
        }
        if (event.data.formattingDropped) {
          console.warn("[useTextEditing] formatting was dropped during save — plain text committed");
        }
        // Wait for HMR to update the element before removing overlay, otherwise
        // the stale React DOM shows old content briefly (burn-in effect).
        const el = pending.element;
        const indicator = event.data.formattingDropped ? "error" : "success";
        const eventType: "TEXT_EDIT_SUCCEEDED" | "CONTENT_EDIT_SUCCEEDED" = event.data.type;
        const myCommitId: string = pending.commitId;
        const isCurrentSave = (): boolean => currentSaveTokenRef.current === myCommitId;

        const reveal = overlayRef.current
          ? () => cleanupOverlay(el)
          : () => { el.style.visibility = ""; };

        let revealed: boolean = false;
        const doReveal = (): void => {
          if (revealed) return;
          revealed = true;
          reveal();
          showIndicator(el, indicator);
        };

        earlyObserverCancelRef.current?.();
        earlyObserverCancelRef.current = null;

        const earlyMutation: { commitId: string; at: number } | null = earlyMutationRef.current;
        if (earlyMutation && earlyMutation.commitId === myCommitId) {
          earlyMutationRef.current = null;
          doReveal();
        } else {
          const observeTarget = el.parentElement || el;

          // A mutation observed after the stall was logged means HMR landed late, not never.
          let stalledLogged: boolean = false;
          let stalledAt: number = 0;
          let finished: boolean = false;
          let stallTimeoutId: ReturnType<typeof setTimeout> | null = null;
          let recoveryTimeoutId: ReturnType<typeof setTimeout> | null = null;
          const finish = (): void => {
            if (finished) return;
            finished = true;
            observer.disconnect();
            if (stallTimeoutId) {
              clearTimeout(stallTimeoutId);
              stallTimeoutId = null;
            }
            if (recoveryTimeoutId) {
              clearTimeout(recoveryTimeoutId);
              recoveryTimeoutId = null;
            }
            if (activeWatchRef.current?.finish === finish) activeWatchRef.current = null;
          };

          const observer = new MutationObserver((mutations: MutationRecord[]) => {
            doReveal();
            if (finished) return;
            const isRelevant: boolean = mutations.some(
              (record: MutationRecord): boolean => !isOwnUiMutation(record) && mutationTouchesElement(record, el),
            );
            if (!isRelevant) return; // self-inflicted or unrelated to `el` — keep watching
            finish();
            if (!stalledLogged) return; // resolved before ever stalling — nothing to report
            if (!isMountedRef.current || !isCurrentSave()) return;
            try {
              trackEventBus.impression("devtools.content_hmr.recovered", {
                contentKey: resolveContentKey(el)?.key ?? "",
                eventType,
                delayMs: Date.now() - stalledAt,
              });
            } catch (err) {
              console.warn("[dev-tools] content-hmr-recovered tracking failed", err);
            }
          });
          observer.observe(observeTarget, { childList: true, characterData: true, subtree: true });
          activeWatchRef.current = { doReveal, finish };

          stallTimeoutId = setTimeout(() => {
            stallTimeoutId = null;
            if (finished) return;
            doReveal();
            stalledLogged = true;
            stalledAt = Date.now();
            if (isMountedRef.current && isCurrentSave()) {
              try {
                trackEventBus.impression("devtools.content_hmr.stall", {
                  contentKey: resolveContentKey(el)?.key ?? "",
                  eventType,
                });
              } catch (err) {
                console.warn("[dev-tools] content-hmr-stall tracking failed", err);
              }
            }
            recoveryTimeoutId = setTimeout(() => {
              if (finished) return;
              finish();
              if (!isMountedRef.current || !isCurrentSave()) return;
              try {
                trackEventBus.impression("devtools.content_hmr.never_recovered", {
                  contentKey: resolveContentKey(el)?.key ?? "",
                  eventType,
                });
              } catch (err) {
                console.warn("[dev-tools] content-hmr-never-recovered tracking failed", err);
              }
            }, RECOVERY_WATCH_MS);
          }, STALL_WINDOW_MS);
        }
        updateState({ saveStatus: "saved" });
        pendingSaveRef.current = null;
        setTimeout(() => {
          if (stateRef.current.saveStatus === "saved") {
            updateState({ saveStatus: "idle" });
          }
        }, INDICATOR_MS);
      } else if (event.data.type === "TEXT_EDIT_DELEGATED") {
        if (saveTimeoutRef.current) {
          clearTimeout(saveTimeoutRef.current);
        }
        pending.delegated = true;
        pending.fallbackTurnId = typeof event.data.fallbackTurnId === "string" ? event.data.fallbackTurnId : undefined;
        showIndicator(pending.element, "saving", t("devtools_agent_applying_edit", "Airo is applying your edit…"));
        saveTimeoutRef.current = setTimeout(() => {
          const pend: PendingSave | null = pendingSaveRef.current;
          if (pend && pend.commitId === pending.commitId) settleDelegatedFailure(pend);
        }, DELEGATED_NO_RESULT_TIMEOUT_MS);
      } else if (event.data.type === "TEXT_EDIT_FAILED" || event.data.type === "CONTENT_EDIT_FAILED") {
        if (pending.delegated) {
          settleDelegatedFailure(pending);
          return;
        }
        if (saveTimeoutRef.current) {
          clearTimeout(saveTimeoutRef.current);
          saveTimeoutRef.current = null;
        }
        pending.element.textContent = pending.originalText;
        cleanupOverlay(pending.element);
        const message = event.data.code === TextEditErrorCode.UnsupportedDynamicTextContent
          ? t("devtools_unsupported_dynamic_text_edit", "This text is generated by code. Ask Airo to change it instead.")
          : undefined;
        showIndicator(pending.element, "error", message);
        updateState({ saveStatus: "idle", originalText: pending.originalText });
        pendingSaveRef.current = null;
      }
    };

    window.addEventListener("message", handleEditResult);
    return () => window.removeEventListener("message", handleEditResult);
  }, [
    cleanupOverlay,
    settleDelegatedFailure,
    updateState,
    startEditing,
    reportRepairFailure,
    canReopenAfterReply,
  ]);

  // ── Cleanup on deactivation ──

  useEffect(() => {
    if (!isEditModeActive) {
      cancelPendingReopenWaits();
      pendingConformRef.current = null;
      pendingRepairRef.current = null;
      if (stateRef.current.editingElement) {
        stopEditing(false);
      }
    }
  }, [isEditModeActive, stopEditing, cancelPendingReopenWaits]);

  // ── Cleanup orphaned editors on mount (HMR can leave them behind) ──

  useEffect(() => {
    document
      .querySelectorAll("#__airo-lexical-editor, [data-airo-overlay]")
      .forEach((el) => el.remove());
    // Unwrap any leftover wrapped/segment spans from previous editing sessions
    for (const span of document.querySelectorAll("[data-airo-wrapped], [data-airo-segment]")) {
      const p = span.parentNode!;
      while (span.firstChild) p.insertBefore(span.firstChild, span);
      span.remove();
    }
  }, []);

  // ── Cleanup on unmount ──

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelPendingReopenWaits();
      cleanupEditor();
      cleanupOverlay();
      // A persistent failure indicator (delegated turn failed) outlives its save; it goes with the hook.
      document.getElementById("edit-mode-save-indicator")?.remove();
      settledDelegatedRef.current = null;
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      earlyObserverCancelRef.current?.();
      earlyObserverCancelRef.current = null;
      const activeWatch: { doReveal: () => void; finish: () => void } | null = activeWatchRef.current;
      if (activeWatch) {
        activeWatch.doReveal();
        activeWatch.finish();
      }
    };
  }, [cleanupEditor, cleanupOverlay, cancelPendingReopenWaits]);

  return {
    editingElement: state.editingElement,
    saveStatus: state.saveStatus,
    /** Ref to current state for use in other hooks' effects */
    stateRef,
    stopEditing,
    startEditing,
  };
}

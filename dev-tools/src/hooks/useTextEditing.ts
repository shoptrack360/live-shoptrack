import { useEffect, useState, useCallback, useRef, type RefObject } from "react";
import { createRoot, Root } from "react-dom/client";
import { isOriginAllowed } from "../utils/postMessage";
import { type BusTextEditDecision, type BusTextEditLifecycle, type BusTextUpdatePayload, REPAIR_ITEM_ID_OP, REPAIR_ITEM_ID_REPLY, send, TextEditErrorCode, trackEventBus } from "../utils/eventBus";
import { getTextEditDecision, mayUseTreatment, requestTextEditDecision } from "../utils/text-edit-decision";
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
  isTextEditable,
  resolveContentKey,
  resolveConformTarget,
  resolveRepairTarget,
  isWithinItem,
  isInsideNavSurface,
  isProjectOwnedText,
  isSiteNavigationLink,
  captureRecordWitness,
  recordSelector,
  recordWitnessHolds,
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
  findEditableContainer,
  resolveEditableContainer,
  type TextEditTargetResolution,
  findBrSegment,
  findBrSegmentTarget,
  wrapBrSegment,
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
  clearSaveIndicator,
  clearSaveIndicators,
  ensureBoldFontLoaded,
  extractEditableText,
  changesFormatting,
  shouldNotifyDroppedEdit,
  showEditDiscardedNotice,
  showHeldDraftDiscardNotice,
  resolveClickTarget,
  SAVE_INDICATOR_CLASS,
} from "../utils/text-editing-helpers";

// After TEXT_EDIT_DELEGATED the Builder watches the Develop turn and answers TEXT_EDIT_SUCCEEDED or
// TEXT_EDIT_FAILED (its own watcher gives up at 120 s). This is the backstop for a Builder that never
// answers; it marks the save failed without reverting the canvas.
const DELEGATED_NO_RESULT_TIMEOUT_MS: number = 150_000;
const AGENT_PRIMARY_NO_RESULT_TIMEOUT_MS: number = 300_000;
const AGENT_PRIMARY_TEXT_LIMIT = 8_000;
const STALL_WINDOW_MS = 2000;
const RECOVERY_WATCH_MS = 2000;

// doReveal()'s indicator/overlay writes land on document.body; excluded so a save whose edited element's parent IS document.body doesn't mistake them for HMR.
const SELF_INFLICTED_UI_SELECTOR = `.${SAVE_INDICATOR_CLASS}, [data-airo-overlay]`;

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

function hasMappedSource(element: HTMLElement, devContext: BusTextUpdatePayload['devContext'] = extractDevContext(element)): boolean {
  return !!devContext?.fileName && Number.isInteger(devContext.lineNumber) && devContext.lineNumber > 0;
}

function textEditSourceContext(element: HTMLElement, mapped = extractDevContext(element)): BusTextUpdatePayload['devContext'] {
  const contentFile = element.getAttribute('data-dev-bound-text') === 'true'
    ? element.closest('[data-dev-content-file]')?.getAttribute('data-dev-content-file')
    : undefined;
  return contentFile ? { fileName: contentFile, componentName: 'content', lineNumber: 1 } : mapped;
}

function textEditItemOwners(element: HTMLElement): { element: HTMLElement; id: string }[] {
  const owners: { element: HTMLElement; id: string }[] = [];
  for (let item = element.closest<HTMLElement>('[data-dev-item-id]'); item;
    item = item.parentElement?.closest<HTMLElement>('[data-dev-item-id]') ?? null) {
    const id = item.getAttribute('data-dev-item-id');
    if (id) owners.push({ element: item, id });
  }
  return owners;
}

function captureTextEditTarget(element: HTMLElement) {
  const owners = textEditItemOwners(element);
  const context = textEditSourceContext(element);
  return {
    owners,
    record: captureRecordWitness(element),
    contentKey: resolveContentKey(element)?.key,
    position: owners.length ? undefined : generatePreciseSelector(element),
    devContext: context?.fileName && context.lineNumber ? context : undefined,
  };
}

type TextEditTarget = ReturnType<typeof captureTextEditTarget>;

function resolveTextEditTarget(element: HTMLElement, original: TextEditTarget): Pick<BusTextUpdatePayload, 'selector' | 'preciseSelector' | 'devContext'> | null {
  // A record field is proven by its own record id, re-read now. The id travels with the row, so a reorder keeps it and a reused row fails.
  const proven: boolean = original.record ? recordWitnessHolds(element, original.record) : isProjectOwnedText(element);
  if (!element.isConnected || !proven) return null;
  const { owners, contentKey, position, devContext } = captureTextEditTarget(element);
  if (contentKey !== original.contentKey || owners.length !== original.owners.length ||
    owners.some((owner, i) => owner.element !== original.owners[i]?.element || owner.id !== original.owners[i]?.id) ||
    devContext?.fileName !== original.devContext?.fileName || devContext?.devId !== original.devContext?.devId) return null;

  if (original.record) {
    const preciseSelector: string = recordSelector(original.record);
    return { selector: preciseSelector, preciseSelector, devContext };
  }
  let preciseSelector: string;
  const innermost = owners[0];
  if (innermost) {
    if (owners.some(({ id }) => !/^[\w.:-]+$/.test(id))) return null;
    const anchors = owners.reverse().map(({ id }) => `[data-dev-item-id="${id}"]`).join(' ');
    const field = generatePreciseSelector(element, innermost.element);
    preciseSelector = field ? `${anchors} > ${field}` : anchors;
    const matches = document.querySelectorAll(preciseSelector);
    if (matches.length !== 1 || matches[0] !== element) return null;
  } else {
    if (!position || element.closest('[data-dev-content-list-index], [data-dev-map-index]') ||
      (position !== original.position && (!contentKey || /\[\d+\]/.test(contentKey)))) return null;
    preciseSelector = `body > ${position}`;
    if (document.querySelector(preciseSelector) !== element) return null;
  }
  return { selector: innermost ? preciseSelector : generateSelector(element), preciseSelector, devContext };
}

function refuseChangedTextTarget(element: HTMLElement): false {
  // Existing translated 'Edit failed' covers a refused draft; the draft itself stays open.
  showIndicator(element, 'error', undefined, { persistent: true });
  return false;
}

function textEditLimitMessage(originalText: string): string {
  return originalText.length > AGENT_PRIMARY_TEXT_LIMIT
    ? t('devtools_text_edit_source_too_long', 'The original text exceeds 8,000 characters. Edit it in Code view.')
    : t('devtools_text_edit_draft_too_long', 'Shorten the draft to 8,000 characters or edit it in Code view.');
}

function unconfirmedSaveMessage(): string {
  return t("devtools_save_unconfirmed", "Save could not be confirmed.");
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

type BrSegmentTarget = NonNullable<ReturnType<typeof findBrSegmentTarget>>;

/** A click selection: the editable node plus its BR-segment parent, if any. */
type EditSelection = { element: HTMLElement; brParent?: HTMLElement };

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

function reportTextEditFailure(lifecycle: BusTextEditLifecycle | undefined, reason: 'timeout' | 'capability_lost'): void {
  if (lifecycle) send({ type: 'TRACK_EVENT', kind: 'impression', eid: 'devtools.text_edit.lifecycle', properties: { ...lifecycle, stage: 'failed', reason } });
}

export type SaveStatus = "idle" | "saving" | "saved";

interface TextEditingState {
  editingElement: HTMLElement | null;
  originalText: string | null;
  saveStatus: SaveStatus;
}

export interface TextEditingOptions {
  queuedSaves?: boolean;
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

function blockConflictingSave(element: HTMLElement, pendingSaves: ReadonlyMap<string, PendingSave>, queued: boolean, retry?: () => void): boolean {
  for (const pending of pendingSaves.values()) {
    if (queued && pending.queued && pending.element !== element) continue;
    showIndicator(element, "warning", t("devtools_wait_for_pending_save", "Wait for the pending save, then try again."), { persistent: retry !== undefined, onClick: retry });
    return true;
  }
  return false;
}

function showRefusedDraft(element: HTMLElement, retry: () => void): void {
  showIndicator(element, "error", undefined, { persistent: true, onClick: retry });
}

interface LexicalDraft {
  html: string;
  segmentAnchor?: Node;
}

// BR selection can recreate the wrapper; its first source node keeps its identity.
function getSegmentAnchor(segment: HTMLElement | undefined): Node | undefined {
  return segment?.matches('[data-airo-wrapped], [data-airo-segment]') ? segment.firstChild ?? segment : segment;
}

interface PendingSave {
  queued: boolean;
  treatment: boolean;
  textEdit?: BusTextEditLifecycle;
  element: HTMLElement;
  originalText: string;
  originalChildren: DocumentFragment | null;
  commitId: string;
  timeout: ReturnType<typeof setTimeout> | null;
  earlyMutationAt: number | null;
  cancelEarlyObserver: (() => void) | null;
  lexicalDraft?: LexicalDraft;
  legacyDraftAtTimeout?: string;
  submittedText?: string;
  sizeRefused?: true;
  /** Set on TEXT_EDIT_DELEGATED: a Develop turn is applying this edit, so a later failure keeps the customer's text. */
  delegated?: boolean;
  /** The agents server's id for that Develop turn, when the Builder forwarded one on TEXT_EDIT_DELEGATED. */
  fallbackTurnId?: string;
  /** Re-sends this exact save (same payload, same commitId); offered on the failure indicator after a delegated turn. */
  retry?: () => void;
}

interface SaveWatch {
  doReveal: () => void;
  finish: () => void;
}

interface SaveOverlay {
  element: HTMLElement;
  overlay: HTMLElement;
  cancelWatcher?: () => void;
  sourceFilter?: string;
}

export function useTextEditing(isEditModeActive: boolean, cmsInlineEditEnabled: boolean, options: TextEditingOptions = {}): {
  editingElement: HTMLElement | null;
  saveStatus: SaveStatus;
  stateRef: RefObject<TextEditingState>;
  stopEditing: (save: boolean) => void;
  startEditing: (element: HTMLElement, brParent?: HTMLElement) => void;
} {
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
  const queuedSavesRef: RefObject<boolean> = useRef<boolean>(options.queuedSaves === true);
  queuedSavesRef.current = options.queuedSaves === true;
  const updateState = useCallback((patch: Partial<TextEditingState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState((prev) => ({ ...prev, ...patch }));
  }, []);
  const pendingConformRef = useRef<PendingConform | null>(null);
  const pendingRepairRef: RefObject<PendingRepair | null> = useRef<PendingRepair | null>(null);
  const pendingSavesRef = useRef<Map<string, PendingSave>>(new Map());
  const unconfirmedSavesRef = useRef<Map<string, PendingSave>>(new Map());
  const refusedDraftsRef = useRef<Map<HTMLElement, () => void>>(new Map());
  const [hasHeldDrafts, setHasHeldDrafts] = useState(false);
  // Mirror whether the customer's text can still be lost to a reload to error-client, so it can
  // defer an HMR full-reload (AIROBUILD-7781) and the builder can hold its preview refresh. That is
  // true while an editor is open, a save is in flight, or a draft is only recoverable in this
  // frame: a queued save that went unanswered, or a pre-start refusal waiting on its retry. A
  // commit nulls `editingElement` synchronously and the save is a parent→agents→file round trip,
  // so releasing on commit would reload stale disk text and drop the pending ack. The unanswered
  // and refused drafts stay out of `saveStatus` so other targets remain editable, which is why this
  // reads the refs too. The hold ends on a late settle, a superseding save, or an explicit discard.
  const syncInlineEditActive = useCallback((): void => {
    const held = unconfirmedSavesRef.current.size > 0 || refusedDraftsRef.current.size > 0;
    setHasHeldDrafts(held);
    setInlineEditActive(stateRef.current.editingElement !== null || stateRef.current.saveStatus === "saving" || held);
  }, []);
  useEffect(() => {
    syncInlineEditActive();
  }, [state.editingElement, state.saveStatus, syncInlineEditActive]);
  useEffect(() => (): void => setInlineEditActive(false), []);
  const editRef = useRef<{ decision: BusTextEditDecision; controlEligible: boolean; originalHtml: string; originalChildren: DocumentFragment | null; originalParentText?: string; reopenedSourceText?: string; reopenedDraftText?: string; reopenedOverlay?: Node; reopenedSaveId?: string; lifecycle?: BusTextEditLifecycle; target?: TextEditTarget } | null>(null);
  const clickSequenceRef = useRef<number>(0);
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
    // A newer selection or cancel supersedes any deferred text-edit decision still in flight.
    clickSequenceRef.current += 1;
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
  // Suppresses content-HMR telemetry once unmounted; timers/observers still run untouched.
  const isMountedRef = useRef(true);
  const latestSaveRef = useRef<WeakMap<HTMLElement, string>>(new WeakMap());
  const saveWatchesRef = useRef<Set<SaveWatch>>(new Set());

  // Lexical overlay management
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const editorRootRef = useRef<Root | null>(null);
  const lexicalCommitRef = useRef<(() => void) | null>(null);
  // Monotonic editing-session token. Bumped every time the editor is torn down so callbacks
  // captured by an earlier (possibly still-unmounting) editor instance can recognise they are
  // stale and must not touch the session that replaced them.
  const editSessionRef = useRef(0);

  const overlaysRef = useRef<Map<HTMLElement, SaveOverlay>>(new Map());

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

  const cleanupOverlay = useCallback((element: HTMLElement) => {
    const saved: SaveOverlay | undefined = overlaysRef.current.get(element);
    saved?.cancelWatcher?.();
    saved?.overlay.remove();
    overlaysRef.current.delete(element);
    if (saved?.sourceFilter !== undefined) element.style.filter = saved.sourceFilter;
    element.style.visibility = "";
  }, []);

  const discardUnconfirmedDraft = useCallback((pending: PendingSave): void => {
    pending.cancelEarlyObserver?.();
    const { element, originalChildren, legacyDraftAtTimeout } = pending;
    if (element.isConnected && originalChildren && pending.earlyMutationAt === null &&
      legacyDraftAtTimeout !== undefined && extractEditableText(element) === legacyDraftAtTimeout) {
      if (!restoreChildrenInPlace(element, originalChildren)) restoreElementChildren(element, originalChildren);
    }
    cleanupOverlay(element);
    clearSaveIndicator(element);
  }, [cleanupOverlay]);

  const dropUnconfirmed = useCallback((commitId: string, discard = false): void => {
    const pending = unconfirmedSavesRef.current.get(commitId);
    if (discard && pending) discardUnconfirmedDraft(pending);
    unconfirmedSavesRef.current.delete(commitId);
    syncInlineEditActive();
  }, [discardUnconfirmedDraft, syncInlineEditActive]);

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

  const failSave = useCallback(
    (pending: PendingSave, reason: 'timeout' | 'failed' | 'partial', message?: string, retry?: () => void): void => {
      pending.cancelEarlyObserver?.();
      if (reason === 'timeout') reportTextEditFailure(pending.textEdit, reason);
      // A partial save already committed source, so restoring the old text would hide it.
      if (reason !== 'partial' && (pending.earlyMutationAt === null || (!pending.queued && !retry)) && pending.originalChildren !== null) {
        if (!restoreChildrenInPlace(pending.element, pending.originalChildren)) {
          restoreElementChildren(pending.element, pending.originalChildren);
        }
      }
      cleanupOverlay(pending.element);
      if (isEditModeActiveRef.current) {
        if (retry) showRefusedDraft(pending.element, retry);
        else showIndicator(pending.element, reason === 'partial' ? "warning" : "error", message, { persistent: pending.treatment });
      }
      updateState({ saveStatus: pendingSavesRef.current.size ? "saving" : "idle" });
    },
    [cleanupOverlay, updateState],
  );

  // A delegated turn that failed, or never answered: the customer's text stays on the canvas (the
  // optimistic overlay is kept, nothing is reverted) and the indicator says so and offers a retry.
  // Reverting here would show the customer their edit disappearing while an agent turn they could
  // not see might still land it, or land something else. The caller has already removed `pend` from
  // pendingSavesRef; the retry closure keeps the record, so a late result for it finds nothing to settle.
  const settleDelegatedFailure = useCallback(
    (pend: PendingSave): void => {
      if (pend.timeout) clearTimeout(pend.timeout);
      pend.timeout = null;
      pend.cancelEarlyObserver?.();
      pend.cancelEarlyObserver = null;
      const retry: (() => void) | undefined = pend.retry;
      if (isEditModeActiveRef.current) showIndicator(
        pend.element,
        "error",
        retry
          ? t("devtools_agent_edit_not_applied_retry", "Airo couldn't apply this edit. Click here to try again.")
          : t("devtools_agent_edit_not_applied", "Airo couldn't apply this edit."),
        { persistent: retry !== undefined, onClick: retry },
      );
      updateState({ saveStatus: pendingSavesRef.current.size ? "saving" : "idle" });
    },
    [updateState],
  );

  const holdDraft = useCallback((pending: PendingSave, message: string): void => {
    const { element, commitId } = pending;
    unconfirmedSavesRef.current.set(commitId, pending);
    if (!import.meta.env.VITE_ENABLE_LEXICAL_EDITOR && pending.earlyMutationAt === null) {
      pending.legacyDraftAtTimeout = extractEditableText(element);
    }
    const saved = overlaysRef.current.get(element);
    if (saved && saved.sourceFilter === undefined) {
      // Hide the source without removing it from hit testing or text eligibility.
      saved.sourceFilter = element.style.filter;
      element.style.filter = "opacity(0)";
      element.style.visibility = "";
    }
    if (isEditModeActiveRef.current) showIndicator(element, "warning", message, { persistent: true });
    updateState({ saveStatus: pendingSavesRef.current.size ? "saving" : "idle" });
    syncInlineEditActive();
  }, [updateState, syncInlineEditActive]);

  const beginSave = useCallback(
    (
      element: HTMLElement,
      originalText: string,
      commitId: string,
      agentPrimary: boolean = false,
      // A retry of a settled delegated save carries the delegation forward: whatever the retry's
      // own outcome (the server answers `skipped` while the first turn still runs, a plain failure,
      // or no answer), the customer's text is kept and the button re-offered instead of reverting.
      inherit?: Pick<PendingSave, "delegated" | "fallbackTurnId" | "originalChildren" | "textEdit">,
    ): void => {
      const queued: boolean = queuedSavesRef.current && agentPrimary;
      const pending: PendingSave = { queued, treatment: agentPrimary || editRef.current?.decision.effectiveCohort === 'on', textEdit: editRef.current?.lifecycle, element, originalText, originalChildren: editRef.current?.originalChildren ?? null, commitId, timeout: null, earlyMutationAt: null, cancelEarlyObserver: null, ...inherit };
      if (!queued) {
        for (const watch of saveWatchesRef.current) { watch.doReveal(); watch.finish(); }
      }
      const previous: string | undefined = latestSaveRef.current.get(element);
      if (previous !== undefined) {
        unconfirmedSavesRef.current.get(previous)?.cancelEarlyObserver?.();
        unconfirmedSavesRef.current.delete(previous);
      }
      latestSaveRef.current.set(element, commitId);
      refusedDraftsRef.current.delete(element);
      pendingSavesRef.current.set(commitId, pending);
      updateState({ saveStatus: "saving" });
      syncInlineEditActive();
      showIndicator(element, "saving");

      const earlyTarget: HTMLElement = element.parentElement ?? element;
      const earlyObserver: MutationObserver = new MutationObserver((mutations: MutationRecord[]) => {
        const isRelevant: boolean = mutations.some(
          (record: MutationRecord): boolean => !isOwnUiMutation(record) && mutationTouchesElement(record, element),
        );
        if (!isRelevant) return;
        pending.earlyMutationAt = Date.now();
        earlyObserver.disconnect();
      });
      earlyObserver.observe(earlyTarget, { childList: true, characterData: true, subtree: true });
      pending.cancelEarlyObserver = (): void => earlyObserver.disconnect();
      pending.timeout = setTimeout((): void => {
        if (!pendingSavesRef.current.delete(commitId)) return;
        pending.timeout = null;
        if (queued) {
          holdDraft(pending, unconfirmedSaveMessage());
        } else if (pending.delegated) settleDelegatedFailure(pending);
        else failSave(pending, "timeout");
      }, agentPrimary ? AGENT_PRIMARY_NO_RESULT_TIMEOUT_MS : 30_000);
    },
    [failSave, settleDelegatedFailure, updateState, syncInlineEditActive, holdDraft],
  );

  // A pre-start refusal can retry only through treatment, under a new commit ID.
  // Delegated control retries keep their original ID.
  const armRetry = useCallback(
    (element: HTMLElement, originalText: string, commitId: string, payload: BusTextUpdatePayload, lexicalDraft?: LexicalDraft): void => {
      const agentPrimary = payload.inlineEditRequestOrigin === "agent_primary";
      const selectedTarget = editRef.current?.target;
      const arm = (pending: PendingSave): void => {
        pending.lexicalDraft = lexicalDraft;
        if (agentPrimary) pending.submittedText = payload.newText;
        const retry = (): void => {
          if (latestSaveRef.current.get(element) !== pending.commitId) return;
          if (agentPrimary && (!isEditModeActiveRef.current || !element.isConnected
            || stateRef.current.editingElement || getTextEditDecision().effectiveCohort !== 'on')) return;
          let retryPayload = payload;
          if (agentPrimary) {
            const target = selectedTarget && resolveTextEditTarget(element, selectedTarget);
            if (!target || extractEditableText(element) !== originalText) {
              // The target no longer proves to be this text, so the retry can never run: the draft is not recoverable, and keeping its hold would block reloads forever.
              refusedDraftsRef.current.delete(element);
              syncInlineEditActive();
              refuseChangedTextTarget(element);
              return;
            }
            retryPayload = { ...payload, ...target };
          }
          if (blockConflictingSave(element, pendingSavesRef.current, agentPrimary && queuedSavesRef.current, retry)) return;
          const nextId: string = agentPrimary ? generateUniqueId() : pending.commitId;
          beginSave(
            element,
            originalText,
            nextId,
            agentPrimary,
            { originalChildren: agentPrimary ? null : pending.originalChildren, textEdit: pending.textEdit, ...(pending.delegated ? { delegated: true, fallbackTurnId: pending.fallbackTurnId } : {}) },
          );
          const next: PendingSave | undefined = pendingSavesRef.current.get(nextId);
          if (next) arm(next);
          send({ type: "TEXT_UPDATED", data: agentPrimary ? { ...retryPayload, commitId: nextId } : retryPayload });
        };
        pending.retry = retry;
      };
      const pending: PendingSave | undefined = pendingSavesRef.current.get(commitId);
      if (pending) arm(pending);
    },
    [beginSave, syncInlineEditActive],
  );

  const silentCleanup = useCallback(
    (element: HTMLElement) => {
      // A reopened unanswered draft closed without a new save is discarded; nothing is left to hold for.
      const reopenedSaveId: string | undefined = editRef.current?.reopenedSaveId;
      if (reopenedSaveId !== undefined) dropUnconfirmed(reopenedSaveId, true);
      cleanupOverlay(element);
      cleanupEditor();
      originalChildrenSnapshotRef.current = null;
      originalMarkupSnapshotRef.current = null;
      updateState({ editingElement: null, originalText: null });
    },
    [cleanupEditor, cleanupOverlay, updateState, dropUnconfirmed],
  );

  // Closing a reopened, still-unanswered draft untouched keeps the original save: no second write, same commit ID,
  // and the held display (the whole element, siblings included) comes back as it was.
  const closeUnchangedReopened = useCallback((element: HTMLElement, newText: string, changedMarkup: boolean, segment?: HTMLElement): boolean => {
    const edit = editRef.current;
    const heldDraft: PendingSave | undefined = edit?.reopenedSaveId === undefined ? undefined : unconfirmedSavesRef.current.get(edit.reopenedSaveId);
    if (!heldDraft || changedMarkup || newText !== edit?.reopenedDraftText) return false;
    if (segment) unwrapOrReveal(segment);
    commitCleanup();
    cleanupOverlay(element);
    const overlay: HTMLElement | null = createFixedOverlay(element);
    if (overlay) {
      if (edit.reopenedOverlay) overlay.replaceChildren(...Array.from(edit.reopenedOverlay.childNodes));
      else overlay.textContent = newText;
      overlaysRef.current.set(element, { element, overlay });
    }
    holdDraft(heldDraft, heldDraft.sizeRefused ? textEditLimitMessage(heldDraft.originalText) : unconfirmedSaveMessage());
    return true;
  }, [commitCleanup, cleanupOverlay, holdDraft]);

  const handleCommit = useCallback(
    (
      element: HTMLElement,
      originalText: string,
      newText: string,
      newHtml: string | null,
      segment?: HTMLElement,
      rootChanged: boolean = false,
      draftHtml?: string,
      // Display only: the whole parent's markup, so a words-only segment save keeps its line breaks and siblings until the source lands.
      overlayHtml?: string,
    ) => {
      const edit: typeof editRef.current = editRef.current;
      if (closeUnchangedReopened(element, newText, !!newHtml || rootChanged, segment)) return;
      originalText = edit?.reopenedSourceText ?? originalText;
      if (newText === originalText && !newHtml) {
        if (segment) unwrapOrReveal(segment);
        silentCleanup(element);
        return;
      }

      const currentCohort: 'on' | 'off' = getTextEditDecision().effectiveCohort;
      const target = edit?.target && resolveTextEditTarget(element, edit.target);
      if (edit?.target && !target) return refuseChangedTextTarget(element);
      // The text writer replaces children only: root alignment/list/tag never reach the file. Refuse it on an
      // effective-treatment target (keyboard shortcuts included), keep the draft, and send nothing.
      if (rootChanged && newText.trim() && edit?.decision.effectiveCohort === 'on') {
        showIndicator(element, "error", undefined, { persistent: true });
        return false;
      }
      const formattingChanged: boolean = edit?.decision.effectiveCohort === 'on' && !!newText.trim()
        && changesFormatting(edit.originalHtml, newHtml, element.tagName);
      const agentPrimary: boolean = edit?.decision.effectiveCohort === 'on' && newText !== originalText && !formattingChanged;
      if (edit?.decision.effectiveCohort === 'on' && currentCohort !== 'on' && !edit.controlEligible) {
        showIndicator(element, "error", undefined, { persistent: true });
        reportTextEditFailure(edit.lifecycle, "capability_lost");
        return false;
      }
      const useAgentPrimary: boolean = agentPrimary && currentCohort === 'on';
      if (useAgentPrimary && (originalText.length > AGENT_PRIMARY_TEXT_LIMIT || newText.length > AGENT_PRIMARY_TEXT_LIMIT)) {
        showIndicator(element, 'error', textEditLimitMessage(originalText), { persistent: true });
        return false;
      }
      if (blockConflictingSave(element, pendingSavesRef.current, useAgentPrimary && queuedSavesRef.current)) return false;

      // Clearing all text expresses intent to remove the element, not to keep an
      // empty box. Route to the existing delete pipeline (direct for leaf/container,
      // agent-fallback otherwise). If the element can't be classified for deletion,
      // restore rather than commit an empty edit.
      if (!newText.trim() && !useAgentPrimary) {
        const snapshot: DocumentFragment | null = originalChildrenSnapshotRef.current;
        if (snapshot !== null && !restoreChildrenInPlace(element, snapshot)) {
          restoreElementChildren(element, snapshot);
        }
        const deleteStrategy = classifyDeleteStrategy(element);
        if (dispatchElementDelete(element, deleteStrategy) === DELETE_DISPATCH_RESULT.Refused) {
          send({ type: "MEDIA_DELETE_UNSUPPORTED" });
        }
        silentCleanup(element);
        return;
      }

      const devContext = useAgentPrimary ? target?.devContext : extractDevContext(element);
      if (edit?.decision.effectiveCohort === 'on' && !useAgentPrimary
        && (!edit.controlEligible || (resolveContentKey(element) ? formattingChanged : !hasMappedSource(element, devContext)))) {
        showIndicator(element, "error", undefined, { persistent: true });
        return false;
      }
      const lexicalDraft: LexicalDraft | undefined = useAgentPrimary && draftHtml !== undefined
        ? { html: draftHtml, segmentAnchor: getSegmentAnchor(segment) }
        : undefined;
      if (segment) unwrapOrReveal(segment);
      const selector = useAgentPrimary && target ? target.selector : generateSelector(element);
      const preciseSelector = useAgentPrimary && target ? target.preciseSelector : generatePreciseSelector(element);

      // commitId is minted up front, before either save path, so a concurrent
      // save's ack can never settle this one (see shouldIgnoreContentAck).
      const commitId = generateUniqueId();
      beginSave(element, originalText, commitId, useAgentPrimary);

      // Prefer the content-layer path when the element is attributed to a
      // CMS field. Falls back to the JSX-literal AST-edit path otherwise.
      const contentSave: ReturnType<typeof trySaveContentEdit> = useAgentPrimary ? null : trySaveContentEdit(element, originalText, newText, commitId, undefined, edit?.lifecycle);
      if (contentSave) {
        trackInlineEdit("save", contentSave.contentTarget);

        cleanupOverlay(element);
        // The content edit triggers an HMR re-render that updates this element
        // to newText, usually before the save-success ACK. Only show the
        // optimistic overlay if the element doesn't already reflect newText,
        // and retire it the moment the re-render lands — otherwise the overlay
        // and the re-rendered element both paint, slightly offset (a ghost).
        if ((element.textContent ?? "").trim() !== newText.trim()) {
          const overlay = createFixedOverlay(element);
          if (overlay) {
            overlay.textContent = newText;
            overlaysRef.current.set(element, { element, overlay, cancelWatcher: watchTextReflected(element, newText, () => cleanupOverlay(element)) });
          }
        }
        commitCleanup();
        return;
      }

      const payload: BusTextUpdatePayload = {
        commitId,
        textEdit: edit?.lifecycle,
        ...(useAgentPrimary ? { inlineEditRequestOrigin: 'agent_primary' as const } : {}),
        selector,
        preciseSelector,
        oldText: originalText,
        newText,
        devContext: useAgentPrimary ? devContext : textEditSourceContext(element, devContext),
      };
      // A control list save still needs JSX children even when only its words changed.
      const markup = newHtml ?? (element.tagName === 'UL' || element.tagName === 'OL' ? draftHtml : undefined);
      if (markup && !useAgentPrimary) {
        const originalClasses: string = element.hasAttribute('data-dev-fs-mask')
          ? Array.from(element.classList).filter((name: string): boolean => name !== 'fs-mask').join(' ')
          : element.className;
        let mergedHtml = mergeOriginalClasses(markup, originalClasses);
        if (element.hasAttribute('data-dev-fs-mask')) {
          // Our draft mask lives on the live element's outerHTML; it must not reach saved JSX.
          const doc = new DOMParser().parseFromString(mergedHtml, 'text/html');
          const root = doc.body.firstElementChild;
          if (root && !originalClasses.split(/\s+/).includes('fs-mask')) {
            root.classList.remove('fs-mask');
            if (!root.getAttribute('class')) root.removeAttribute('class');
            mergedHtml = root.outerHTML;
          }
        }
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
      armRetry(element, originalText, commitId, payload, lexicalDraft);

      // Overlay with new content — avoids mutating React-managed DOM which
      // causes removeChild crashes when HMR reconciles the fiber tree.
      cleanupOverlay(element);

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
        const displayMarkup: string | undefined = markup ?? overlayHtml;
        const parsed = displayMarkup
          ? new DOMParser().parseFromString(displayMarkup, "text/html")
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
          overlaysRef.current.set(element, { element, overlay });
        }
        commitCleanup();
      }
    },
    [silentCleanup, beginSave, armRetry, cleanupOverlay, commitCleanup, closeUnchangedReopened],
  );

  // ── Segment commit (text segment inside element with <br>) ──

  const handleSegmentCommit = useCallback(
    (
      segment: HTMLElement,
      parent: HTMLElement,
      parentOriginalText: string,
      newSegmentText: string,
      newSegmentHtml: string | null,
      draftHtml?: string,
    ) => {
      const edit: typeof editRef.current = editRef.current;
      if (edit?.decision.effectiveCohort === 'on' && !isProjectOwnedText(parent)) {
        showIndicator(parent, "error", undefined, { persistent: true });
        return false;
      }
      parentOriginalText = edit?.reopenedSourceText ?? parentOriginalText;
      // Clone parent to compute new HTML without mutating React-managed DOM
      const clone = parent.cloneNode(true) as HTMLElement;
      const segmentIdx = Array.from(parent.childNodes).indexOf(segment);
      if (segmentIdx === -1) {
        showIndicator(parent, "error", undefined, { persistent: editRef.current?.decision.effectiveCohort === 'on' });
        unwrapOrReveal(segment);
        silentCleanup(parent);
        return;
      }
      const clonedSegment = clone.childNodes[segmentIdx] as HTMLElement;

      if (newSegmentHtml) {
        const parsed = new DOMParser().parseFromString(newSegmentHtml, "text/html");
        const wrapper = parsed.body.firstElementChild;
        const source = wrapper?.tagName === "P" ? wrapper : parsed.body;
        if (source === wrapper && edit?.decision.effectiveCohort === 'on') {
          // Lexical edits the segment's contents, not its authored inline wrapper.
          clonedSegment.replaceChildren();
          while (source.firstChild) clonedSegment.appendChild(source.firstChild);
        } else {
          while (source.firstChild) clonedSegment.before(source.firstChild);
          clonedSegment.remove();
        }
      } else if (segment.hasAttribute("data-airo-wrapped")) {
        const text = clone.ownerDocument.createTextNode(newSegmentText);
        clonedSegment.parentNode!.replaceChild(text, clonedSegment);
      } else {
        clonedSegment.textContent = newSegmentText;
      }

      unwrapAiroSpans(clone);
      unwrapAiroSegments(clone);
      wrapBareChildTextNodes(clone);

      const treatmentEdit = edit?.decision.effectiveCohort === 'on';
      const currentCohort: 'on' | 'off' = getTextEditDecision().effectiveCohort;
      const replacementParentHtml: string | null = newSegmentHtml ? clone.outerHTML : null;
      const replacementParentText = extractEditableText(clone);
      const sourceParentText = edit?.reopenedSourceText ?? edit?.originalParentText ?? parentOriginalText;
      if (closeUnchangedReopened(parent, replacementParentText, !!replacementParentHtml, segment)) return;
      if (treatmentEdit && currentCohort === 'on') {
        if (replacementParentText !== sourceParentText &&
          !changesFormatting(edit.originalHtml, replacementParentHtml, parent.tagName)) {
          return handleCommit(parent, sourceParentText, replacementParentText, replacementParentHtml, segment, false, draftHtml, clone.outerHTML);
        }
      }

      const newParentText: string = clone.textContent?.trim() || "";

      if (!newSegmentHtml && (treatmentEdit ? replacementParentText === sourceParentText : newParentText === parentOriginalText)) {
        unwrapOrReveal(segment);
        silentCleanup(parent);
        return;
      }
      if (treatmentEdit && currentCohort !== 'on' && !editRef.current?.controlEligible) {
        showIndicator(parent, "error", undefined, { persistent: true });
        reportTextEditFailure(edit.lifecycle, "capability_lost");
        return false;
      }

      if (edit?.target && !resolveTextEditTarget(parent, edit.target)) return refuseChangedTextTarget(parent);
      if (blockConflictingSave(parent, pendingSavesRef.current, false)) return false;

      const parentInnerHtml = normalizeHtml(clone.innerHTML);
      const structured = htmlToJsxStructured("<p>" + parentInnerHtml + "</p>", !!newSegmentHtml);

      const devContext = extractDevContext(parent);
      if (treatmentEdit && (!editRef.current?.controlEligible || !devContext?.fileName || !Number.isInteger(devContext.lineNumber) || devContext.lineNumber <= 0)) {
        showIndicator(parent, "error", undefined, { persistent: true });
        return false;
      }
      const selector = generateSelector(parent);
      const preciseSelector = generatePreciseSelector(parent);

      // Must run before beginSave arms the pre-ack observer, or this teardown gets misread as HMR landing.
      unwrapOrReveal(segment);

      // This path always goes to TEXT_UPDATED, but a commitId is still minted
      // so every save has a correlated result (see shouldIgnoreContentAck).
      const commitId: string = generateUniqueId();
      beginSave(parent, parentOriginalText, commitId);

      const payload: BusTextUpdatePayload = {
        commitId,
        textEdit: editRef.current?.lifecycle,
        selector,
        preciseSelector,
        oldText: parentOriginalText,
        newText: newParentText,
        newHtml: structured.childrenJsx,
        devContext,
      };
      send({ type: "TEXT_UPDATED", data: payload });
      armRetry(parent, parentOriginalText, commitId, payload);

      cleanupOverlay(parent);
      const overlay = createFixedOverlay(parent);
      if (overlay) {
        safeSetInnerHtml(overlay, parentInnerHtml);
        overlaysRef.current.set(parent, { element: parent, overlay });
      }

      commitCleanup();
    },
    [silentCleanup, beginSave, armRetry, cleanupOverlay, commitCleanup, handleCommit, closeUnchangedReopened],
  );

  // ── Cancel handler ──

  const handleCancel = useCallback(
    (element: HTMLElement) => {
      // Escape on a reopened unconfirmed draft discards it; nothing recoverable is left to hold for.
      const reopenedSaveId: string | undefined = editRef.current?.reopenedSaveId;
      // CMS keys stay out of analytics for treatment edits when CMS inline edit is off.
      trackInlineEdit("cancel", editRef.current?.decision.effectiveCohort === "on" && !cmsInlineEditEnabled ? null : resolveContentKey(element));
      editRef.current = null;
      cleanupOverlay(element);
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
      if (reopenedSaveId !== undefined) dropUnconfirmed(reopenedSaveId, true);
      cleanupEditor();
      updateState({ editingElement: null, originalText: null });
    },
    [cleanupEditor, cleanupOverlay, updateState, dropUnconfirmed],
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
          showIndicator(editingElement, "error", undefined, { persistent: editRef.current?.decision.effectiveCohort === 'on' });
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
      const baselineChildren: DocumentFragment = brParent ? snapshotElementChildren(element) : editRef.current?.originalChildren ?? snapshotElementChildren(element);
      originalChildrenSnapshotRef.current = baselineChildren;
      // String compare only for "did markup change" — never assigned back via innerHTML.
      const originalMarkup: string = element.innerHTML;
      originalMarkupSnapshotRef.current = originalMarkup;
      const originalHasStructure = element.querySelector("a, span, em, strong, b, i, code, br") !== null;
      const parentOriginalText: string = brParent?.textContent?.trim() || "";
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
        if (brParent && !newText.trim() && editRef.current?.decision.effectiveCohort !== 'on') {
          if (!restoreChildrenInPlace(element, baselineChildren)) {
            restoreElementChildren(element, baselineChildren);
          }
        }
        const saved: void | false = brParent
          ? handleSegmentCommit(element, brParent, parentOriginalText, newText, newHtml)
          : handleCommit(element, originalText, newText, newHtml);
        if (saved === false) {
          element.contentEditable = "true";
          element.style.outline = "none";
          blurHandlerRef.current = onBlur;
          escapeKeyHandlerRef.current = onEscapeKeyDown;
          element.addEventListener("blur", onBlur);
          element.addEventListener("paste", insertPlainTextOnPaste);
          element.addEventListener("keydown", insertLineBreakOnEnter);
          element.addEventListener("keydown", onEscapeKeyDown);
          element.focus();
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

  const openEditor = useCallback(
    (element: HTMLElement, brParent?: HTMLElement, draftHtml?: string) => {
      if (isInlineEditLockedForViewport()) return;
      trackInlineEdit("field", editRef.current?.decision.effectiveCohort === "on" && !cmsInlineEditEnabled ? null : resolveContentKey(element));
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

      const parentOriginalText: string = brParent?.textContent?.trim() || "";
      const originalText = extractEditableText(element);
      const elementTag = element.tagName.toLowerCase();
      const isListRoot = elementTag === "ul" || elementTag === "ol";
      const initialHtml = draftHtml ?? normalizeHtml(isListRoot ? element.outerHTML : element.innerHTML);
      const computedStyles = getComputedStyleMap(element);

      element.style.visibility = "hidden";

      const container = document.createElement("div");
      container.id = "__airo-lexical-editor";
      container.classList.add('fs-mask');
      container.setAttribute("data-dev-tools", "true");
      document.body.appendChild(container);
      editorContainerRef.current = container;

      const root = createRoot(container);
      editorRootRef.current = root;

      // Detection stays on for every body-text target; only the buttons are hidden where no writer persists root changes.
      const allowBlockFormatting: boolean = !brParent && isBodyTextElement(element);
      const showBlockTools: boolean = editRef.current?.decision.effectiveCohort !== 'on';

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
          showBlockTools,
          targetElement: element,
          onCommit: (newText: string, newHtml: string | null, rootChanged: boolean, submittedHtml?: string) => {
            if (!isCurrentSession()) return;
            const saved: void | false = brParent
              ? handleSegmentCommit(element, brParent, parentOriginalText, newText, newHtml, submittedHtml)
              : handleCommit(element, originalText, newText, newHtml, undefined, rootChanged, submittedHtml);
            if (saved === false && editorContainerRef.current) {
              const editor: HTMLElement | null = editorContainerRef.current.querySelector('[data-airo-editor-content]');
              if (editor) editor.style.visibility = '';
            }
            return saved;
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

  const startEditing = useCallback((provisional: HTMLElement, provisionalParent?: HTMLElement, decisionRequest?: Promise<BusTextEditDecision>, selectForControl?: () => EditSelection | null, brTarget?: BrSegmentTarget): void => {
    const open: (decision: BusTextEditDecision, deferred: boolean) => void = (decision: BusTextEditDecision, deferred: boolean): void => {
      if (!isMountedRef.current || !provisional.isConnected) return;
      // Guards that need no wrapper run first, so a refused click never touches the live DOM. A treatment BR target stays unwrapped until the decision is accepted.
      if (isInlineEditLockedForViewport()) return;
      if (stateRef.current.saveStatus === "saving" && (!queuedSavesRef.current || decision.effectiveCohort !== "on")) return;
      const guardTarget: HTMLElement | undefined = deferred && decision.effectiveCohort !== 'on' && selectForControl ? undefined : brTarget?.parent ?? provisionalParent ?? provisional;
      if (guardTarget && Array.from(pendingSavesRef.current.values()).some((pending: PendingSave): boolean => pending.element === guardTarget)) return;
      if (stateRef.current.editingElement && stateRef.current.editingElement !== provisional) {
        stopEditing(true);
        if (stateRef.current.editingElement) return;
      }
      let selected: EditSelection | null;
      if (deferred && decision.effectiveCohort !== 'on' && selectForControl) selected = selectForControl();
      else if (brTarget) {
        const wrapped = brTarget.nodes.every((node: Node): boolean => node.parentNode === brTarget.parent) ? wrapBrSegment(brTarget) : null;
        selected = wrapped ? { element: wrapped.segment, brParent: wrapped.parent } : null;
      } else selected = { element: provisional, brParent: provisionalParent };
      if (!selected?.element.isConnected) return;
      const { element, brParent } = selected;
      // Only a wrapper made by this click may be undone; an existing live editor's own wrapper stays.
      const refuse = (): void => { if (brParent && stateRef.current.editingElement !== element) unwrapOrReveal(element); };
      if (stateRef.current.editingElement === element) return;
      if (Array.from(pendingSavesRef.current.values()).some((pending: PendingSave): boolean => pending.element === (brParent ?? element))) return refuse();
      const draftTarget: HTMLElement = brParent ?? element;
      // A BR segment saves through its parent; anything else needs control to select this very node, not an ancestor, so a treatment draft never falls back to different text.
      const controlEligible: boolean = brParent ? isTextEditable(brParent, cmsInlineEditEnabled) : findEditableContainer(element, cmsInlineEditEnabled) === element;
      if (decision.effectiveCohort === 'on' && (!isProjectOwnedText(draftTarget) || !findEditableContainer(draftTarget, cmsInlineEditEnabled, true))) {
        decision = { ...decision, effectiveCohort: 'off' };
      }
      if (decision.effectiveCohort !== 'on' && !controlEligible) {
        refuse();
        return;
      }
      const previousSaveId = latestSaveRef.current.get(draftTarget);
      const priorSave = previousSaveId === undefined ? undefined : unconfirmedSavesRef.current.get(previousSaveId);
      const draft = priorSave?.lexicalDraft;
      const liveText = priorSave || brParent ? extractEditableText(draftTarget) : undefined;
      const reopen = priorSave && draft && draft.segmentAnchor === getSegmentAnchor(brParent ? element : undefined)
        && (liveText === priorSave.originalText || liveText === priorSave.submittedText) ? draft : undefined;
      const reopenLegacy = priorSave?.legacyDraftAtTimeout !== undefined && priorSave.legacyDraftAtTimeout === liveText;
      const reopenedOverlay = reopen || reopenLegacy ? overlaysRef.current.get(draftTarget)?.overlay : undefined;
      if (overlaysRef.current.get(draftTarget)?.sourceFilter !== undefined) cleanupOverlay(draftTarget);
      const reopenedSourceText = reopen ? liveText : reopenLegacy ? priorSave.originalText : undefined;
      const lifecycle: BusTextEditLifecycle | undefined = decision.assignedCohort ? { editId: generateUniqueId(), cohort: decision.assignedCohort } : undefined;
      const originalChildren: DocumentFragment | null = import.meta.env.VITE_ENABLE_LEXICAL_EDITOR ? null : snapshotElementChildren(draftTarget);
      if (originalChildren) {
        // Editor wrappers must not force replacement of React-owned nodes on rollback.
        unwrapAiroSpans(originalChildren);
        unwrapAiroSegments(originalChildren);
      }
      editRef.current = { decision, controlEligible, lifecycle, originalHtml: draftTarget.innerHTML, originalChildren, originalParentText: brParent ? liveText : undefined, reopenedSourceText, reopenedOverlay, reopenedDraftText: reopen ? priorSave?.submittedText : reopenLegacy ? liveText : undefined, reopenedSaveId: reopen || reopenLegacy ? previousSaveId : undefined, target: decision.effectiveCohort === 'on' ? captureTextEditTarget(draftTarget) : undefined };
      // Keep drafts masked until source remount; the marker excludes our mask from selectors and saved JSX.
      if (!draftTarget.classList.contains('fs-mask')) {
        draftTarget.setAttribute('data-dev-fs-mask', 'true');
        draftTarget.classList.add('fs-mask');
      }
      if (!import.meta.env.VITE_ENABLE_LEXICAL_EDITOR) {
        // React can replace the draft target's class. The preview mount node is outside its tree.
        const previewRoot = document.getElementById("app");
        (previewRoot?.contains(draftTarget) ? previewRoot : document.body).classList.add("fs-mask");
      }
      openEditor(element, brParent, reopen?.html);
      if (lifecycle) send({ type: 'TRACK_EVENT', kind: 'impression', eid: 'devtools.text_edit.lifecycle', properties: { ...lifecycle, stage: 'initiated', executionPath: decision.effectiveCohort === 'on' ? 'lightweight_agent_primary' : 'deterministic' } });
    };
    const decision: BusTextEditDecision = getTextEditDecision();
    if (!mayUseTreatment(decision)) {
      open(decision, false);
      return;
    }
    const sequence: number = ++clickSequenceRef.current;
    void (decisionRequest ?? requestTextEditDecision()).then((resolved: BusTextEditDecision): void => {
      if (sequence === clickSequenceRef.current) open(resolved, true);
    });
  }, [cmsInlineEditEnabled, openEditor, stopEditing, cleanupOverlay]);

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

  const discardHeldDrafts = useCallback((): void => {
    for (const pending of unconfirmedSavesRef.current.values()) discardUnconfirmedDraft(pending);
    unconfirmedSavesRef.current.clear();
    for (const element of refusedDraftsRef.current.keys()) clearSaveIndicator(element);
    refusedDraftsRef.current.clear();
    syncInlineEditActive();
  }, [discardUnconfirmedDraft, syncInlineEditActive]);

  useEffect(() => {
    if (!hasHeldDrafts || state.editingElement !== null) return;
    return showHeldDraftDiscardNotice(discardHeldDrafts);
  }, [discardHeldDrafts, hasHeldDrafts, state.editingElement]);

  // The builder asks us to discard an open inline edit before it reloads the
  // preview for a destructive action — chiefly a Restore, which rewrites every
  // file. Discarding (rather than letting the edit blur-commit) stops stale
  // text from being written into the just-restored files, and surfaces the
  // discard notice (AIROBUILD-7781 finding #2). An older builder simply never
  // sends this, so there is nothing to ignore on the version-skew path.
  useEffect(() => {
    const handleDiscardRequest = (event: MessageEvent): void => {
      if (event.source !== window.parent || !isOriginAllowed(event)) return;
      if (event.data?.type !== "DISCARD_INLINE_EDIT") return;
      const heldDrafts = unconfirmedSavesRef.current.size > 0 || refusedDraftsRef.current.size > 0;
      discardEditSession();
      discardHeldDrafts();
      if (heldDrafts) showEditDiscardedNotice();
    };
    window.addEventListener("message", handleDiscardRequest);
    return (): void => window.removeEventListener("message", handleDiscardRequest);
  }, [discardEditSession, discardHeldDrafts]);

  // ── Click handler ──

  useEffect(() => {
    if (!isEditModeActive) return;

    const handleClick = (e: MouseEvent) => {
      if (!e.isTrusted) return;
      if (!(e.target instanceof Element)) return;
      const rawTarget: HTMLElement = resolveClickTarget(e);
      if (isDevToolsElement(rawTarget)) return;

      // Nav links pass through to native navigation in Edit mode. Bail out
      // before we preventDefault or open the inline editor so the SPA router
      // handles the click cleanly.
      if (isInsideNavSurface(rawTarget) || (mayUseTreatment(getTextEditDecision()) && isSiteNavigationLink(rawTarget))) return;

      // Always block navigation on clickable elements (links, buttons) in edit mode
      if (rawTarget.closest("a, button, [role='button']")) {
        e.preventDefault();
      }

      if (stateRef.current.saveStatus === "saving" && (!queuedSavesRef.current || getTextEditDecision().effectiveCohort !== "on")) return;
      dropEditSessionWithDetachedTarget();
      if (stateRef.current.editingElement) return;


      let target: HTMLElement | null = null;
      let brParent: HTMLElement | undefined;

      const decision: BusTextEditDecision = getTextEditDecision();
      const treatment: boolean = mayUseTreatment(decision);
      const brTarget: BrSegmentTarget | null = treatment ? findBrSegmentTarget(rawTarget, e.clientX, e.clientY, cmsInlineEditEnabled, true) : null;
      const needsDecision: boolean = decision.assignedCohort !== undefined && decision.capability !== 'unsupported'
        && (brTarget !== null || findEditableContainer(rawTarget, cmsInlineEditEnabled, true) !== null);
      const decisionRequest: Promise<BusTextEditDecision> = needsDecision
        ? requestTextEditDecision() : Promise.resolve(decision);
      // Check for br-segment first — inline children of br-containing blocks
      // must be handled as segments, not standalone editable containers
      const brResult: ReturnType<typeof findBrSegment> = treatment ? null : findBrSegment(rawTarget, e.clientX, e.clientY, cmsInlineEditEnabled);
      const resolution: TextEditTargetResolution | undefined = brResult || brTarget
        ? undefined : resolveEditableContainer(rawTarget, cmsInlineEditEnabled, treatment);
      if (brTarget) {
        target = brTarget.parent;
      } else if (brResult) {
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
          clickSequenceRef.current += 1;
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
      // Control takes over only after the bounded decision resolves, so it reselects from the original click rather than keeping the provisional treatment target.
      const { clientX, clientY } = e;
      const clicked: HTMLElement = e.target as HTMLElement;
      const selectForControl: () => EditSelection | null = function selectControl(): EditSelection | null {
        const segment: { segment: HTMLElement; parent: HTMLElement } | null = findBrSegment(clicked, clientX, clientY, cmsInlineEditEnabled);
        if (segment) return { element: segment.segment, brParent: segment.parent };
        const control: TextEditTargetResolution = resolveEditableContainer(clicked, cmsInlineEditEnabled);
        return control.reason === null ? { element: control.element } : null;
      };
      startEditing(target, brParent, decisionRequest, selectForControl, brTarget ?? undefined);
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

      const replyId: string | undefined = typeof event.data.commitId === "string" ? event.data.commitId : undefined;
      const unconfirmed: PendingSave | undefined = replyId ? unconfirmedSavesRef.current.get(replyId) : undefined;
      const pending: PendingSave | undefined = replyId
        ? pendingSavesRef.current.get(replyId) ?? unconfirmed
        : pendingSavesRef.current.size === 1 ? pendingSavesRef.current.values().next().value : undefined;
      if (!pending || pending.sizeRefused || shouldIgnoreContentAck(event.data.type, replyId, pending.commitId)) return;
      const outcomeUnconfirmed = event.data.type === 'TEXT_EDIT_FAILED' &&
        event.data.code === TextEditErrorCode.TextEditOutcomeUnconfirmed;
      if (unconfirmed && outcomeUnconfirmed) return;

      const editing = stateRef.current.editingElement;
      const edit = editRef.current;
      const editingTarget = edit?.originalParentText === undefined ? editing : editing?.parentElement;
      if (unconfirmed && editingTarget === pending.element &&
        (event.data.type === 'TEXT_EDIT_SUCCEEDED' || event.data.type === 'TEXT_EDIT_FAILED')) {
        const saved = event.data.type === 'TEXT_EDIT_SUCCEEDED';
        dropUnconfirmed(pending.commitId);
        pending.cancelEarlyObserver?.();
        if (saved && edit?.reopenedSaveId === pending.commitId) {
          edit.reopenedSourceText = unconfirmed.submittedText;
        }
        // Settle the previous save without revealing or replacing the source under the reopened editor.
        if (isEditModeActiveRef.current) {
          showIndicator(pending.element, saved ? 'success' : event.data.code === TextEditErrorCode.AgentTextEditPartial ? 'warning' : 'error');
        }
        return;
      }

      if (event.data.type === "TEXT_EDIT_SUCCEEDED" || event.data.type === "CONTENT_EDIT_SUCCEEDED") {
        if (unconfirmed) dropUnconfirmed(pending.commitId);
        if (pending.timeout) {
          clearTimeout(pending.timeout);
          pending.timeout = null;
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
        const isCurrentSave = (): boolean => latestSaveRef.current.get(el) === myCommitId;

        const reveal = overlaysRef.current.has(el)
          ? () => cleanupOverlay(el)
          : () => { el.style.visibility = ""; };

        let revealed: boolean = false;
        const doReveal = (): void => {
          if (revealed) return;
          revealed = true;
          if (isCurrentSave()) reveal();
          if (isEditModeActiveRef.current && isCurrentSave()) showIndicator(el, indicator, undefined, { persistent: pending.treatment });
        };

        pending.cancelEarlyObserver?.();
        pending.cancelEarlyObserver = null;

        // Wrapping or unwrapping a BR segment moves source nodes without applying the saved text.
        const sourceCanReveal = (): boolean => !pending.lexicalDraft?.segmentAnchor || !el.isConnected ||
          extractEditableText(el) !== pending.originalText;
        if (pending.earlyMutationAt !== null && sourceCanReveal()) {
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
            saveWatchesRef.current.delete(watch);
          };

          const observer = new MutationObserver((mutations: MutationRecord[]) => {
            if (finished) return;
            const isRelevant: boolean = mutations.some(
              (record: MutationRecord): boolean => !isOwnUiMutation(record) && mutationTouchesElement(record, el),
            );
            if (!isRelevant || !sourceCanReveal()) return;
            doReveal();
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
          const watch: SaveWatch = { doReveal, finish };
          saveWatchesRef.current.add(watch);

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
        if (unconfirmed) return;
        pendingSavesRef.current.delete(pending.commitId);
        updateState({ saveStatus: pendingSavesRef.current.size ? "saving" : "saved" });
        setTimeout(() => {
          if (stateRef.current.saveStatus === "saved") {
            updateState({ saveStatus: "idle" });
          }
        }, INDICATOR_MS);
      } else if (event.data.type === "TEXT_EDIT_DELEGATED") {
        if (pending.queued) return;
        if (pending.timeout) clearTimeout(pending.timeout);
        pending.delegated = true;
        pending.fallbackTurnId = typeof event.data.fallbackTurnId === "string" ? event.data.fallbackTurnId : undefined;
        if (isEditModeActiveRef.current) showIndicator(pending.element, "saving", t("devtools_agent_applying_edit", "Airo is applying your edit…"));
        pending.timeout = setTimeout((): void => {
          if (pendingSavesRef.current.delete(pending.commitId)) settleDelegatedFailure(pending);
        }, DELEGATED_NO_RESULT_TIMEOUT_MS);
      } else if (event.data.type === "TEXT_EDIT_FAILED" || event.data.type === "CONTENT_EDIT_FAILED") {
        if (unconfirmed) unconfirmedSavesRef.current.delete(pending.commitId);
        if (pending.delegated) {
          pendingSavesRef.current.delete(pending.commitId);
          settleDelegatedFailure(pending);
          return;
        }
        if (pending.timeout) {
          clearTimeout(pending.timeout);
          pending.timeout = null;
        }
        pendingSavesRef.current.delete(pending.commitId);
        if (latestSaveRef.current.get(pending.element) !== pending.commitId) {
          pending.cancelEarlyObserver?.();
          if (unconfirmed) syncInlineEditActive();
          return;
        }
        if (pending.treatment && outcomeUnconfirmed) {
          holdDraft(pending, unconfirmedSaveMessage());
          return;
        }
        if (pending.treatment && event.data.code === TextEditErrorCode.TextEditTooLong) {
          pending.sizeRefused = true;
          holdDraft(pending, textEditLimitMessage(pending.originalText));
          return;
        }
        if (pending.treatment && pending.retry && (
          event.data.code === TextEditErrorCode.AgentTextEditUnavailable ||
          event.data.code === TextEditErrorCode.TextEditQueueFull ||
          event.data.code === TextEditErrorCode.TextEditQueueTimeout ||
          event.data.code === TextEditErrorCode.TextEditRateLimited
        )) {
          refusedDraftsRef.current.set(pending.element, pending.retry);
          failSave(pending, "failed", undefined, pending.retry);
          syncInlineEditActive();
          return;
        }
        if (event.data.code === TextEditErrorCode.AgentTextEditPartial) {
          failSave(pending, "partial");
        } else {
          failSave(pending, "failed", event.data.code === TextEditErrorCode.UnsupportedDynamicTextContent
            ? t("devtools_unsupported_dynamic_text_edit", "This text is generated by code. Ask Airo to change it instead.")
            : undefined);
        }
        if (unconfirmed) syncInlineEditActive();
      }
    };

    window.addEventListener("message", handleEditResult);
    return () => window.removeEventListener("message", handleEditResult);
  }, [
    cleanupOverlay,
    failSave,
    holdDraft,
    settleDelegatedFailure,
    updateState,
    startEditing,
    reportRepairFailure,
    canReopenAfterReply,
    dropUnconfirmed,
    syncInlineEditActive,
  ]);

  // ── Cleanup on deactivation ──

  useEffect(() => {
    if (!isEditModeActive) {
      clearSaveIndicators();
      cancelPendingReopenWaits();
      pendingConformRef.current = null;
      pendingRepairRef.current = null;
      if (stateRef.current.editingElement) {
        stopEditing(false);
      }
    } else {
      for (const [element, retry] of refusedDraftsRef.current) {
        if (element.isConnected) showRefusedDraft(element, retry);
      }
      for (const pending of unconfirmedSavesRef.current.values()) {
        if (pending.element.isConnected) showIndicator(pending.element, "warning", pending.sizeRefused ? textEditLimitMessage(pending.originalText) : unconfirmedSaveMessage(), { persistent: true });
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
      for (const pending of pendingSavesRef.current.values()) {
        if (pending.timeout) clearTimeout(pending.timeout);
        pending.cancelEarlyObserver?.();
        cleanupOverlay(pending.element);
      }
      pendingSavesRef.current.clear();
      for (const pending of unconfirmedSavesRef.current.values()) pending.cancelEarlyObserver?.();
      unconfirmedSavesRef.current.clear();
      refusedDraftsRef.current.clear();
      if (stateRef.current.editingElement) cleanupOverlay(stateRef.current.editingElement);
      for (const watch of saveWatchesRef.current) {
        watch.doReveal();
        watch.finish();
      }
      for (const element of overlaysRef.current.keys()) cleanupOverlay(element);
      // Persistent retry and warning indicators outlive their settled saves; they go with the hook.
      clearSaveIndicators();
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

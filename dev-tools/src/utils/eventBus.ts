import { safePostMessage } from "./postMessage";
import { type ConformTarget, type ItemAddress } from "./element-detection";
import { type ContentUpdatePayload } from "./content-edit-payload";

/**
 * Cross-iframe `eventBus` — sender side.
 *
 * `BusEventMap` is the single source of truth for every message that
 * crosses the preview ↔ builder iframe boundary. Sender (dev-tools) and
 * receiver (builder) both compile against it, so payload-shape mismatches
 * surface at typecheck.
 *
 * **Keep `BusEventMap` (and the payload interfaces above it) in sync with
 * `app/src/utils/eventBus.ts`.** The dev-tools package is excluded from
 * the pnpm workspace so the contract is duplicated; both copies must stay
 * structurally identical. When adding/changing an event, edit both copies
 * in the same change.
 */

// ── Payload shapes ────────────────────────────────────────────────────────

export const TextEditErrorCode = {
  UnsupportedDynamicTextContent: "UNSUPPORTED_DYNAMIC_TEXT_CONTENT",
  NoElementFound: "NO_ELEMENT_FOUND",
  TextEditConflict: "TEXT_EDIT_CONFLICT",
  AgentTextEditFailed: "AGENT_TEXT_EDIT_FAILED",
  AgentTextEditPartial: "AGENT_TEXT_EDIT_PARTIAL",
  AgentTextEditUnavailable: "AGENT_TEXT_EDIT_UNAVAILABLE",
  TextEditQueueFull: "TEXT_EDIT_QUEUE_FULL",
  TextEditQueueTimeout: "TEXT_EDIT_QUEUE_TIMEOUT",
  TextEditRateLimited: "TEXT_EDIT_RATE_LIMITED",
  TextEditTooLong: "TEXT_EDIT_TOO_LONG",
  TextEditOutcomeUnconfirmed: "TEXT_EDIT_OUTCOME_UNCONFIRMED",
} as const;

export type TextEditErrorCodeValue = (typeof TextEditErrorCode)[keyof typeof TextEditErrorCode];

export interface BusTextEditLifecycle {
  editId: string;
  cohort: 'on' | 'off';
}

export interface BusTextEditDecision {
  assignedCohort: 'on' | 'off' | undefined
  capability: 'pending' | 'supported' | 'unsupported'
  effectiveCohort: 'on' | 'off'
}

export interface BusDevContext {
  fileName: string;
  componentName: string;
  lineNumber: number;
  devId?: string;
}

export interface BusElementInfo {
  tagName: string;
  className: string;
  id?: string;
  dataId?: string;
  textContent: string;
  selector: string;
  preciseSelector?: string;
  rect: { top: number; left: number; width: number; height: number };
  computedStyles: Record<string, string>;
  devContext?: BusDevContext;
}

export interface BusAiEditContextPayload {
  elementInfo: BusElementInfo;
  selector: string;
  devContext?: BusDevContext;
  screenshot?: string | null;
  isImageReplacement?: boolean;
  imageInfo?: {
    type: "img" | "background" | "contains-img" | "sibling-img";
    currentUrl: string | null;
    /** <img alt="..."> when type === "img" — agent uses this to identify the
     *  matching data entry in loop-rendered cases. */
    alt?: string;
  };
  number?: number;
  selectionNumber?: number | null;
}

export interface BusMediaSlotForkContext {
  selector: string;
  devContext: BusDevContext;
  elementInfo: {
    tagName: string;
    className: string;
    id?: string;
    dataId?: string;
    selector: string;
    devContext: BusDevContext;
  };
  imageInfo: {
    type: "img" | "background" | "contains-img" | "sibling-img";
    currentUrl: string | null;
    /** img alt — matches name/label/title in data collections for per-item forks */
    alt?: string | null;
    /** How many distinct source places render this slot, keyed on the chain of source stamps; more than one means separate places share it. Hidden and unstamped images are not counted. */
    slotRenderSites?: number;
  };
}

export interface BusRuntimeErrorPayload {
  message: string;
  name: string;
  cycleId: number;
  stack?: string;
  componentStack?: string;
  url?: string;
  timestamp?: number;
  attemptNumber?: number;
}

export interface BusTextUpdatePayload {
  commitId?: string;
  inlineEditRequestOrigin?: 'agent_primary';
  textEdit?: BusTextEditLifecycle;
  selector?: string;
  preciseSelector: string;
  oldText: string;
  newText: string;
  newHtml?: string;
  devContext?: BusDevContext;
  newTag?: string;
  /**
   * Serialized attribute string (e.g. `class="…" data-x="…"`), not an
   * object — matches what `htmlToJsxStructured` produces.
   */
  newAttributes?: string | null;
}

export interface BusStyleUpdatePayload {
  commitId?: string;
  selector: string;
  property: string;
  value: string;
  newClassName: string;
  elementInfo: BusElementInfo;
}

export interface BusFormatOverrideTarget {
  file: string;
  tagName: string;
  sourceKind: "bound-expression" | "content-key" | "content-key-template";
  contentKey: string | null;
  contentKeyTemplate: string | null;
  expressionHash: string | null;
}

export interface BusFormatOverrideMarks {
  bold?: boolean;
  italic?: boolean;
  color?: string | null;
  fontSize?: string;
}

export interface BusFormatOverrideUpdatePayload {
  commitId?: string;
  devId: string;
  target: BusFormatOverrideTarget;
  marks: BusFormatOverrideMarks;
}

export interface BusContentFileImage {
  fileName: string;
  src: string;
  alt: string;
  /** Index among images with the same src inside the content-file wrapper. */
  ordinal: number;
  /** How many images with the same src the wrapper shows; the server refuses when its own count differs. */
  sameSrcCount: number;
}

/** Rendered identity is checked against the source before any array edit. */
export interface GalleryItemIdentity {
  arrayName: string;
  itemIndex: number;
  imageSrc: string;
}

export interface BusElementDeletePayload {
  loopItem?: GalleryItemIdentity;
  /** Background-only intent, never permission to remove the owning element. */
  backgroundOnly?: boolean;
  selector: string;
  preciseSelector: string;
  devContext?: BusDevContext;
  elementInfo: BusElementInfo;
  /** true when the deleted media is a <video>; drives the modal copy. */
  isVideo: boolean;
  /** Current src — shown as a thumbnail in the confirmation modal. */
  imageUrl: string | null;
  alt?: string;
  /** true when the target is a container element (classified via delete-strategy's
   *  'container' type) rather than a leaf — drives builder-side confirmation copy. */
  forceContainer?: boolean;
  /** true when the element is inside a .map() template (conformable/agent-fallback) and
   *  direct AST removal would destroy the shared template — server must preserve shared JSX and use
   *  checked item deletion for galleries. */
  skipAst?: boolean;
  /** Set for an image rendered from a markdown content file; the server edits that file directly. */
  contentFileImage?: BusContentFileImage;
  /** Present only on DELETE_CONTENT_IMAGE; null refuses an unattributed image without deleting shared JSX. */
  contentField?: { contentKey: string; expectedCurrent: string } | null;
}

export interface BusMediaRepositionPayload {
  selector: string;
  preciseSelector: string;
  devContext?: BusDevContext;
  elementInfo: BusElementInfo;
  /** Image src attribute for per-instance CSS targeting (loop-rendered images) */
  imageSrc: string;
  /** 0–100, percentage horizontal offset */
  panX: number;
  /** 0–100, percentage vertical offset */
  panY: number;
  /** 1.0–5.0, scale factor */
  zoom: number;
  showFullImage?: boolean;
}

export interface BusVisualContextPayload {
  page?: string;
  scroll_position?: { x: number; y: number };
  active_section?: string;
  viewport?: { width: number; height: number };
  timestamp?: number;
  error?: string;
}

export type ComplianceDocumentType = 'privacy-policy' | 'terms-of-use';

export interface BusComplianceFieldUpdatePayload {
  documentType: ComplianceDocumentType;
  fieldKey: string;
  newValue: string;
}

export interface BusComplianceSectionTogglePayload {
  documentType: ComplianceDocumentType;
  sectionKey: string;
  value: boolean;
}

/** One captured route in a multi-page DOM snapshot walk. */
export interface RouteSnapshot {
  route: string;
  status: number;
  snapshot: unknown;
}

/** Serializable identity of the element under an annotation box. The media
 *  slot path disambiguates repeated elements (e.g. mapped cards sharing a
 *  source line). `resolved: false` means nothing was found under the box. */
export interface ResolvedAnnotationElement {
  resolved: boolean;
  kind: "image" | "content" | null;
  elementInfo: { tagName: string; className: string; id: string; textContent: string; selector: string };
  devContext: { fileName: string; componentName: string; lineNumber: number };
  imageInfo?: { type: "img" | "background"; currentUrl: string; alt: string; slotPath: string | null; isMediaSlot: boolean };
}

// Discriminated union declared by the ImageActionPopover. The builder issues
// a server-side authorization from this shape before submitting a chat turn.
export interface BusManualEditActionBase {
  targetAlt: string;
  targetSrc: string;
  isLoopRendered: boolean;
  existingSharedHref: string | null;
}
export interface BusManualEditActionSetLink extends BusManualEditActionBase {
  actionType: "set_link";
  linkHref: string;
}
export interface BusManualEditActionSetPage extends BusManualEditActionBase {
  actionType: "set_page";
  pagePath: string;
}
export interface BusManualEditActionClear extends BusManualEditActionBase {
  actionType: "clear_action";
}
export type BusManualEditActionPayload =
  | BusManualEditActionSetLink
  | BusManualEditActionSetPage
  | BusManualEditActionClear;

// ── Event map ─────────────────────────────────────────────────────────────
export type HmrStaleTrigger = "load" | "parent-request";

/**
 * The outbound-to-builder repair request, paired with {@link REPAIR_ITEM_ID_REPLY}.
 *
 * The repair protocol's wire values cross a build boundary — the replies come from the
 * independently built Builder UI — so they must stay byte-identical to their copies in
 * `app/src/utils/eventBus.ts`.
 */
export const REPAIR_ITEM_ID_OP = {
  Request: "REPAIR_ITEM_ID_REQUEST",
} as const;

export type RepairItemIdOp = (typeof REPAIR_ITEM_ID_OP)[keyof typeof REPAIR_ITEM_ID_OP];

/**
 * The two outbound-to-iframe replies to {@link REPAIR_ITEM_ID_OP.Request}.
 *
 * A `Succeeded` reply carries `{ requestId, id? }`, where `id` is the id the repair minted;
 * `Failed` carries `{ requestId, code? }`. Both extra fields are optional on the wire: an
 * older build on either side of the boundary omits them, and the receiver falls back to the
 * behaviour it had before the field existed.
 */
export const REPAIR_ITEM_ID_REPLY = {
  Succeeded: "REPAIR_ITEM_ID_SUCCEEDED",
  Failed: "REPAIR_ITEM_ID_FAILED",
} as const;

export type RepairItemIdReply = (typeof REPAIR_ITEM_ID_REPLY)[keyof typeof REPAIR_ITEM_ID_REPLY];

export interface BusEventMap {
  IFRAME_READY: { agentPrimaryTextEditSupported?: boolean; textEditSessionId?: string };
  TEXT_EDIT_DECISION_REQUEST: { requestId: string; clickedAt: number };
  TEXT_EDIT_DECISION_RESULT: { requestId: string; decision: BusTextEditDecision };
  TEXT_EDIT_CAPABILITY_STATE: BusTextEditDecision;
  TRACK_EVENT: {
    kind: "click" | "impression";
    eid: string;
    properties?: Record<string, string | number | boolean>;
  };
  TEXT_UPDATED: { data: BusTextUpdatePayload };
  CONTENT_UPDATED: { data: ContentUpdatePayload };
  COMPLIANCE_FIELD_UPDATED: { data: BusComplianceFieldUpdatePayload };
  COMPLIANCE_SECTION_TOGGLED: { data: BusComplianceSectionTogglePayload };
  TEXT_FIX_REQUESTED: { data: { requestId: string; oldText: string } };
  TEXT_FIX_ACCEPTED: { data: { oldLength: number; newLength: number } };
  TEXT_FIX_REJECTED: { data: { oldLength: number; newLength: number } };
  STYLE_UPDATED: { data: BusStyleUpdatePayload };
  FORMAT_OVERRIDE_UPDATED: { data: BusFormatOverrideUpdatePayload };
  EDIT_WITH_AI: { data: BusAiEditContextPayload };
  REMOVE_SELECTION_FROM_PREVIEW: { data: { number: number } };
  CLEAR_AI_EDIT_CONTEXT: object;
  /** A click landed outside the element of a Replace session that asked for `dismissOnClickOutside`. */
  MEDIA_REPLACE_DISMISSED: object;
  /** Open element toolbar or inline editor; absent on older previews. */
  PREVIEW_ELEMENT_SELECTION_CHANGED: { selected: boolean };
  SELECTIONS_CLEARED_BY_NAVIGATION: object;
  QUICK_EDIT_SEND: {
    data: {
      prompt: string;
      selectionNumber?: number | null;
      source?: string;
      // Structured manual-edit action. Presence signals the builder should
      // request a server-issued authorization before sending the chat turn.
      // Kept as an unrestricted object at the bus layer; the builder and the
      // agents service validate the discriminated shape independently.
      action?: BusManualEditActionPayload;
      // True when `prompt` embeds details taken from the page, such as the selected image's alt text
      // and source, and not only what the customer typed. The builder marks such a message as
      // generated text. An older builder ignores the field.
      embedsPageDetails?: boolean;
    };
  };
  REPLACE_IMAGE: { data?: BusAiEditContextPayload };
  DELETE_ELEMENT: { data: BusElementDeletePayload };
  DELETE_CONTENT_IMAGE: { data: BusElementDeletePayload & { contentField: { contentKey: string; expectedCurrent: string } | null } };
  DELETE_BACKGROUND_IMAGE: { data: BusElementDeletePayload };
  MEDIA_DELETE_UNSUPPORTED: object;
  DELETE_CONTENT_ITEM: { data: { collectionKey: string; itemId: string | null; itemIndex: number | null } };
  REPOSITION_MEDIA_ELEMENT: { data: BusMediaRepositionPayload };
  SCROLL_POSITION_UPDATE: { scrollX?: number; scrollY?: number };
  PREVIEW_TAP: object;
  VISUAL_CONTEXT_RESPONSE: { context: BusVisualContextPayload };
  URL_CHANGE: { url: string };
  MESSAGE_COMPLETE: { source?: "agent" | "websocket" };
  SCREENSHOT_RESPONSE: { screenshot: string };
  VIEWPORT_SCREENSHOT_RESPONSE: { screenshot: string };
  OPEN_MEDIA_SLOT_DIALOG: { slotName: string; forkContext?: BusMediaSlotForkContext; occurrenceIndex?: number | null; skipPreviewScroll?: boolean; carouselSlotEdit?: boolean };
  OPEN_IMAGE_EDITOR: { slotName: string };
  MEDIA_SLOT_SCROLL_RESULT: { slotPath: string; totalMatches: number; currentIndex: number };
  MEDIA_SLOT_RELOAD_RESULT: { slotPath: string; matchedElementCount: number; requestId?: string; source?: string };
  AUTO_IMPORT_MEDIA_SLOT: {
    imageUrl: string;
    devContext?: BusDevContext;
    imageType: "img" | "background";
    imageAlt?: string;
    className?: string;
    openEditor?: boolean;
  };
  "error-fix-request": { errorData: BusRuntimeErrorPayload };
  "error-platform-report": { errorData: BusRuntimeErrorPayload };
  "runtime-errors-cycle": { cycleId: number };
  "render-success": { cycleId: number };
  "error-fix-user-requested": { errorData: BusRuntimeErrorPayload };
  "request-processing-state": object;
  "request-media-edit-lock": object;
  "build-page-request": { pathToBuild: string; sourceHref?: string; sourceDevContext?: BusDevContext; requestId?: string };
  /**
   * The customer chose "Build this" on a link to a feature that is not built
   * yet. `route` and `prompt` come from docs/feature-prompts.json. The prompt is
   * sent as the next chat message, with the route as its build target.
   * Older Builders do not register this type and never reply.
   */
  "feature-prompt-request": { route: string; featureName: string; prompt: string; requestId: string };
  "build-error-fix-request": {
    appId: string;
    errorMessage: string;
    errorDetails: string;
    exitCode?: number;
  };
  SPEECH_QUERY_SUPPORT: object;
  SPEECH_START: object;
  SPEECH_STOP: object;
  PREVIEW_ENTER_EDIT: {
    selector: string;
    elementKind: "text" | "image" | "content" | "container";
    clientX: number;
    clientY: number;
  };
  /** Preview-mode click on an external (cross-origin) link. The sandboxed
   *  preview iframe can't escape to a real top-level tab, so the builder opens
   *  the URL in a new browser tab from the un-sandboxed top window. */
  OPEN_EXTERNAL_URL: { url: string };
  PREVIEW_UNSUPPORTED_FEATURE: { feature: BusUnsupportedFeature };
  ANNOTATION_SELECTION_CREATED: {
    data: {
      number: number;
      rect: { x: number; y: number; width: number; height: number };
      prompt: string;
      // Absent on older dev-tools bundles (version skew).
      resolvedElement?: ResolvedAnnotationElement | null;
    };
  };
  /** PNG data URL of the page cropped to every current annotation box, boxes and
   *  number badges included. Re-sent on each add/remove so the attachment in chat
   *  always matches the live set of selections. */
  ANNOTATION_SCREENSHOT_RESPONSE: { screenshot: string };
  /** Sent when the user clicks a `.map`-backed element that is not yet content-backed.
   *  The builder runs the heal conform and replies with CONFORM_SUCCEEDED or
   *  CONFORM_FAILED via raw window 'message' (not the bus — outbound-to-iframe only). */
  CONFORM_REQUEST: { data: ConformTarget; requestId: string };
  /** Sent when the user clicks text whose collection item carries an id that cannot anchor a
   *  content key. The builder re-mints it and replies with one of {@link REPAIR_ITEM_ID_REPLY}
   *  via raw window 'message'. Addressed by position: the broken id cannot be the address. */
  [REPAIR_ITEM_ID_OP.Request]: { data: ItemAddress; requestId: string };
  DOM_SNAPSHOT_RESPONSE: { requestId: string; routes: RouteSnapshot[] };
  HMR_EVENT: { kind: "update" | "full-reload" | "error"; timestamp: number; paths?: string[]; reason?: string; error?: string };
  HMR_STALE: { serverChanged: boolean; staleMs: number; trigger: HmrStaleTrigger };
  HMR_RELOAD_SAFE: { requestId: string };
  HMR_LIVENESS_PROBE_FAILED: { reason: string; trigger: HmrStaleTrigger };
  /**
   * The preview is about to show new files. Sent on every `vite:beforeUpdate`
   * and `vite:beforeFullReload`. Unlike `HMR_EVENT`, this does not wait for
   * the HMR audit drawer.
   */
  PREVIEW_CONTENT_CHANGED: { kind: "update" | "full-reload"; timestamp: number };
  HMR_GATE_TIMEOUT: { suppressedCount: number };
  /**
   * Inline text-edit session open/saving in the preview iframe. The builder
   * defers preview-refresh remounts while this is true (AIROBUILD-7781).
   */
  INLINE_EDIT_ACTIVE: { active: boolean };
}

export type BusUnsupportedFeature = "payment" | "push-notification" | "oauth-popup";

export type BusEventType = keyof BusEventMap;
export type BusMessage<K extends BusEventType = BusEventType> = { type: K } & BusEventMap[K];

// ── Sender primitive ──────────────────────────────────────────────────────

export function send<K extends BusEventType>(msg: BusMessage<K>): void {
  safePostMessage(window.parent, msg);
}

// ── Tracking event family ─────────────────────────────────────────────────

export const TRACK_EVENT_TYPE = "TRACK_EVENT" as const;

type TrackProperties = Record<string, string | number | boolean>;

export const trackEventBus = {
  click(eid: string, properties?: TrackProperties): void {
    send({ type: TRACK_EVENT_TYPE, kind: "click", eid, properties });
  },
  impression(eid: string, properties?: TrackProperties): void {
    send({ type: TRACK_EVENT_TYPE, kind: "impression", eid, properties });
  },
};

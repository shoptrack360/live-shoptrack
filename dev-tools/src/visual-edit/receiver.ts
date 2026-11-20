import { VISUAL_OVERLAYS } from './overlays';
import { isOriginAllowed } from '../utils/postMessage';
import { isInlineEditActive, tryLockInlineEditForViewport } from '../utils/inline-edit-activity';
import {
  visualMessageSchema,
  identity,
  VISUAL_LIMITS,
  VISUAL_VIEWPORT_PERMIT_MS,
  VISUAL_CAPTURE_SCOPE,
  type VisualCaptureRegion,
  type VisualCandidate,
  type VisualControl,
  type VisualExpected,
  type VisualIdentity,
  type VisualMessage,
  type VisualRequest,
  type VisualResult,
  type VisualState,
  type VisualViewportPermitMessage,
} from './protocol';

export function isScrollDrivenAnimation(animation: Animation): boolean {
  const ScrollTimeline = (window as Window & { ScrollTimeline?: new () => AnimationTimeline })
    .ScrollTimeline;
  return ScrollTimeline !== undefined && animation.timeline instanceof ScrollTimeline;
}

interface Observation {
  id: string;
  state: VisualState;
  elements: Map<string, { element: HTMLElement; identity: string }>;
}
interface OperationRecord {
  payload: string;
  promise: Promise<VisualResult>;
  controller: AbortController;
}
interface Session {
  id: string;
  epoch: number;
  expiresAt: number;
  origin: string;
  ledger: Map<string, OperationRecord>;
}
interface Proposal {
  id: string;
  revision: number;
  node: HTMLElement;
  timer: ReturnType<typeof setTimeout>;
}
export interface VisualReceiverDependencies {
  prepareReload?: ((signal: AbortSignal) => Promise<void>) | undefined;
  checkpoint?: ((check: () => void, refreshSource: () => Promise<string | null>) => Promise<void>) | undefined;
  capture: (region: VisualCaptureRegion, signal: AbortSignal) => Promise<string>;
  sourceRevision: () => string | null;
  sourceAcknowledgement: boolean;
  refreshSource: (signal?: AbortSignal) => Promise<string | null>;
}
const STYLES: readonly string[] = [
  'display',
  'position',
  'z-index',
  'width',
  'height',
  'object-fit',
  'object-position',
  'max-width',
  'min-width',
  'overflow',
  'overflow-x',
  'overflow-y',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'justify-content',
  'grid-template-columns',
  'gap',
  'margin',
  'padding',
  'font-size',
  'font-family',
  'font-weight',
  'line-height',
  'visibility',
  'opacity',
  'pointer-events',
];
const MAX_SCANNED_ELEMENTS: number = 3000;
const EXCLUDED: string = `${VISUAL_OVERLAYS}, script, style, input, textarea, select, [contenteditable="true"], [data-private]`;

/** A single document owns handles and effects; teardown revokes all asynchronous work. */
export class VisualReceiver {
  readonly previewInstanceId: string = crypto.randomUUID();
  private generation: number = 0;
  private nonViewportGeneration = 0;
  private locationHref: string = window.location.href;
  private locationVersion: string = crypto.randomUUID();
  private dimensions = { width: innerWidth, height: innerHeight, devicePixelRatio };
  private viewportScroll = { x: window.scrollX, y: window.scrollY };
  private session: Session | undefined;
  private viewportPermit?: { id: string; release: () => void; deadline: number; signal: AbortSignal };
  private observation: Observation | undefined;
  private proposal: Proposal | undefined;
  private disposed: boolean = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly retired: Set<string> = new Set<string>();
  private readonly controlResults: Map<
    string,
    { payload: string; promise: Promise<VisualResult> }
  > = new Map<string, { payload: string; promise: Promise<VisualResult> }>();
  private readonly escape: (event: KeyboardEvent) => void;
  private readonly mutations: MutationObserver;
  private readonly expiryTimer: ReturnType<typeof setInterval>;
  private readonly invalidate: () => void;
  private readonly syncView: () => void;
  private readonly onScroll: (event: Event) => void;
  private readonly listener: (event: MessageEvent<unknown>) => void;

  constructor(private readonly dependencies: VisualReceiverDependencies) {
    this.escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') this.clearProposal();
    };
    window.addEventListener('keydown', this.escape);
    const invalidateRender = (viewportOnly: boolean): void => {
      if (this.locationHref !== window.location.href) {
        this.locationHref = window.location.href;
        this.locationVersion = crypto.randomUUID();
      }
      this.dimensions = { width: innerWidth, height: innerHeight, devicePixelRatio };
      this.generation++;
      if (!viewportOnly) this.nonViewportGeneration++;
      this.observation = undefined;
      this.clearProposal();
    };
    this.invalidate = (): void => invalidateRender(false);
    this.syncView = (): void => {
      const scroll = { x: window.scrollX, y: window.scrollY };
      if (
        window.location.href !== this.locationHref ||
        scroll.x !== this.viewportScroll.x ||
        scroll.y !== this.viewportScroll.y
      ) {
        this.viewportScroll = scroll;
        this.invalidate();
        return;
      }
      if (
        innerWidth !== this.dimensions.width ||
        innerHeight !== this.dimensions.height ||
        devicePixelRatio !== this.dimensions.devicePixelRatio
      )
        invalidateRender(true);
    };
    this.onScroll = (event: Event): void => {
      if (event.target === document || event.target === window) {
        const scroll = { x: window.scrollX, y: window.scrollY };
        // setView already accounts for this position before the native event arrives.
        if (scroll.x === this.viewportScroll.x && scroll.y === this.viewportScroll.y) return;
        this.viewportScroll = scroll;
      }
      // Nested scrollers change the evidence even when the viewport does not move.
      this.invalidate();
    };
    this.mutations = new MutationObserver((records: MutationRecord[]): void => {
      // html2canvas-pro tests Range bounds and line breaks with synchronous, detached
      // <boundtest> probes. Ignore only that completed add/remove pair; persistent
      // nodes, removals of existing nodes, and other page changes still invalidate.
      const added: Set<Node> = new Set(
        records.flatMap((record: MutationRecord): Node[] => [...record.addedNodes])
      );
      const probes: Set<Node> = new Set(
        records
          .flatMap((record: MutationRecord): Node[] => [...record.removedNodes])
          .filter(
            (node: Node): boolean =>
              added.has(node) &&
              !node.isConnected &&
              node instanceof HTMLElement &&
              node.localName === 'boundtest'
          )
      );
      if (
        records.some((record: MutationRecord): boolean => {
          const target: Element | null =
            record.target instanceof Element ? record.target : record.target.parentElement;
          if (target && probes.has(target)) return false;
          return (
            (!target?.closest(VISUAL_OVERLAYS) &&
              [...record.addedNodes, ...record.removedNodes].some(
                (node: Node): boolean =>
                  !probes.has(node) && !(node instanceof Element && node.matches(VISUAL_OVERLAYS))
              )) ||
            (record.type !== 'childList' && !target?.closest(VISUAL_OVERLAYS))
          );
        })
      )
        this.invalidate();
    });
    this.mutations.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    window.addEventListener('scroll', this.onScroll, true);
    window.addEventListener('resize', this.syncView);
    window.addEventListener('popstate', this.invalidate);
    window.addEventListener('hashchange', this.syncView);
    window.addEventListener('airo:visual-source-invalidated', this.invalidate);
    this.listener = (event: MessageEvent<unknown>): void => {
      this.receive(event);
    };
    window.addEventListener('message', this.listener);
    this.expiryTimer = setInterval((): void => {
      if (this.session && this.session.expiresAt <= Date.now()) this.close();
    }, 1000);
  }

  dispose(): void {
    this.disposed = true;
    this.close();
    this.mutations.disconnect();
    clearInterval(this.expiryTimer);
    window.removeEventListener('message', this.listener);
    window.removeEventListener('keydown', this.escape);
    window.removeEventListener('scroll', this.onScroll, true);
    window.removeEventListener('resize', this.syncView);
    window.removeEventListener('popstate', this.invalidate);
    window.removeEventListener('hashchange', this.syncView);
    window.removeEventListener('airo:visual-source-invalidated', this.invalidate);
  }

  private state(): VisualState {
    return {
      renderGeneration: this.generation,
      nonViewportGeneration: this.nonViewportGeneration,
      sourceRevision: this.dependencies.sourceRevision(),
      route: location.pathname + location.hash,
      locationVersion: this.locationVersion,
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
      scroll: { x: scrollX, y: scrollY },
    };
  }
  private clearProposal(): void {
    if (!this.proposal) return;
    clearTimeout(this.proposal.timer);
    this.proposal.node.remove();
    this.proposal = undefined;
  }
  private close(): void {
    this.clearProposal();
    this.observation = undefined;
    for (const operation of this.session?.ledger.values() ?? []) operation.controller.abort();
    if (this.session) this.retired.add(`${this.session.id}:${this.session.epoch}`);
    this.session = undefined;
  }
  private reply(result: unknown, origin: string): void {
    if (!this.disposed) window.parent.postMessage(result, origin);
  }
  private result(request: VisualIdentity, operation: string, code?: string): VisualResult {
    return {
      type: 'VISUAL_EDIT_RESULT',
      protocolVersion: 1,
      previewInstanceId: this.previewInstanceId,
      visualSessionId: request.visualSessionId,
      leaseEpoch: request.leaseEpoch,
      operationId: request.operationId,
      operation,
      status: code === 'cancelled' ? 'cancelled' : code ? 'failed' : 'completed',
      effectState: 'none',
      state: this.state(),
      ...(code ? { code } : {}),
    };
  }
  receive(event: MessageEvent<unknown>): void {
    if (
      this.disposed ||
      event.source !== window.parent ||
      window.parent === window ||
      !isOriginAllowed(event)
    )
      return;
    const parsed: ReturnType<typeof visualMessageSchema.safeParse> = visualMessageSchema.safeParse(
      event.data
    );
    if (!parsed.success) {
      const envelope: ReturnType<typeof identity.safeParse> = identity.safeParse(event.data);
      const raw: Record<string, unknown> =
        typeof event.data === 'object' && event.data !== null
          ? (event.data as Record<string, unknown>)
          : {};
      if (
        envelope.success &&
        raw.type === 'VISUAL_EDIT_REQUEST' &&
        typeof raw.operation === 'string' &&
        raw.operation.length <= 64
      )
        this.reply(this.result(envelope.data, raw.operation, 'invalid_request'), event.origin);
      return;
    }
    const request: VisualMessage = parsed.data;
    if (request.type === 'VISUAL_VIEWPORT_ACQUIRE' || request.type === 'VISUAL_VIEWPORT_RELEASE') {
      this.handleViewportPermit(request, event.origin);
      return;
    }
    if (request.type === 'VISUAL_EDIT_HELLO') {
      this.reply(
        {
          type: 'VISUAL_EDIT_CAPABILITIES',
          handshakeId: request.handshakeId,
          protocolVersion: 1,
          previewInstanceId: this.previewInstanceId,
          status: request.supportedVersions.includes(1) ? 'completed' : 'unsupported_version',
          operations: [
            ...(this.dependencies.checkpoint ? ['checkpoint'] : []),
            ...(this.dependencies.prepareReload ? ['prepareReload', 'navigateView'] : []),
            'observe',
            'verify',
            'inspect',
            'highlight',
            'clearHighlight',
            'setView',
            'awaitSource',
            'getState',
            'getViewState',
            'closeSession',
          ],
          sourceAcknowledgement: this.dependencies.sourceAcknowledgement,
          viewControl: true,
          viewportPermit: true,
          captureScopes: [VISUAL_CAPTURE_SCOPE.viewport, VISUAL_CAPTURE_SCOPE.targets],
          viewportPresets: [],
          captureFormats: ['image/png'],
          captureFidelity: 'dom-reconstruction',
          limits: VISUAL_LIMITS,
        },
        event.origin
      );
      return;
    }
    const operation: string =
      request.type === 'VISUAL_EDIT_REQUEST' ? request.operation : request.type;
    if (request.previewInstanceId !== this.previewInstanceId) {
      this.reply(this.result(request, operation, 'stale_session'), event.origin);
      return;
    }
    if (this.session && this.session.expiresAt <= Date.now()) this.close();
    const controlKey: string = `${event.origin}:${request.visualSessionId}:${request.leaseEpoch}:${request.operationId}`;
    const priorControl: { payload: string; promise: Promise<VisualResult> } | undefined =
      this.controlResults.get(controlKey);
    if (priorControl) {
      if (priorControl.payload !== JSON.stringify(request))
        this.reply(this.result(request, operation, 'operation_conflict'), event.origin);
      else
        void priorControl.promise.then((result: VisualResult): void =>
          this.reply(result, event.origin)
        );
      return;
    }
    if (request.type === 'VISUAL_EDIT_OPEN') {
      if (
        this.retired.has(`${request.visualSessionId}:${request.leaseEpoch}`) ||
        this.retired.size >= 100
      ) {
        this.reply(this.result(request, operation, 'stale_session'), event.origin);
        return;
      }
      if (
        !request.leaseMs ||
        (this.session &&
          (this.session.id !== request.visualSessionId ||
            this.session.epoch !== request.leaseEpoch ||
            this.session.origin !== event.origin))
      ) {
        this.reply(this.result(request, operation, 'not_owner'), event.origin);
        return;
      }
      if (!this.session)
        this.session = {
          id: request.visualSessionId,
          epoch: request.leaseEpoch,
          origin: event.origin,
          expiresAt: Date.now() + request.leaseMs,
          ledger: new Map<string, OperationRecord>(),
        };
      const opened: VisualResult = this.result(request, operation);
      this.controlResults.set(controlKey, {
        payload: JSON.stringify(request),
        promise: Promise.resolve(opened),
      });
      this.reply(opened, event.origin);
      return;
    }
    const session: Session | undefined = this.session;
    if (
      !session ||
      session.id !== request.visualSessionId ||
      session.epoch !== request.leaseEpoch ||
      session.origin !== event.origin
    ) {
      this.reply(this.result(request, operation, 'stale_session'), event.origin);
      return;
    }
    if (request.type === 'VISUAL_EDIT_CANCEL' && this.controlResults.size >= 1300) {
      this.reply(this.result(request, operation, 'limit_exceeded'), event.origin);
      return;
    }
    if (request.type !== 'VISUAL_EDIT_REQUEST') {
      if (this.controlResults.size >= 1000 && request.type !== 'VISUAL_EDIT_CANCEL') {
        this.reply(this.result(request, operation, 'limit_exceeded'), event.origin);
        return;
      }
      this.control(request, session, controlKey);
      return;
    }
    const payload: string = JSON.stringify(request);
    const prior: OperationRecord | undefined = session.ledger.get(request.operationId);
    if (prior) {
      if (prior.payload !== payload)
        this.reply(this.result(request, operation, 'operation_conflict'), event.origin);
      else
        void prior.promise.then((result: VisualResult): void => {
          this.reply(result, event.origin);
        });
      return;
    }
    if (
      session.ledger.size >=
      VISUAL_LIMITS.maxOperations + (['closeSession', 'clearHighlight'].includes(operation) ? 2 : 0)
    ) {
      this.reply(this.result(request, operation, 'limit_exceeded'), event.origin);
      return;
    }
    this.reply({ ...request, type: 'VISUAL_EDIT_RECEIVED', operation }, event.origin);
    if (request.operation === 'closeSession') {
      this.close();
      const closed: VisualResult = {
        ...this.result(request, operation),
        effectState: 'cleared',
      };
      this.controlResults.set(controlKey, { payload, promise: Promise.resolve(closed) });
      this.reply(closed, event.origin);
      return;
    }
    const record: OperationRecord = {
      payload,
      controller: new AbortController(),
      promise: Promise.resolve(this.result(request, operation, 'unknown')),
    };
    session.ledger.set(request.operationId, record);
    const deadline: number = Math.min(
      Date.now() + request.timeoutMs,
      request.deadlineAt ?? Infinity,
      session.expiresAt
    );
    record.promise = this.queue.then(
      (): Promise<VisualResult> => this.execute(request, session, record, deadline)
    );
    this.queue = record.promise.then((): void => undefined);
    void record.promise.then((result: VisualResult): void => {
      this.reply(result, event.origin);
    });
  }
  private handleViewportPermit(request: VisualViewportPermitMessage, origin: string): void {
    if (request.type === 'VISUAL_VIEWPORT_RELEASE') {
      const permit = this.viewportPermit;
      if (permit?.id !== request.permitId) return;
      const viewport = request.viewport;
      if (!viewport) {
        permit.release();
        return;
      }
      // Wait for the dimensions and the ensuing resize handlers before reopening editing.
      const settled = async (): Promise<void> => {
        do {
          await this.layoutSample(permit.deadline, permit.deadline, permit.signal);
        } while (innerWidth !== viewport.width || innerHeight !== viewport.height);
        await this.layoutSample(permit.deadline, permit.deadline, permit.signal);
      };
      const finish = (status: 'released' | 'stale'): void => {
        permit.release();
        this.reply(
          { type: 'VISUAL_VIEWPORT_PERMIT', permitId: request.permitId, status },
          origin
        );
      };
      void settled().then(() => finish('released'), () => finish('stale'));
      return;
    }

    this.syncView();
    const deadline = Math.min(request.deadlineAt, Date.now() + VISUAL_VIEWPORT_PERMIT_MS);
    const stale =
      deadline <= Date.now() ||
      (request.locationVersion !== undefined && request.locationVersion !== this.locationVersion);
    const unlock = stale ? undefined : tryLockInlineEditForViewport();
    const status = stale ? 'stale' : unlock ? 'granted' : isInlineEditActive() ? 'editing' : 'busy';
    if (unlock) {
      const controller = new AbortController();
      const release = (): void => {
        if (this.viewportPermit?.id !== request.permitId) return;
        this.viewportPermit = undefined;
        clearTimeout(timer);
        controller.abort();
        unlock();
      };
      const timer = setTimeout(release, deadline - Date.now());
      this.viewportPermit = { id: request.permitId, release, deadline, signal: controller.signal };
    }
    this.reply({ type: 'VISUAL_VIEWPORT_PERMIT', permitId: request.permitId, status }, origin);
  }
  private control(request: VisualControl, session: Session, key: string): void {
    if (request.type === 'VISUAL_EDIT_RENEW' && request.leaseMs)
      session.expiresAt = Date.now() + request.leaseMs;
    else if (request.type === 'VISUAL_EDIT_CANCEL' && request.targetOperationId) {
      const target: OperationRecord | undefined = session.ledger.get(request.targetOperationId);
      target?.controller.abort();
      const promise: Promise<VisualResult> = target
        ? target.promise.then(
            (result: VisualResult): VisualResult => ({
              ...this.result(request, request.type),
              result: { targetStatus: result.status, effectState: result.effectState },
            })
          )
        : Promise.resolve(this.result(request, request.type, 'target_missing'));
      this.controlResults.set(key, { payload: JSON.stringify(request), promise });
      void promise.then((result: VisualResult): void => this.reply(result, session.origin));
      return;
    } else {
      this.reply(this.result(request, request.type, 'invalid_request'), session.origin);
      return;
    }
    const result: VisualResult = this.result(request, request.type);
    this.controlResults.set(key, {
      payload: JSON.stringify(request),
      promise: Promise.resolve(result),
    });
    this.reply(result, session.origin);
  }
  private check(
    session: Session,
    record: OperationRecord,
    deadline: number,
    expected?: VisualExpected,
    allowRenderChange = false
  ): void {
    if (record.controller.signal.aborted || this.disposed) throw new Error('cancelled');
    if (this.session !== session || session.expiresAt <= Date.now())
      throw new Error('stale_session');
    if (Date.now() >= deadline) throw new Error('operation_timeout');
    // A view change can be observable before its event, or produce no event with the History API.
    this.syncView();
    if (
      expected &&
      ((!allowRenderChange && expected.renderGeneration !== this.generation) ||
        expected.sourceRevision !== this.dependencies.sourceRevision() ||
        (expected.locationVersion !== undefined && expected.locationVersion !== this.locationVersion))
    )
      throw new Error('stale_observation');
  }
  private identity(element: HTMLElement): string {
    const rect: DOMRect = element.getBoundingClientRect();
    return JSON.stringify([
      element.tagName,
      element.id,
      element.className,
      this.text(element),
      rect.x,
      rect.y,
      rect.width,
      rect.height,
    ]);
  }
  private text(element: HTMLElement): string {
    if (element.closest(EXCLUDED)) return '';
    const walker: TreeWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    for (
      let node: Node | null = walker.nextNode();
      node && parts.join('').length < 200;
      node = walker.nextNode()
    ) {
      if (!node.parentElement?.closest(EXCLUDED)) parts.push(node.textContent ?? '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  }
  private candidate(element: HTMLElement, handle: string): VisualCandidate {
    const rect: DOMRect = element.getBoundingClientRect();
    return {
      elementHandle: handle,
      tag: element.tagName.toLowerCase(),
      text: this.text(element),
      role: element.getAttribute('role'),
      bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  }
  private currentObservation(id: string): Observation {
    if (!this.observation || this.observation.id !== id) throw new Error('stale_observation');
    return this.observation;
  }
  private target(observation: Observation, handle: string): HTMLElement {
    const target: { element: HTMLElement; identity: string } | undefined =
      observation.elements.get(handle);
    if (!target || !target.element.isConnected) throw new Error('target_missing');
    if (target.identity !== this.identity(target.element)) throw new Error('stale_observation');
    return target.element;
  }
  private elementWalker(root: HTMLElement = document.body): TreeWalker {
    return document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node: Node): number {
        return node instanceof HTMLElement && !node.closest(EXCLUDED)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });
  }
  private visible(
    element: HTMLElement,
    region: VisualCaptureRegion | null = this.captureRegion()
  ): boolean {
    const rect: DOMRect = element.getBoundingClientRect();
    return (
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
      rect.width > 0 &&
      rect.height > 0 &&
      (!region ||
        (rect.bottom + scrollY > region.y &&
          rect.top + scrollY < region.y + region.height &&
          rect.right + scrollX > region.x &&
          rect.left + scrollX < region.x + region.width))
    );
  }
  private visibleElements(region: VisualCaptureRegion = this.captureRegion()): HTMLElement[] {
    const elements: HTMLElement[] = [];
    const walker: TreeWalker = this.elementWalker();
    for (
      let count: number = 0, node: Node | null = walker.nextNode();
      node && count < MAX_SCANNED_ELEMENTS && elements.length <= VISUAL_LIMITS.maxCandidates;
      node = walker.nextNode(), count++
    ) {
      const element: HTMLElement = node as HTMLElement;
      if (this.visible(element, region)) elements.push(element);
    }
    return elements;
  }
  private verificationElements(
    selectors: string[],
    region: VisualCaptureRegion | null = this.captureRegion()
  ): HTMLElement[][] {
    const matches: HTMLElement[][] = selectors.map((): HTMLElement[] => []);
    const walker: TreeWalker = this.elementWalker(document.documentElement);
    let node: Node | null = walker.currentNode;
    for (
      let count: number = 0;
      node && count < MAX_SCANNED_ELEMENTS;
      node = walker.nextNode(), count++
    ) {
      const element: HTMLElement = node as HTMLElement;
      if (element.closest(EXCLUDED) || !this.visible(element, region)) continue;
      selectors.forEach((selector: string, index: number): void => {
        // Keep one overflow match to report ambiguity/truncation without unbounded output.
        if (matches[index]!.length <= VISUAL_LIMITS.maxTargets && element.matches(selector))
          matches[index]!.push(element);
      });
    }
    // A partial traversal cannot establish absence or uniqueness, even for a match found early.
    if (node) throw new Error('target_scan_limit_exceeded');
    return matches;
  }
  private captureRegion(selectors?: string[]): VisualCaptureRegion {
    const viewport: VisualCaptureRegion = {
      x: scrollX,
      y: scrollY,
      width: innerWidth,
      height: innerHeight,
      scope: VISUAL_CAPTURE_SCOPE.viewport,
      limited: false,
    };
    if (!selectors) return viewport;
    const rectangles = this.verificationElements(selectors, null)
      .flat()
      .map((element) => element.getBoundingClientRect());
    if (!rectangles.length) return viewport;
    const regionFor = (rectangles: DOMRect[]): VisualCaptureRegion => {
      const padding = 32;
      const x = Math.max(
        0,
        Math.floor(Math.min(scrollX, ...rectangles.map((rect) => rect.left + scrollX - padding)))
      );
      const y = Math.max(
        0,
        Math.floor(Math.min(...rectangles.map((rect) => rect.top + scrollY - padding)))
      );
      // Scroll extents round fractional layout sizes. Include each target's
      // enclosing pixel so the last row or column remains inside the image.
      const contentRight = Math.ceil(
        Math.max(
          document.documentElement.scrollWidth,
          ...rectangles.map((rect) => rect.right + scrollX)
        )
      );
      const contentBottom = Math.ceil(
        Math.max(
          document.documentElement.scrollHeight,
          ...rectangles.map((rect) => rect.bottom + scrollY)
        )
      );
      const right = Math.min(
        contentRight,
        Math.ceil(
          Math.max(
            scrollX + innerWidth,
            ...rectangles.map((rect) => rect.right + scrollX + padding)
          )
        )
      );
      const bottom = Math.min(
        contentBottom,
        Math.ceil(
          Math.max(y + innerHeight, ...rectangles.map((rect) => rect.bottom + scrollY + padding))
        )
      );
      const region: VisualCaptureRegion = {
        x,
        y,
        width: Math.max(innerWidth, right - x),
        height: Math.max(1, bottom - y),
        scope: VISUAL_CAPTURE_SCOPE.targets,
        limited: false,
      };
      return region;
    };
    const fits = (region: VisualCaptureRegion): boolean =>
      region.width <= VISUAL_LIMITS.maxDimension &&
      region.height <= VISUAL_LIMITS.maxDimension &&
      region.x <= 100000 &&
      region.y <= 100000;
    const full = regionFor(rectangles);
    if (fits(full)) return full;
    // Keep the real viewport and scroll state. Bound the image to the largest
    // leading section; measurements still describe every requested target.
    const ordered = rectangles.slice().sort((a, b) => a.top - b.top);
    const section: DOMRect[] = [];
    for (const rectangle of ordered) {
      if (!fits(regionFor([...section, rectangle]))) break;
      section.push(rectangle);
    }
    return section.length
      ? { ...regionFor(section), limited: true }
      : { ...viewport, limited: true };
  }

  private async bounded<T>(work: Promise<T>, deadline: number, signal?: AbortSignal): Promise<T> {
    const timer: { id?: ReturnType<typeof setTimeout> } = {};
    const abort: { callback?: () => void } = {};
    try {
      return await Promise.race([
        work,
        new Promise<never>(
          (_resolve: (value: never) => void, reject: (cause: unknown) => void): void => {
            abort.callback = () => reject(new Error('cancelled'));
            if (signal?.aborted) {
              abort.callback();
              return;
            }
            signal?.addEventListener('abort', abort.callback, { once: true });
            timer.id = setTimeout(
              (): void => reject(new Error('operation_timeout')),
              Math.max(1, deadline - Date.now())
            );
          }
        ),
      ]);
    } finally {
      clearTimeout(timer.id);
      if (abort.callback) signal?.removeEventListener('abort', abort.callback);
    }
  }
  private async withOperationDeadline<T>(
    work: (signal: AbortSignal) => Promise<T>,
    deadline: number,
    operationSignal: AbortSignal
  ): Promise<T> {
    const lifetime = new AbortController();
    try {
      return await this.bounded(
        work(AbortSignal.any([operationSignal, lifetime.signal])),
        deadline,
        operationSignal
      );
    } finally {
      // End pending work before the receiver queue advances after a deadline.
      lifetime.abort();
    }
  }
  private refreshSource(deadline: number, operationSignal: AbortSignal): Promise<string | null> {
    return this.withOperationDeadline(this.dependencies.refreshSource, deadline, operationSignal);
  }
  private async prepareReload(deadline: number, operationSignal: AbortSignal): Promise<void> {
    const prepare = this.dependencies.prepareReload;
    if (!prepare) throw new Error('unsupported_operation');
    await this.withOperationDeadline(prepare, deadline, operationSignal);
  }
  private async layoutSample(
    deadline: number,
    backgroundDeadline: number,
    signal: AbortSignal
  ): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const pending: {
        frame?: number;
        sample?: ReturnType<typeof setTimeout>;
        timeout?: ReturnType<typeof setTimeout>;
      } = {};
      const finish = (error?: Error): void => {
        if (pending.frame !== undefined) cancelAnimationFrame(pending.frame);
        clearTimeout(pending.sample);
        clearTimeout(pending.timeout);
        document.removeEventListener('visibilitychange', schedule);
        signal.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve();
      };
      const abort = (): void => finish(new Error('cancelled'));
      const schedule = (): void => {
        if (pending.frame !== undefined) cancelAnimationFrame(pending.frame);
        clearTimeout(pending.sample);
        clearTimeout(pending.timeout);
        const limit = document.hidden ? backgroundDeadline : deadline;
        if (Date.now() >= limit) {
          finish(new Error('operation_timeout'));
          return;
        }
        pending.timeout = setTimeout(
          () => finish(new Error('operation_timeout')),
          limit - Date.now()
        );
        // Hidden documents may never receive a frame. These samples establish layout
        // stability for DOM reconstruction, not browser paint or animation fidelity.
        const sampled = (): void =>
          finish(Date.now() >= limit ? new Error('operation_timeout') : undefined);
        if (document.hidden) pending.sample = setTimeout(sampled, 50);
        else pending.frame = requestAnimationFrame(sampled);
      };
      document.addEventListener('visibilitychange', schedule);
      signal.addEventListener('abort', abort, { once: true });
      schedule();
    });
  }
  private async pauseLoopingAnimations(
    paused: Animation[],
    deadline: number,
    signal: AbortSignal
  ): Promise<void> {
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (
        animation.playState !== 'running' ||
        effect?.getTiming().iterations !== Infinity ||
        isScrollDrivenAnimation(animation)
      )
        continue;
      if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element))
        throw new Error('capture_surface_unsupported');
      if (effect.target.closest(VISUAL_OVERLAYS)) continue;
      paused.push(animation);
      const currentTime = animation.currentTime;
      animation.pause();
      // Complete the pending pause without waiting for a foreground render frame.
      if (currentTime !== null) animation.currentTime = currentTime;
    }
    await this.bounded(
      Promise.all(paused.map((animation: Animation) => animation.ready)),
      deadline,
      signal
    );
  }
  private async ready(
    check: () => void,
    operationDeadline: number,
    signal: AbortSignal,
    selectors?: string[],
    region: VisualCaptureRegion = this.captureRegion()
  ): Promise<void> {
    const started = Date.now();
    const backgroundDeadline = Math.min(operationDeadline, started + 8000);
    const deadline = document.hidden
      ? backgroundDeadline
      : Math.min(operationDeadline, started + 3000);
    await this.bounded(document.fonts.ready, deadline, signal);
    check();
    if ([...document.fonts].some((font: FontFace): boolean => font.status === 'error'))
      throw new Error('asset_unavailable');
    const images: HTMLImageElement[] = [...document.images].filter(
      (image: HTMLImageElement): boolean => {
        const r: DOMRect = image.getBoundingClientRect();
        return (
          !image.closest(VISUAL_OVERLAYS) &&
          !(image.loading === 'lazy' && !image.complete) &&
          r.bottom + scrollY > region.y &&
          r.top + scrollY < region.y + region.height &&
          r.right + scrollX > region.x &&
          r.left + scrollX < region.x + region.width
        );
      }
    );
    try {
      await this.bounded(
        Promise.all(images.map((image: HTMLImageElement): Promise<void> => image.decode())),
        deadline,
        signal
      );
    } catch (cause: unknown) {
      throw new Error('asset_unavailable', { cause });
    }
    if (
      document.getAnimations().some(
        (animation: Animation): boolean =>
          animation.playState === 'running' &&
          // Scroll/view timelines can stay running indefinitely at a fixed scroll
          // position. The layout samples and final state check still detect drift.
          !isScrollDrivenAnimation(animation) &&
          !(
            animation.effect instanceof KeyframeEffect &&
            animation.effect.target instanceof Element &&
            animation.effect.target.closest(VISUAL_OVERLAYS)
          )
      )
    )
      throw new Error('unstable_capture');
    const layout: () => string = (): string =>
      JSON.stringify(
        [
          ...this.visibleElements(region),
          ...(selectors ? this.verificationElements(selectors, region).flat() : []),
        ].map((element: HTMLElement): string => this.identity(element))
      );
    const before: string = layout();
    for (let frame: number = 0; frame < 3; frame++) {
      await this.layoutSample(deadline, backgroundDeadline, signal);
      check();
      if (before !== layout()) throw new Error('unstable_capture');
    }
  }
  private async execute(
    request: VisualRequest,
    session: Session,
    record: OperationRecord,
    deadline: number
  ): Promise<VisualResult> {
    const signal = record.controller.signal;
    const expected: VisualExpected | undefined =
      'expected' in request ? request.expected : undefined;
    // Attesting dimensions after the parent resizes the frame has no scroll
    // or route effect. Responsive markup may still update as the resize settles.
    const attestsViewport =
      request.operation === 'setView' &&
      request.params.viewport !== undefined &&
      request.params.scroll === undefined &&
      (request.params.route === undefined ||
        request.params.route === location.pathname + location.hash) &&
      expected?.locationVersion !== undefined;
    const check: () => void = (): void =>
      this.check(session, record, deadline, expected, attestsViewport);
    const paused: Animation[] = [];
    const visibility = { background: document.hidden };
    const trackVisibility = (): void => {
      visibility.background ||= document.hidden;
    };
    document.addEventListener('visibilitychange', trackVisibility);
    try {
      check();
      const result: VisualResult = this.result(request, request.operation);
      switch (request.operation) {
        case 'observe':
        case 'verify': {
          if (request.operation === 'verify') {
            for (const selector of request.params.targets) {
              try {
                document.documentElement.matches(selector);
              } catch (cause: unknown) {
                throw new Error('invalid_selector', { cause });
              }
            }
          }
          this.clearProposal();
          const warnings: string[] = ['dom_reconstruction', 'native_scrollbars_omitted'];
          try {
            await this.refreshSource(deadline, record.controller.signal);
          } catch (cause: unknown) {
            // Source transport failure must not discard usable screenshot/DOM evidence.
            warnings.push(new Error('source_revision_unavailable', { cause }).message);
          }
          if (
            this.dependencies.sourceRevision() === null &&
            !warnings.includes('source_revision_unavailable')
          )
            warnings.push('source_revision_unverified');
          await this.pauseLoopingAnimations(paused, deadline, signal);
          if (paused.length) warnings.push('animations_temporarily_paused_still_capture');
          if (document.getAnimations().some((animation) => isScrollDrivenAnimation(animation)))
            warnings.push('scroll_driven_animations_still_capture');
          const regionSelectors =
            request.operation === 'verify' &&
            request.params.capture === VISUAL_CAPTURE_SCOPE.targets
              ? request.params.targets
              : undefined;
          const region = this.captureRegion(regionSelectors);
          if (region.scope === VISUAL_CAPTURE_SCOPE.targets)
            warnings.push('extended_region_still_capture');
          if (request.operation === 'verify')
            await this.settle(check, deadline, signal, request.params.targets, region);
          else await this.ready(check, deadline, signal);
          if (JSON.stringify(region) !== JSON.stringify(this.captureRegion(regionSelectors)))
            throw new Error('unstable_capture');
          const state: VisualState = this.state();
          const elements: HTMLElement[] = this.visibleElements(region);
          const observation: Observation = {
            id: crypto.randomUUID(),
            state,
            elements: new Map<string, { element: HTMLElement; identity: string }>(),
          };
          const handles: Map<HTMLElement, string> = new Map<HTMLElement, string>();
          const register: (element: HTMLElement) => string = (element: HTMLElement): string => {
            const existing: string | undefined = handles.get(element);
            if (existing) return existing;
            const handle: string = crypto.randomUUID();
            handles.set(element, handle);
            observation.elements.set(handle, { element, identity: this.identity(element) });
            return handle;
          };
          const candidates: VisualCandidate[] = elements
            .slice(0, VISUAL_LIMITS.maxCandidates)
            .map(
              (element: HTMLElement): VisualCandidate => this.candidate(element, register(element))
            );
          const targetElements: HTMLElement[][] | undefined =
            request.operation === 'verify'
              ? this.verificationElements(request.params.targets, regionSelectors ? null : region)
              : undefined;
          const targets: unknown[] | undefined =
            request.operation === 'verify'
              ? request.params.targets.map((selector: string, index: number): unknown => {
                  const matches: HTMLElement[] = targetElements![index]!;
                  return {
                    selector,
                    elements: matches
                      .slice(0, VISUAL_LIMITS.maxTargets)
                      .map((element: HTMLElement): unknown =>
                        this.inspectElement(element, register(element))
                      ),
                    ambiguous: matches.length > 1,
                    missing: matches.length === 0,
                    truncated: matches.length > VISUAL_LIMITS.maxTargets,
                  };
                })
              : undefined;
          if (state.sourceRevision !== null) {
            await this.refreshSource(deadline, record.controller.signal);
            if (state.sourceRevision !== this.dependencies.sourceRevision())
              throw new Error('unstable_capture');
          }
          const screenshot: string = await this.withOperationDeadline(
            (signal) => this.dependencies.capture(region, signal),
            deadline,
            record.controller.signal
          );
          if (state.sourceRevision !== null)
            await this.refreshSource(deadline, record.controller.signal);
          check();
          if (JSON.stringify(region) !== JSON.stringify(this.captureRegion(regionSelectors)))
            throw new Error('unstable_capture');
          if (JSON.stringify(state) !== JSON.stringify(this.state()))
            throw new Error('unstable_capture');
          for (const handle of observation.elements.keys()) this.target(observation, handle);
          this.observation = observation;
          if (visibility.background) warnings.push('background_still_capture');
          result.result = {
            observationId: observation.id,
            screenshot,
            candidates,
            capture: region,
            ...(targets && { targets }),
            truncated: elements.length > candidates.length,
            capturedAt: new Date().toISOString(),
            warnings,
            activeTrialIds: [],
            image: {
              width: region.width,
              height: region.height,
              scale: 1,
              cropOrigin: { x: region.x, y: region.y },
            },
          };
          result.state = state;
          break;
        }
        case 'inspect': {
          const observation: Observation = this.currentObservation(request.params.observationId);
          const matches: { handle: string; element: HTMLElement }[] = [
            ...observation.elements,
          ].flatMap(
            ([handle, item]: [string, { element: HTMLElement; identity: string }]): {
              handle: string;
              element: HTMLElement;
            }[] => {
              const candidate: VisualCandidate = this.candidate(item.element, handle);
              const point: { x: number; y: number } | undefined = request.params.point;
              const selected: boolean =
                request.params.elementHandle === handle ||
                (request.params.query !== undefined &&
                  candidate.text.toLowerCase().includes(request.params.query.toLowerCase())) ||
                (point !== undefined &&
                  candidate.bounds.x <= point.x &&
                  candidate.bounds.y <= point.y &&
                  candidate.bounds.x + candidate.bounds.width >= point.x &&
                  candidate.bounds.y + candidate.bounds.height >= point.y);
              return selected ? [{ handle, element: this.target(observation, handle) }] : [];
            }
          );
          result.result = {
            elements: matches
              .slice(0, VISUAL_LIMITS.maxTargets)
              .map(({ handle, element }: { handle: string; element: HTMLElement }): unknown =>
                this.inspectElement(element, handle)
              ),
            ambiguous: matches.length > 1,
            missing: matches.length === 0,
            truncated: matches.length > VISUAL_LIMITS.maxTargets,
          };
          break;
        }
        case 'highlight': {
          const observation: Observation = this.currentObservation(request.params.observationId);
          const targets: { element: HTMLElement; label: string }[] = request.params.targets.map(
            (target: {
              elementHandle: string;
              label: string;
            }): { element: HTMLElement; label: string } => ({
              element: this.target(observation, target.elementHandle),
              label: target.label,
            })
          );
          check();
          if (
            this.proposal &&
            this.proposal.id === request.params.proposalId &&
            this.proposal.revision > request.params.revision
          )
            throw new Error('stale_observation');
          this.clearProposal();
          const overlay: HTMLDivElement = document.createElement('div');
          // Labels can repeat customer text outside the selected element's privacy boundary.
          overlay.classList.add('fs-mask');
          overlay.setAttribute('data-airo-visual-overlay', '');
          overlay.setAttribute('role', 'status');
          overlay.setAttribute('aria-live', 'polite');
          overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;';
          for (const target of targets) {
            const bounds: DOMRect = target.element.getBoundingClientRect();
            const box: HTMLDivElement = document.createElement('div');
            box.style.cssText = `position:absolute;left:${bounds.x}px;top:${bounds.y}px;width:${bounds.width}px;height:${bounds.height}px;border:3px solid #1267c5;box-sizing:border-box;`;
            const label: HTMLSpanElement = document.createElement('span');
            label.textContent = target.label;
            label.style.cssText =
              'position:absolute;left:0;top:0;background:#123a62;color:white;padding:4px 8px;font:600 14px/1.4 sans-serif;';
            box.append(label);
            overlay.append(box);
          }
          document.body.append(overlay);
          this.proposal = {
            id: request.params.proposalId,
            revision: request.params.revision,
            node: overlay,
            timer: setTimeout(
              (): void => {
                if (this.proposal?.node === overlay) this.clearProposal();
              },
              Math.min(request.params.expiresInMs, session.expiresAt - Date.now())
            ),
          };
          result.effectState = 'applied';
          result.result = {
            applied: true,
            proposalId: request.params.proposalId,
            revision: request.params.revision,
          };
          break;
        }
        case 'clearHighlight': {
          if (
            this.proposal &&
            (this.proposal.id !== request.params.proposalId ||
              this.proposal.revision !== request.params.revision)
          )
            throw new Error('stale_observation');
          result.result = { status: this.proposal ? 'cleared' : 'already_clear' };
          this.clearProposal();
          result.effectState = 'cleared';
          break;
        }
        case 'setView': {
          if (request.params.route !== undefined) {
            const destination = new URL(request.params.route, location.origin);
            // Document navigation uses navigateView. Fragment changes need no load.
            if (
              destination.origin !== location.origin ||
              destination.pathname !== location.pathname ||
              destination.search
            )
              throw new Error('view_mismatch');
            if (location.hash !== destination.hash) {
              location.hash = destination.hash;
              this.syncView();
            }
          }
          if (request.params.scroll) {
            window.scrollTo({
              left: request.params.scroll.x,
              top: request.params.scroll.y,
              behavior: 'instant',
            });
            this.viewportScroll = { x: window.scrollX, y: window.scrollY };
            this.invalidate();
          }
          // Deliver native scroll handlers and their mutations before acknowledging.
          await this.layoutSample(deadline, deadline, signal);
          this.check(
            session,
            record,
            deadline,
            attestsViewport ? expected : undefined,
            attestsViewport
          );
          const state = this.state();
          if (
            (request.params.route !== undefined && state.route !== request.params.route) ||
            (request.params.viewport !== undefined &&
              (state.viewport.width !== request.params.viewport.width ||
                state.viewport.height !== request.params.viewport.height))
          )
            throw new Error('view_mismatch');
          result.effectState = 'applied';
          result.state = state;
          break;
        }
        case 'navigateView': {
          const route = new URL(request.params.route, location.origin);
          if (
            route.origin !== location.origin ||
            route.search ||
            route.pathname + route.hash !== request.params.route ||
            (route.pathname === location.pathname && !request.params.reload)
          )
            throw new Error('view_mismatch');
          await this.prepareReload(deadline, record.controller.signal);
          // Commit in the same task as the final checks. Waiting for a second
          // parent message here would let a route change or inline edit slip in.
          check();
          if (isInlineEditActive()) throw new Error('checkpoint_blocked');
          const destination = new URL(location.href);
          destination.pathname = route.pathname;
          destination.hash = route.hash;
          if (destination.searchParams.has('airoShareToken'))
            destination.searchParams.delete('airoShareToken');
          if (destination.pathname === location.pathname && destination.search === location.search) {
            if (destination.hash !== location.hash)
              history.replaceState(history.state, '', destination.href);
            location.reload();
          } else {
            location.assign(destination.href);
          }
          this.close();
          result.effectState = 'applied';
          break;
        }
        case 'awaitSource': {
          // Entry motion can commit React state while source proof is in flight.
          // Attest only after the same bounded settling used for capture.
          await this.settle(check, deadline, signal);
          await this.refreshSource(deadline, record.controller.signal);
          check();
          if (
            !this.dependencies.sourceAcknowledgement ||
            this.dependencies.sourceRevision() === null
          )
            throw new Error('unsupported_operation');
          if (this.dependencies.sourceRevision() !== request.params.targetSourceRevision)
            throw new Error('revision_conflict');
          const state: VisualState = this.state();
          if (
            state.route !== request.params.route ||
            state.viewport.width !== request.params.viewport.width ||
            state.viewport.height !== request.params.viewport.height
          )
            throw new Error('stale_observation');
          result.state = state;
          break;
        }
        case 'prepareReload': {
          await this.prepareReload(deadline, record.controller.signal);
          check();
          break;
        }
        case 'checkpoint': {
          const checkpoint = this.dependencies.checkpoint;
          if (!checkpoint) throw new Error('unsupported_operation');
          await this.withOperationDeadline(
            (signal) => checkpoint(check, () => this.dependencies.refreshSource(signal)),
            deadline,
            record.controller.signal
          );
          check();
          await this.pauseLoopingAnimations(paused, deadline, signal);
          await this.ready(check, deadline, signal);
          result.state = this.state();
          break;
        }
        case 'getViewState':
          if (isInlineEditActive()) result.state = { ...this.state(), inlineEditActive: true };
          break;
        case 'getState': {
          // The current view is still usable without source proof. Cancellation and
          // operation expiry still fail the read through the check below.
          // Allow time to return the state even when the source fetch stalls.
          const sourceDeadline =
            deadline - Math.min(250, Math.floor((deadline - Date.now()) / 4));
          const source = await this.refreshSource(sourceDeadline, record.controller.signal)
            .then((revision) => ({ revision, unavailable: false }))
            .catch(() => ({ revision: null, unavailable: true }));
          check();
          result.result = {
            checkpointSupported: !source.unavailable && !!this.dependencies.checkpoint,
            currentSourceRevision: source.revision,
            ...(source.unavailable && { warnings: ['source_revision_unavailable'] }),
            proposal: this.proposal
              ? { id: this.proposal.id, revision: this.proposal.revision }
              : null,
          };
          const state: VisualState = {
            ...this.state(),
            ...(isInlineEditActive() && { inlineEditActive: true }),
          };
          result.state = source.unavailable ? { ...state, sourceRevision: null } : state;
          break;
        }
      }
      return result;
    } catch (error: unknown) {
      const code: string = record.controller.signal.aborted
        ? 'cancelled'
        : error instanceof Error ? error.message : 'capture_failed';
      return this.result(
        request,
        request.operation,
        [
          'checkpoint_blocked',
          'checkpoint_busy',
          'checkpoint_superseded',
          'checkpoint_failed',
          'checkpoint_timeout',
          'reload_required',
          'invalid_selector',
          'target_scan_limit_exceeded',
          'source_revision_unavailable',
          'capture_surface_unsupported',
          'capture_limit_exceeded',
          'cancelled',
          'stale_session',
          'operation_timeout',
          'stale_observation',
          'view_mismatch',
          'target_missing',
          'asset_unavailable',
          'unstable_capture',
          'render_timeout',
          'unsupported_operation',
          'revision_conflict',
        ].includes(code)
          ? code
          : 'capture_failed'
      );
    } finally {
      document.removeEventListener('visibilitychange', trackVisibility);
      for (const animation of paused) if (animation.playState === 'paused') animation.play();
    }
  }
  private inspectElement(element: HTMLElement, handle: string): unknown {
    const bounds: DOMRect = element.getBoundingClientRect();
    const samples: { x: number; y: number; hit: boolean }[] = [0.15, 0.5, 0.85].flatMap(
      (x: number): { x: number; y: number; hit: boolean }[] =>
        [0.15, 0.5, 0.85].flatMap((y: number): { x: number; y: number; hit: boolean }[] => {
          const px: number = bounds.x + x * bounds.width;
          const py: number = bounds.y + y * bounds.height;
          // Offscreen points have no browser hit-test evidence, even in a section image.
          if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) return [];
          const top: Element | null = document.elementFromPoint(px, py);
          return [
            { x: px, y: py, hit: top !== null && (top === element || element.contains(top)) },
          ];
        })
    );
    const parent: HTMLElement | null = element.parentElement;
    return {
      ...this.candidate(element, handle),
      styles: this.styles(element),
      parent: parent
        ? {
            tag: parent.tagName,
            bounds: this.candidate(parent, handle).bounds,
            styles: this.styles(parent),
          }
        : null,
      hitTests: samples,
      sourceHint: { file: element.getAttribute('data-source-file'), confidence: 'hint' },
    };
  }
  private async settle(
    check: () => void,
    deadline: number,
    signal: AbortSignal,
    selectors?: string[],
    region?: VisualCaptureRegion
  ): Promise<void> {
    const retryDeadline = Math.min(deadline, Date.now() + (document.hidden ? 8000 : 2000));
    // Wait for finite scroll/reveal motion without disabling it or relaxing handle checks.
    for (;;) {
      check();
      try {
        await this.ready(check, deadline, signal, selectors, region);
        return;
      } catch (cause: unknown) {
        if (
          !(cause instanceof Error) ||
          cause.message !== 'unstable_capture' ||
          Date.now() >= retryDeadline
        )
          throw cause;
        await this.bounded(
          new Promise<void>((resolve: () => void): void => {
            setTimeout(resolve, 50);
          }),
          deadline,
          signal
        );
      }
    }
  }
  private styles(element: HTMLElement): Record<string, string> {
    const style: CSSStyleDeclaration = getComputedStyle(element);
    return Object.fromEntries(
      STYLES.map((property: string): [string, string] => [
        property,
        style.getPropertyValue(property).slice(0, 200),
      ])
    );
  }
}

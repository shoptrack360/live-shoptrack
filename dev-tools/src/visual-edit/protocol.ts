import { z } from 'zod';

export const VISUAL_PROTOCOL_VERSION: number = 1;
// UTF-8 JSON budget leaves room for the action envelope under the agents 10 MiB parser.
export const VISUAL_MAX_RESULT_BYTES: number = 9 * 1024 * 1024;
export const VISUAL_LIMITS: Readonly<{
  maxImageBytes: number;
  maxDimension: number;
  maxCandidates: number;
  maxTargets: number;
  maxLabelLength: number;
  maxOperations: number;
  operationTimeoutMs: number;
  leaseMs: number;
}> = Object.freeze({
  // Base64 expands 6 MiB to 8 MiB, leaving room for capture metadata.
  maxImageBytes: 6 * 1024 * 1024,
  maxDimension: 4096,
  maxCandidates: 80,
  maxTargets: 8,
  maxLabelLength: 120,
  maxOperations: 200,
  operationTimeoutMs: 20000,
  leaseMs: 120000,
});

export const VISUAL_CAPTURE_SCOPE = { viewport: 'viewport', targets: 'targets' } as const;
export type VisualCaptureScope = (typeof VISUAL_CAPTURE_SCOPE)[keyof typeof VISUAL_CAPTURE_SCOPE];
export interface VisualCaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  scope: VisualCaptureScope;
  limited: boolean;
}
export const visualCaptureRegionSchema: z.ZodType<VisualCaptureRegion> = z.object({
  x: z.number().finite().min(0).max(100000),
  y: z.number().finite().min(0).max(100000),
  width: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
  height: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
  scope: z.enum([VISUAL_CAPTURE_SCOPE.viewport, VISUAL_CAPTURE_SCOPE.targets]),
  limited: z.boolean(),
});

export interface VisualExpected {
  renderGeneration: number;
  sourceRevision: string | null;
  locationVersion?: string | undefined;
}
export interface VisualState extends VisualExpected {
  inlineEditActive?: boolean | undefined;
  nonViewportGeneration?: number | undefined;
  route: string;
  viewport: { width: number; height: number; devicePixelRatio: number };
  scroll: { x: number; y: number };
}
export type VisualCommand =
  | { operation: 'observe'; params: { scope: 'viewport' }; expected?: VisualExpected | undefined }
  | {
      operation: 'verify';
      params: {
        targets: string[];
        allowReload?: boolean | undefined;
        capture?: VisualCaptureScope | undefined;
      };
    }
  | {
      operation: 'inspect';
      params: {
        observationId: string;
        elementHandle?: string | undefined;
        query?: string | undefined;
        point?: { x: number; y: number } | undefined;
      };
      expected: VisualExpected;
    }
  | {
      operation: 'highlight';
      params: {
        observationId: string;
        proposalId: string;
        revision: number;
        targets: { elementHandle: string; label: string }[];
        expiresInMs: number;
      };
      expected: VisualExpected;
    }
  | { operation: 'clearHighlight'; params: { proposalId: string; revision: number } }
  | {
      operation: 'setView';
      params: {
        scroll?: { x: number; y: number } | undefined;
        route?: string | undefined;
        viewport?: { width: number; height: number } | undefined;
      };
      expected: VisualExpected;
    }
  | {
      operation: 'awaitSource';
      expected?: VisualExpected | undefined;
      params: {
        targetSourceRevision: string;
        route: string;
        viewport: { width: number; height: number };
      };
    }
  | {
      operation: 'getState' | 'closeSession' | 'checkpoint' | 'prepareReload';
      params: Record<string, never>;
    };

const identifier: z.ZodType<string> = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const coordinate: z.ZodType<number> = z.number().finite().min(0).max(100000);
const expected: z.ZodType<VisualExpected> = z.object({
  renderGeneration: z.number().int().nonnegative(),
  sourceRevision: identifier.nullable(),
  locationVersion: identifier.optional(),
});
const setViewCommand = z.object({
  operation: z.literal('setView'),
  params: z
    .object({
      scroll: z.object({ x: coordinate, y: coordinate }).optional(),
      route: z.string().min(1).max(2048).optional(),
      viewport: z
        .object({
          width: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
          height: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
        })
        .optional(),
    })
    .strict()
    .refine((params) => Object.values(params).some((value) => value !== undefined)),
  expected,
});
export const visualCommandSchema: z.ZodType<VisualCommand> = z.union([
  z.object({
    operation: z.literal('observe'),
    params: z.object({ scope: z.literal('viewport') }),
    expected: expected.optional(),
  }),
  z.object({
    operation: z.literal('verify'),
    params: z.object({
      targets: z.array(z.string().min(1).max(200)).min(1).max(VISUAL_LIMITS.maxTargets),
      allowReload: z.boolean().optional(),
      capture: z.enum([VISUAL_CAPTURE_SCOPE.viewport, VISUAL_CAPTURE_SCOPE.targets]).optional(),
    }),
  }),
  z.object({
    operation: z.literal('inspect'),
    params: z
      .object({
        observationId: identifier,
        elementHandle: identifier.optional(),
        query: z.string().min(1).max(200).optional(),
        point: z.object({ x: coordinate, y: coordinate }).optional(),
      })
      .refine(
        (p: {
          elementHandle?: string | undefined;
          query?: string | undefined;
          point?: { x: number; y: number } | undefined;
        }): boolean =>
          [p.elementHandle, p.query, p.point].filter((v: unknown): boolean => v !== undefined)
            .length === 1
      ),
    expected,
  }),
  z.object({
    operation: z.literal('highlight'),
    params: z.object({
      observationId: identifier,
      proposalId: identifier,
      revision: z.number().int().positive(),
      targets: z
        .array(
          z.object({
            elementHandle: identifier,
            label: z.string().min(1).max(VISUAL_LIMITS.maxLabelLength),
          })
        )
        .min(1)
        .max(VISUAL_LIMITS.maxTargets),
      expiresInMs: z.number().int().min(1000).max(VISUAL_LIMITS.leaseMs),
    }),
    expected,
  }),
  z.object({
    operation: z.literal('clearHighlight'),
    params: z.object({ proposalId: identifier, revision: z.number().int().positive() }),
  }),
  setViewCommand,
  z.object({
    operation: z.literal('awaitSource'),
    expected: expected.optional(),
    params: z.object({
      targetSourceRevision: identifier,
      route: z.string().min(1).max(2048),
      viewport: z.object({
        width: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
        height: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
      }),
    }),
  }),
  z.object({
    operation: z.enum(['getState', 'closeSession', 'checkpoint', 'prepareReload']),
    params: z.object({}).strict(),
  }),
]);

// Preceding Builders reject changeView instead of stripping route and viewport
// from a combined request and applying its scroll to the wrong view.
export const visualClientCommandSchema: z.ZodType<VisualCommand> = z.union([
  setViewCommand
    .extend({ operation: z.literal('changeView') })
    .transform((command) => ({ ...command, operation: 'setView' as const })),
  visualCommandSchema,
]);

export interface VisualIdentity {
  protocolVersion: 1;
  previewInstanceId: string;
  visualSessionId: string;
  leaseEpoch: number;
  operationId: string;
}
export type VisualRequest = VisualIdentity &
  (
    | VisualCommand
    | { operation: 'getViewState'; params: Record<string, never> }
    | {
        operation: 'navigateView';
        params: { route: string; reload?: boolean | undefined };
        expected: VisualExpected;
      }
  ) & {
    type: 'VISUAL_EDIT_REQUEST';
    timeoutMs: number;
    deadlineAt?: number | undefined;
  };
export interface VisualControl extends VisualIdentity {
  type: 'VISUAL_EDIT_OPEN' | 'VISUAL_EDIT_RENEW' | 'VISUAL_EDIT_CANCEL';
  leaseMs?: number | undefined;
  targetOperationId?: string | undefined;
}
export interface VisualHello {
  type: 'VISUAL_EDIT_HELLO';
  handshakeId: string;
  supportedVersions: number[];
}
export const VISUAL_VIEWPORT_PERMIT_MS = 4000;
const viewportPermitMessage = z.union([
  z.object({
    type: z.literal('VISUAL_VIEWPORT_ACQUIRE'),
    permitId: identifier,
    deadlineAt: z.number().int().positive(),
    locationVersion: identifier.optional(),
  }),
  z.object({
    type: z.literal('VISUAL_VIEWPORT_RELEASE'),
    permitId: identifier,
    viewport: z
      .object({ width: z.number().int().nonnegative(), height: z.number().int().nonnegative() })
      .optional(),
  }),
]);
export type VisualViewportPermitMessage = z.infer<typeof viewportPermitMessage>;
export const visualViewportPermitReply = z.object({
  type: z.literal('VISUAL_VIEWPORT_PERMIT'),
  permitId: identifier,
  status: z.enum(['granted', 'editing', 'busy', 'stale', 'released']),
});
export type VisualMessage =
  | VisualHello
  | VisualControl
  | VisualRequest
  | VisualViewportPermitMessage;
export const identity: z.ZodType<VisualIdentity> = z.object({
  protocolVersion: z.literal(1),
  previewInstanceId: identifier,
  visualSessionId: identifier,
  leaseEpoch: z.number().int().positive(),
  operationId: identifier,
});
export const visualMessageSchema: z.ZodType<VisualMessage> = z.union([
  viewportPermitMessage,
  z.object({
    type: z.literal('VISUAL_EDIT_HELLO'),
    handshakeId: identifier,
    supportedVersions: z.array(z.number().int()).min(1).max(5),
  }),
  z.intersection(
    identity,
    z.object({
      type: z.enum(['VISUAL_EDIT_OPEN', 'VISUAL_EDIT_RENEW', 'VISUAL_EDIT_CANCEL']),
      leaseMs: z.number().int().positive().max(VISUAL_LIMITS.leaseMs).optional(),
      targetOperationId: identifier.optional(),
    })
  ),
  z.intersection(
    z.intersection(
      identity,
      z.union([
        visualCommandSchema,
        z.object({ operation: z.literal('getViewState'), params: z.object({}).strict() }),
        z.object({
          operation: z.literal('navigateView'),
          params: z
            .object({
              route: z.string().min(1).max(2048),
              reload: z.boolean().optional(),
            })
            .strict(),
          expected,
        }),
      ])
    ),
    z.object({
      type: z.literal('VISUAL_EDIT_REQUEST'),
      timeoutMs: z.number().int().positive().max(VISUAL_LIMITS.operationTimeoutMs),
      deadlineAt: z.number().int().positive().optional(),
    })
  ),
]);
export interface VisualResult extends VisualIdentity {
  type: 'VISUAL_EDIT_RESULT';
  operation: string;
  status: 'completed' | 'failed' | 'cancelled';
  effectState: 'none' | 'applied' | 'cleared' | 'unknown';
  state?: VisualState | undefined;
  result?: unknown;
  code?: string | undefined;
}
export interface VisualCandidate {
  elementHandle: string;
  tag: string;
  text: string;
  bounds: { x: number; y: number; width: number; height: number };
  role: string | null;
}

export interface ExplicitVisualEntry {
  strategy: 'inspect' | 'edit';
  task: string;
}
/** Only direct prefix commands have a deterministic activation guarantee. */
export function parseExplicitVisualEntry(message: string): ExplicitVisualEntry | null {
  const match: RegExpMatchArray | null = message
    .trim()
    .match(
      /^(help me with a visual edit|use visual edit mode|use visual inspect mode)(?:(?:\s*[,.:\-–—]\s*|\s+)([\s\S]*))?$/i
    );
  if (!match) return null;
  return {
    strategy: match[1]?.toLowerCase() === 'use visual inspect mode' ? 'inspect' : 'edit',
    task: match[2]?.trim() ?? '',
  };
}

export const visualStateSchema: z.ZodType<VisualState> = z.object({
  renderGeneration: z.number().int().nonnegative(),
  inlineEditActive: z.boolean().optional(),
  nonViewportGeneration: z.number().int().nonnegative().optional(),
  sourceRevision: identifier.nullable(),
  route: z.string().min(1).max(2048),
  locationVersion: identifier.optional(),
  viewport: z.object({
    width: z.number().positive().max(VISUAL_LIMITS.maxDimension),
    height: z.number().positive().max(VISUAL_LIMITS.maxDimension),
    devicePixelRatio: z.number().positive().max(10),
  }),
  scroll: z.object({ x: coordinate, y: coordinate }),
});
export const visualResultSchema: z.ZodType<VisualResult> = z
  .intersection(
    identity,
    z.object({
      type: z.literal('VISUAL_EDIT_RESULT'),
      operation: z.string().min(1).max(64),
      status: z.enum(['completed', 'failed', 'cancelled']),
      effectState: z.enum(['none', 'applied', 'cleared', 'unknown']),
      state: visualStateSchema.optional(),
      result: z.unknown().optional(),
      code: z.string().min(1).max(80).optional(),
    })
  )
  .superRefine((result: VisualResult, ctx: z.RefinementCtx): void => {
    if (result.status === 'completed' && !result.state)
      ctx.addIssue({ code: 'custom', message: 'completed_requires_state' });
    if (
      result.status === 'completed' &&
      (result.operation === 'observe' || result.operation === 'verify')
    ) {
      const observationValid: boolean = z
        .object({
          observationId: identifier,
          screenshot: z
            .string()
            .max(Math.ceil(VISUAL_LIMITS.maxImageBytes / 3) * 4 + 32)
            .regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/),
          candidates: z
            .array(
              z.object({
                elementHandle: identifier,
                tag: z.string().max(100),
                text: z.string().max(200),
                role: z.string().max(100).nullable(),
                bounds: z.object({
                  x: z.number().finite(),
                  y: z.number().finite(),
                  width: coordinate,
                  height: coordinate,
                }),
              })
            )
            .max(VISUAL_LIMITS.maxCandidates),
        })
        .safeParse(result.result).success;
      if (!observationValid) ctx.addIssue({ code: 'custom', message: 'invalid_observation' });
      if (
        result.operation === 'verify' &&
        !z
          .object({
            targets: z
              .array(
                z.object({
                  selector: z.string().min(1).max(200),
                  ambiguous: z.boolean(),
                  missing: z.boolean(),
                  truncated: z.boolean(),
                  elements: z
                    .array(
                      z.object({
                        elementHandle: identifier,
                        bounds: z.object({
                          x: z.number().finite(),
                          y: z.number().finite(),
                          width: coordinate,
                          height: coordinate,
                        }),
                        styles: z.record(z.string(), z.string()),
                        hitTests: z
                          .array(
                            z.object({
                              x: z.number().finite(),
                              y: z.number().finite(),
                              hit: z.boolean(),
                            })
                          )
                          .max(9),
                      })
                    )
                    .max(VISUAL_LIMITS.maxTargets),
                })
              )
              .min(1)
              .max(VISUAL_LIMITS.maxTargets),
          })
          .safeParse(result.result).success
      )
        ctx.addIssue({ code: 'custom', message: 'invalid_verification' });
    }
  });

export interface VisualCapabilities {
  type: 'VISUAL_EDIT_CAPABILITIES';
  handshakeId: string;
  protocolVersion: 1;
  previewInstanceId: string;
  status: 'completed';
  sourceAcknowledgement: boolean;
  operations: string[];
  captureFormats: ('image/png' | 'image/jpeg')[];
  captureScopes?: VisualCaptureScope[] | undefined;
  viewControl?: boolean | undefined;
  viewportPermit?: boolean | undefined;
  captureFidelity: 'dom-reconstruction';
  viewportPresets: string[];
  limits: typeof VISUAL_LIMITS;
}
export const visualCapabilitiesSchema: z.ZodType<VisualCapabilities> = z.object({
  type: z.literal('VISUAL_EDIT_CAPABILITIES'),
  handshakeId: identifier,
  protocolVersion: z.literal(1),
  previewInstanceId: identifier,
  status: z.literal('completed'),
  sourceAcknowledgement: z.boolean(),
  operations: z.array(z.string().max(64)).max(20),
  captureFormats: z
    .array(z.enum(['image/png', 'image/jpeg']))
    .min(1)
    .max(2),
  captureScopes: z
    .array(z.enum([VISUAL_CAPTURE_SCOPE.viewport, VISUAL_CAPTURE_SCOPE.targets]))
    .max(2)
    .optional(),
  viewControl: z.boolean().optional(),
  viewportPermit: z.boolean().optional(),
  captureFidelity: z.literal('dom-reconstruction'),
  viewportPresets: z.array(z.string().max(64)).max(10),
  limits: z.object({
    // Older receivers advertise 8 MiB. Accept the handshake and clamp the effective client limit.
    maxImageBytes: z
      .number()
      .int()
      .positive()
      .max(8 * 1024 * 1024),
    maxDimension: z.number().int().positive().max(VISUAL_LIMITS.maxDimension),
    maxCandidates: z.number().int().positive().max(VISUAL_LIMITS.maxCandidates),
    maxTargets: z.number().int().positive().max(VISUAL_LIMITS.maxTargets),
    maxLabelLength: z.number().int().positive().max(VISUAL_LIMITS.maxLabelLength),
    maxOperations: z.number().int().positive().max(VISUAL_LIMITS.maxOperations),
    operationTimeoutMs: z.number().int().positive().max(VISUAL_LIMITS.operationTimeoutMs),
    leaseMs: z.number().int().positive().max(VISUAL_LIMITS.leaseMs),
  }),
});

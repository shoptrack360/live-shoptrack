import { isBuildablePagePath } from '../../source-mapper/src/page-path';
import { createFeaturePromptSubmission, type FeaturePromptSubmission } from './build-page-request';
import { getCurrentCycleId } from './cycle-state';
import { send } from './utils/eventBus';

/**
 * The site's unbuilt features, written by the planner. It lives under docs/,
 * which no source file imports, so it never enters a published bundle. The
 * preview dev server serves it to this module.
 */
export const FEATURE_PROMPTS_URL = '/docs/feature-prompts.json' as const;

export const MAX_FEATURE_NAME_LENGTH: number = 80;
export const MAX_FEATURE_PROMPT_LENGTH: number = 2000;

const CONTAINER_ID = 'airo-feature-prompt-dialog';
const BADGE_STYLE_ID = 'airo-feature-prompt-badge-styles';

export interface FeaturePrompt {
  route: string;
  name: string;
  prompt: string;
}

/** Route keys compare without a trailing slash, so `/book/` and `/book` are one feature. */
export function featureRouteKey(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Trimmed text within its limit, or null for a missing, empty or oversized value. */
function boundedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed: string = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function parseEntry(entry: unknown): FeaturePrompt | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const record: Record<string, unknown> = entry as Record<string, unknown>;
  const route: unknown = record.route;
  if (typeof route !== 'string' || route === '/' || !isBuildablePagePath(route)) return null;
  const name: string | null = boundedText(record.name, MAX_FEATURE_NAME_LENGTH);
  const prompt: string | null = boundedText(record.prompt, MAX_FEATURE_PROMPT_LENGTH);
  return name === null || prompt === null ? null : { route: featureRouteKey(route), name, prompt };
}

/**
 * The usable entries of the features file, keyed by route. An entry without a
 * page route, a name or a prompt is skipped; the first entry for a route wins.
 */
export function parseFeaturePrompts(value: unknown): Map<string, FeaturePrompt> {
  const features: Map<string, FeaturePrompt> = new Map();
  if (!Array.isArray(value)) return features;
  for (const entry of value) {
    const feature: FeaturePrompt | null = parseEntry(entry);
    if (feature !== null && !features.has(feature.route)) features.set(feature.route, feature);
  }
  return features;
}

function isJsonResponse(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').toLowerCase().includes('json');
}

/**
 * Reads the features file. A site without one has no feature prompts: the dev
 * server answers a missing file with its HTML page, so only a JSON response
 * counts. A file that is present but not valid JSON is reported, and the
 * links keep the default build-this-page offer.
 */
export async function loadFeaturePrompts(
  fetchFile: typeof fetch = fetch,
): Promise<Map<string, FeaturePrompt>> {
  try {
    const response: Response = await fetchFile(FEATURE_PROMPTS_URL, { cache: 'no-store' });
    if (!response.ok || !isJsonResponse(response)) return new Map();
    return parseFeaturePrompts(await response.json());
  } catch (cause: unknown) {
    send({
      type: 'error-platform-report',
      errorData: {
        name: 'FeaturePromptManifestLoadError',
        message: cause instanceof SyntaxError ? 'invalid-json' : 'request-failed',
        cycleId: getCurrentCycleId(),
      },
    });
    return new Map();
  }
}

// A small sparkle drawn in the link's own text colour, so it reads on any surface.
const BADGE_ICON: string =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z'/%3E%3C/svg%3E\")";

function routeSelectors(route: string): string[] {
  // A page route holds only letters, digits, `_`, `-` and `/`, so it needs no escaping.
  return [
    `a[href="${route}"]`,
    `a[href="${route}/"]`,
    `a[href^="${route}?"]`,
    `a[href^="${route}#"]`,
  ];
}

/** Marks every link to the given routes with a small icon. Empty when there are none. */
export function featureBadgeCss(routes: readonly string[]): string {
  if (routes.length === 0) return '';
  const selector: string = routes
    .flatMap((route: string): string[] => routeSelectors(route).map((link: string): string => `${link}::after`))
    .join(',\n');
  return `${selector} {
  content: '';
  display: inline-block;
  width: 0.75em;
  height: 0.75em;
  margin-inline-start: 0.35em;
  vertical-align: 0.1em;
  background-color: currentColor;
  opacity: 0.75;
  -webkit-mask: ${BADGE_ICON} center / contain no-repeat;
  mask: ${BADGE_ICON} center / contain no-repeat;
  pointer-events: none;
}`;
}

export interface FeaturePromptHost {
  setBadgedRoutes(routes: readonly string[]): void;
  open(feature: FeaturePrompt): void;
  dispose(): void;
}

/**
 * Owns badges and per-route delivery state for one preview registration.
 * Closing removes the dialog; only disposal cancels pending reply listeners.
 */
export function createFeaturePromptHost(): FeaturePromptHost {
  const submissions = new Map<string, FeaturePromptSubmission>();
  const state: {
    generation: number;
    mounted: { root: import('react-dom/client').Root; container: HTMLDivElement } | null;
  } = { generation: 0, mounted: null };

  function unmount(): void {
    const dialog = state.mounted;
    if (dialog === null) return;
    state.mounted = null;
    dialog.root.unmount();
    dialog.container.remove();
  }

  function setBadgedRoutes(routes: readonly string[]): void {
    const css: string = featureBadgeCss(routes);
    const existing: HTMLElement | null = document.getElementById(BADGE_STYLE_ID);
    if (css === '') {
      existing?.remove();
      return;
    }
    const style: HTMLElement = existing ?? document.head.appendChild(document.createElement('style'));
    style.id = BADGE_STYLE_ID;
    if (style.textContent !== css) style.textContent = css;
  }

  function open(feature: FeaturePrompt): void {
    state.generation += 1;
    const requestGeneration: number = state.generation;
    Promise.all([
      import('react'),
      import('react-dom/client'),
      import('./FeaturePromptDialog'),
    ]).then(([React, ReactDOM, DialogModule]) => {
      if (requestGeneration !== state.generation) return;
      unmount();
      const container: HTMLDivElement = document.createElement('div');
      container.id = CONTAINER_ID;
      document.body.appendChild(container);
      const root: import('react-dom/client').Root = ReactDOM.createRoot(container);
      const route = featureRouteKey(feature.route);
      const submission = submissions.get(route) ?? createFeaturePromptSubmission();
      submissions.set(route, submission);
      root.render(
        React.createElement(DialogModule.default, {
          route: feature.route,
          featureName: feature.name,
          prompt: feature.prompt,
          submission,
          onDismiss: unmount,
        }),
      );
      state.mounted = { root, container };
    }).catch((error: unknown) => {
      if (requestGeneration !== state.generation) return;
      setTimeout((): void => { throw error; }, 0);
    });
  }

  function dispose(): void {
    state.generation += 1;
    unmount();
    submissions.forEach((submission): void => submission.dispose());
    submissions.clear();
    document.getElementById(BADGE_STYLE_ID)?.remove();
  }

  return { setBadgedRoutes, open, dispose };
}

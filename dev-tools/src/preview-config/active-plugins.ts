import type { ConfigEnv, Plugin, UserConfig } from 'vite';

/**
 * Minimal logger surface this module needs — compatible with Vite's own
 * `Logger`. The wrapper passes the logger `resolvePreviewLogger` builds from
 * the customer's own `vite.config`, which may be the customer's own
 * `customLogger` unchanged, not always a bare `createLogger()`.
 */
export interface PreviewConfigLogger {
  warn(msg: string): void;
}

/**
 * Built-in JS `Error` subclass names safe to log verbatim: a fixed,
 * code-defined set a customer cannot rename or extend arbitrarily. Mirrors
 * the allowlist pattern `isSafeErrorName` uses in
 * `packages/ai-lib/src/core/agent-factory-helpers.ts`, duplicated locally
 * (not imported) because this template ships into customer repositories and
 * cannot depend on an internal-only package. `err.constructor.name` itself
 * is NOT safe to log directly: a customer can define their own `Error`
 * subclass with any name they choose (`class ContactMeAtPerson... extends
 * Error {}`), same hazard as `err.message`/`err.stack`.
 */
const SAFE_ERROR_CLASS_NAMES: ReadonlySet<string> = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'EvalError',
  'URIError',
  'AggregateError',
]);

/**
 * `err.constructor.name` when it is one of `SAFE_ERROR_CLASS_NAMES`,
 * otherwise the fixed fallback `'Error'` — never the customer-definable
 * name unchecked. Exported for `vite.preview.config.mjs`'s own rejection
 * handler, which has the same customer-controlled-error hazard as this
 * module's apply()-threw path and should report a failure the same way.
 */
export function safeErrorClassName(err: unknown): string {
  if (!(err instanceof Error)) {
    return typeof err;
  }
  const name: string = err.constructor.name;
  return SAFE_ERROR_CLASS_NAMES.has(name) ? name : 'Error';
}

/**
 * Mirrors how Vite itself resolves `plugins` well enough to tell whether a
 * platform plugin (dev tools, the HMR gate) is already registered and active
 * for `serve`, so the preview launch wrapper's fixed-point search can avoid
 * adding a duplicate on the fixed point it finds — not a guarantee the
 * wrapper never adds one: that search follows one path through a small
 * decision space and can fall back to including every candidate when no
 * fixed point is reachable from its starting decision (see
 * vite.preview.config.mjs's own comment on that search).
 *
 * Vite resolves `plugins` by awaiting every thenable entry (`asyncFlatten`,
 * not just `instanceof Promise`), flattening nested arrays, dropping falsy
 * entries, and filtering with (in Vite's own order): any falsy `apply`
 * (`undefined`, `false`, `null`, `''`, `0`, not only `undefined`) counts as
 * active; a function `apply` is called as `apply({ ...config, mode },
 * configEnv)` with the full `ConfigEnv` shape and kept on any truthy return,
 * not only `=== true` (Vite's filter is synchronous: an `apply` that itself
 * returns a Promise is always truthy and so is always kept); anything else
 * (a truthy non-function, i.e. a string) counts as active only when it
 * equals the command (`'serve'` here) — before building its final plugin
 * list. `mode` falls through on any falsy value (`||`, not `??`, matching
 * Vite's own `config.mode || mode` — an empty-string `config.mode` falls
 * through too), so the customer's own top-level `mode` wins over the mode
 * this helper was called with. This does not model Vite's full
 * `inlineConfig.mode || config.mode || mode` precedence: the wrapper passes
 * its own `env.mode`, which may already have an explicit CLI `--mode`
 * folded into it, and this helper cannot tell that apart from an unset
 * default — so here, unlike real Vite, a customer `config.mode` can
 * outrank an explicit CLI `--mode`. The `--mode` gap above is reachable only
 * through the marker-gated `marked_single_vite_invocation` launch rule in
 * dev-supervisor's `internal/previewlaunch`; the wrapper itself runs on
 * every injected preview start today (dev-supervisor/docs/preview-launch-
 * selection.md's `supported_dev_script` rule injects with no marker, and
 * `preview-launch.json` lists `vite` by default).
 *
 * This mirrors that resolution against the *unresolved* customer config —
 * before Vite itself has run — so it must tolerate the same shapes Vite
 * tolerates: plain plugins, `Promise.resolve([plugin])`, nested arrays, and
 * falsy siblings. It also means each `apply` function here sees the config
 * object the caller passes for the current decision under test (see
 * vite.preview.config.mjs's fixed-point search), not the config real Vite
 * would pass by this point — merged with whatever an earlier plugin's own
 * `config()` hook already contributed — so an `apply` that reads a field
 * only a `config()` hook adds will not see it here.
 *
 * When a plugin's `apply` function throws, the plugin is NOT counted as
 * active: a duplicate platform plugin is a safer failure than a missing HMR
 * gate, which breaks Edit mode.
 */
export async function activeServePluginNames(
  plugins: unknown,
  config: UserConfig,
  mode: string,
  logger: PreviewConfigLogger
): Promise<Set<string>> {
  const names: Set<string> = new Set<string>();
  const effectiveMode: string = config.mode || mode;
  const env: ConfigEnv = { command: 'serve', mode: effectiveMode, isSsrBuild: false, isPreview: false };

  function isThenable(value: unknown): value is PromiseLike<unknown> {
    return (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as { then?: unknown }).then === 'function'
    );
  }

  // A customer's `plugins` array can contain anything the customer wrote,
  // not only real Vite Plugin objects — so this checks shape before the
  // value is treated as one, rather than asserting it with `as Plugin`
  // first and checking afterward.
  function isNamedPlugin(value: unknown): value is Plugin {
    return (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as { name?: unknown }).name === 'string'
    );
  }

  async function collect(entry: unknown): Promise<void> {
    if (!entry) {
      return;
    }
    const resolved: unknown = isThenable(entry) ? await entry : entry;
    if (!resolved) {
      return;
    }
    if (Array.isArray(resolved)) {
      // Promise.all, matching Vite's own asyncFlatten: attaches a handler to
      // every entry up front, so one entry rejecting while an earlier one is
      // still pending can't become a fatal unhandledRejection, and a
      // rejection on an earlier entry can't leave a later one unhandled.
      const items: readonly unknown[] = resolved;
      await Promise.all(items.map((item: unknown): Promise<void> => collect(item)));
      return;
    }
    if (!isNamedPlugin(resolved)) {
      return;
    }
    if (isActiveForServe(resolved)) {
      names.add(resolved.name);
    }
  }

  function isActiveForServe(plugin: Plugin): boolean {
    const apply: Plugin['apply'] = plugin.apply;
    if (!apply) {
      return true;
    }
    if (typeof apply === 'function') {
      try {
        return Boolean(apply({ ...config, mode: effectiveMode }, env));
      } catch (err) {
        // Not counted as active: a duplicate platform plugin is a safer
        // failure than a missing HMR gate, which breaks Edit mode. Vite's
        // own config resolution calls this same apply() again later
        // against the final merged config this wrapper returns, which can
        // differ from the config passed to this call (see this module's
        // own top comment on the fixed-point search), so it may or may not
        // throw there too. If it doesn't (and the customer's logLevel lets
        // this warning through), this is the only trace of why a
        // duplicate was added.
        //
        // Never includes plugin.name, err.message, err.stack or String(err):
        // a customer plugin's own `name` field is free text the plugin's
        // author (or the customer, for an inline plugin object) chose and
        // can set to anything, including an email address; a thrown Error's
        // message/stack is a closure over the customer's own config and can
        // quote whatever they wrote there; and a customer can define their
        // own Error subclass with any constructor name they choose (`class
        // ContactMeAtX extends Error {}`). All four are customer-authored
        // text by construction, which docs/privacy/pii.md treats as PII.
        // `safeErrorClassName` is the only field here checked against a
        // fixed, code-defined allowlist before logging — matching the
        // `isSafeErrorName` pattern this repo already uses in
        // packages/ai-lib/src/core/agent-factory-helpers.ts (duplicated
        // locally; this template can't depend on that internal package).
        logger.warn(`preview_config.plugin_apply.failed: a customer plugin's apply() threw ${safeErrorClassName(err)}`);
        return false;
      }
    }
    return apply === 'serve';
  }

  await collect(plugins);
  return names;
}

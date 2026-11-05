// Platform-owned Vite config for the preview dev server.
//
// dev-supervisor passes this file as the preview dev server's `--config`
// target when `internal/previewlaunch` selects injection for a project —
// launching `npm run dev -- --config dev-tools/vite.preview.config.mjs`
// instead of the customer's own `npm run dev` directly, for projects whose
// launch conditions it has verified. See
// dev-supervisor/docs/preview-launch-selection.md for the exact rules.
// This file loads the customer's own `vite.config`, adds the platform
// plugins the preview dev server needs — the HMR gate, dev tools and render
// receipts — only when the customer config does not already register them,
// and hands Vite
// the customer config file (and its import dependencies) to watch for
// restarts. The customer's `vite.config` is read here but never modified on
// disk; nothing in this file writes anything.
//
// Serve only. Publish runs the customer's own `vite build` unchanged — this
// wrapper is never passed as `--config` on that path.
//
// `vite` is a plain ESM import on purpose, the same resolution
// `config-dependencies.ts` already uses: Vite's own config bundler resolves
// it the way Node would, walking up from dev-tools/ to the app root's
// node_modules (it has none under dev-tools/node_modules — vite is only a
// peerDependency there). `require('vite')` instead loads Vite's deprecated
// CJS entry, which prints a deprecation warning to stderr on every preview
// dev-server start — exactly the output a self-repair agent reads. A plain
// import also means this file and config-dependencies.ts share one Vite
// entry point instead of two.
import { loadConfigFromFile, mergeConfig } from 'vite';

import { devToolsPlugin, renderReceiptPlugin } from './src/vite-plugin.ts';
import { hmrGatePlugin } from './src/vite-hmr-gate-plugin.ts';
import { activeServePluginNames, safeErrorClassName } from './src/preview-config/active-plugins.ts';
import { configDependenciesPlugin } from './src/preview-config/config-dependencies.ts';
import { resolvePreviewLogger } from './src/preview-config/resolve-logger.ts';

/** @type {string} */
const root = process.cwd();

/**
 * @param {import('vite').ConfigEnv} env
 * @returns {Promise<import('vite').UserConfig>}
 */
export default async function previewConfig(env) {
  // Errors propagate without being caught or wrapped here. Vite's own
  // loadConfigFromFile still logs and rethrows "failed to load config from
  // <path>" for the customer's file, same as plain `vite` — but because this
  // wrapper is itself loaded via --config, Vite logs that same message a
  // second time naming dev-tools/vite.preview.config.mjs, a platform file
  // the customer never edits. An agent reading preview output during
  // self-repair should treat that second line as pointing at the customer's
  // own vite.config, not at this file. This load necessarily happens
  // before the customer's own logLevel/customLogger (below) are known, so
  // it uses Vite's defaults — unlike plain `vite`'s own bootstrap, which
  // would already have the inline CLI logLevel/customLogger at this point;
  // this wrapper's exported function receives only `env` (ConfigEnv), never
  // that inline config.
  /** @type {{ path: string, config: import('vite').UserConfig, dependencies: string[] } | null} */
  const loaded = await loadConfigFromFile(env, undefined, root);
  /** @type {import('vite').UserConfig} */
  const customer = loaded?.config ?? {};
  /** @type {import('vite').Logger} */
  const logger = resolvePreviewLogger(customer);

  if (!loaded) {
    // v8 projects always ship a vite.config.ts; a missing one here means an
    // agent deleted or renamed it, which nothing else in preview output
    // says directly — loadConfigFromFile itself only logs this at debug
    // level. The wrapper still falls back to {} and continues, matching
    // plain `vite`'s own behavior for a missing config.
    logger.warn('preview_config.customer_config.missing: no vite.config found; continuing with {}');
  }

  // Computed unconditionally (not only for serve) because the search below
  // includes depsPlugin in the config under test on every round, and the
  // final return always includes it too.
  /** @type {string[]} */
  const dependencies = loaded ? [loaded.path, ...loaded.dependencies] : [];
  /** @type {import('vite').Plugin} */
  const depsPlugin = configDependenciesPlugin(dependencies);

  /** @type {import('vite').Plugin[]} */
  const platform = [];
  if (env.command === 'serve') {
    /** @type {import('vite').Plugin} */
    const hmrGate = hmrGatePlugin();
    /** @type {import('vite').Plugin} */
    const devTools = devToolsPlugin();
    /** @type {import('vite').Plugin} */
    const renderReceipts = renderReceiptPlugin();

    /**
     * Resolves which of `candidatePlugins` Vite would treat as active for
     * serve, given `config`, wrapping a rejection the same way regardless of
     * which round calls it.
     *
     * @param {unknown} candidatePlugins
     * @param {import('vite').UserConfig} config
     * @returns {Promise<Set<string>>}
     */
    async function resolveActive(candidatePlugins, config) {
      return activeServePluginNames(candidatePlugins, config, env.mode, logger).catch(
        /** @param {unknown} err */ (err) => {
          // Distinct from the loadConfigFromFile comment above: this
          // rejection comes from awaiting one of the customer's own plugin
          // entries (an async plugin factory, or a thenable in the plugins
          // array) or another failure inside the dedupe check — e.g. a
          // customer customLogger.warn that itself throws — not from loading
          // the config file. Vite still reports it as "failed to load config
          // from .../vite.preview.config.mjs" — naming this platform file —
          // exactly as it would for a loadConfigFromFile failure, so without
          // this rethrow a self-repair agent reading that message has no way
          // to tell the two apart. Plain `vite` would hit the same rejection
          // inside its own resolveConfig, without naming any config file.
          //
          // The error class is folded into the message itself, not left
          // only on `cause`: Vite's own error printing (loadConfigFromFile's
          // logger.error, and the CLI's `error when starting dev server:
          // ${e.stack}`) never reads `cause`, only `message`/`stack` — so a
          // cause-only detail would never reach preview output, exactly the
          // signal a self-repair agent needs to act on. Never err.message,
          // err.stack or String(err): this rejection can come from a
          // customer's own async plugin factory, a thenable in their
          // `plugins` array, or their own `customLogger.warn` throwing — all
          // closures over the customer's own config, so any of the three
          // can quote customer-authored text (docs/privacy/pii.md). Only
          // the error's class name is logged, and only after checking it
          // against active-plugins.ts's SAFE_ERROR_CLASS_NAMES allowlist
          // (via the shared safeErrorClassName helper) — a customer can
          // define their own Error subclass with any name they choose, so
          // even the class name is not safe to log unchecked.
          /** @type {Error & { cause?: unknown }} */
          const resolveFailedError = new Error(
            'preview_config.customer_plugins.resolve_failed: failed while resolving customer plugins: ' +
              safeErrorClassName(err)
          );
          resolveFailedError.cause = err;
          throw resolveFailedError;
        }
      );
    }

    // Appended, matching the order app-templates/v8/vite.config.ts registers
    // them in: the gate, dev tools, then render receipts. Vite re-sorts the
    // final plugin list by `enforce` regardless, so this order is cosmetic.
    /** @type {import('vite').Plugin[]} */
    const candidates = [hmrGate, devTools, renderReceipts];

    /**
     * A `decided` set of platform plugin names as a canonical string key —
     * `1` or `0` per candidate, in `candidates` order — so two `Set`
     * instances with the same members compare equal via plain string
     * equality, which `Set`/`Map` cannot do for `Set` values directly.
     *
     * @param {ReadonlySet<string>} namesDecided
     * @returns {string}
     */
    function decisionKey(namesDecided) {
      return candidates.map((plugin) => (namesDecided.has(plugin.name) ? '1' : '0')).join('');
    }

    // Fixed-point search over which platform plugins to add, because a
    // customer apply() can read the final plugin array's shape (e.g. its
    // length), and that array's shape is exactly what this decision
    // controls. Vite's own plugin filter (resolveConfig's filterPlugin)
    // calls every plugin's apply() — including the customer's — against the
    // final merged config this wrapper is about to return, not against
    // customer.plugins alone. A single round against the raw customer config
    // can therefore disagree with what Vite itself decides once this
    // wrapper's own plugins are actually appended, in either direction:
    //   - a customer apply() that reads as active against the shorter raw
    //     array, but not against the longer final one, leaves neither copy
    //     installed (a missing HMR gate breaks Edit mode);
    //   - the mirror case — inactive against the raw array, but active
    //     against the final one — leaves two copies installed (both
    //     registering the same websocket handlers).
    //
    // Starting from "add all candidates" and re-deciding against the array
    // that choice implies converges on a fixed point reachable from that
    // starting decision, when one is reachable: the set of platform
    // plugins whose presence is self-consistent with what Vite's own
    // filter would keep, given exactly that set. This is not a complete
    // search of the decision space — it follows one path from "include
    // all candidates," not every possible path, so a fixed point that path
    // never visits (e.g. "hmr-gate only" when that path only ever alternates
    // between "all" and "none") falls back to including every
    // candidate even though trying a different starting point would have
    // found it. A customer apply() that keeps toggling as the array grows
    // can also cycle with no fixed point reachable from any starting
    // decision at all. This loop tracks every decision already tried on
    // this path, in `seenKeys`, and stops as soon as a repeat
    // appears on it, fixed point or not: with exactly `candidates.length`
    // platform plugins there are only `2 ** candidates.length` possible
    // decisions (each plugin either included or not), so by the pigeonhole
    // principle, this one path cannot produce more than that many
    // decisions before repeating one — there is no more of *this path*
    // left to search. On a true fixed point (`next` equals the decision
    // that produced it), that decision is kept. On any other repeat — a
    // cycle on this path with no fixed point on it — the search falls back
    // to including every candidate rather than trust whichever partial
    // answer the last round produced: a duplicate plugin is a safer
    // failure than a missing HMR gate, matching active-plugins.ts's own
    // stated rule for the unrelated apply()-throws case. The fallback is
    // therefore reachable even when a fixed point exists elsewhere in the
    // decision space — the failure mode it trades for is always a safe
    // duplicate, never a missing gate.
    /** @type {Set<string>} */
    const allIncluded = new Set(candidates.map((plugin) => plugin.name));
    /** @type {Set<string>} */
    const seenKeys = new Set([decisionKey(allIncluded)]);
    /** @type {Set<string>} */
    let decided = allIncluded;
    /** @type {boolean} */
    let converged = false;
    /** @type {number} */
    const maxDecisions = 2 ** candidates.length;
    for (let round = 0; round <= maxDecisions; round += 1) {
      /** @type {Set<string>} */
      const currentDecided = decided;
      /** @type {import('vite').Plugin[]} */
      const included = candidates.filter((plugin) => currentDecided.has(plugin.name));
      /** @type {import('vite').UserConfig} */
      const configUnderDecided = mergeConfig(customer, { plugins: [...included, depsPlugin] });
      /** @type {Set<string>} */
      const activeUnderDecided = await resolveActive(customer.plugins, configUnderDecided);
      /** @type {Set<string>} */
      const next = new Set(
        candidates.filter((plugin) => !activeUnderDecided.has(plugin.name)).map((plugin) => plugin.name)
      );
      /** @type {string} */
      const nextKey = decisionKey(next);
      if (nextKey === decisionKey(currentDecided)) {
        decided = next;
        converged = true;
        break;
      }
      if (seenKeys.has(nextKey)) {
        // A repeat that is not itself a fixed point: a longer cycle, with
        // no fixed point reachable from the starting decision.
        break;
      }
      seenKeys.add(nextKey);
      decided = next;
    }
    /** @type {Set<string>} */
    const finalDecided = converged ? decided : allIncluded;

    platform.push(...candidates.filter((plugin) => finalDecided.has(plugin.name)));

    /** @type {boolean} */
    const hmrGateInjected = platform.includes(hmrGate);
    /** @type {boolean} */
    const devToolsInjected = platform.includes(devTools);
    /** @type {boolean} */
    const renderReceiptsInjected = platform.includes(renderReceipts);
    // The only signal, in preview output, of which plugins this wrapper
    // actually added versus found already active — without it, a false
    // duplicate and a false negative (a missing HMR gate, which breaks
    // Edit mode) look identical from outside. decision=fallback also
    // distinguishes the !converged case above from a clean injection: both
    // log identical plugin values (every candidate gets
    // injected), but only the fallback risks a duplicate (the search found
    // no fixed point on its one path and gave up, not that Vite's own
    // filter actually left all candidates inactive).
    logger.info(
      `preview_config.plugins.resolved: hmr_gate=${hmrGateInjected ? 'injected' : 'skipped'} ` +
        `dev_tools=${devToolsInjected ? 'injected' : 'skipped'} ` +
        `render_receipts=${renderReceiptsInjected ? 'injected' : 'skipped'} ` +
        `decision=${converged ? 'fixed_point' : 'fallback'}`
    );
  }

  return mergeConfig(customer, {
    plugins: [...platform, depsPlugin],
  });
}

import { createLogger, type Logger, type UserConfig } from 'vite';

/**
 * Builds the logger the preview launch wrapper uses, from the
 * `logLevel`/`customLogger` set in the customer's own `vite.config` instead
 * of a fixed default — so every `preview_config.*` line (the
 * `plugin_apply.failed` and `customer_config.missing` warnings, and the
 * `plugins.resolved` info line) is silenced or rerouted the same way the
 * customer's own Vite logs are, rather than always printing regardless of
 * what they configured. A customer `logLevel` of `'warn'` or stricter hides
 * `plugins.resolved`, since it logs at `info`. A CLI `--logLevel` does not
 * reach this logger: that flag lands in Vite's inline config, but this
 * wrapper's exported function receives only `ConfigEnv`, never the inline
 * config a CLI invocation carries — see the wrapper's own `loadConfigFromFile`
 * call for the same gap.
 *
 * Pulled out of the wrapper (a `.mjs` config file real Vite dynamically
 * bundles and imports) into its own `.ts` module so the logger choice can
 * be unit-tested directly.
 */
export function resolvePreviewLogger(customer: UserConfig): Logger {
  return createLogger(customer.logLevel, { customLogger: customer.customLogger });
}

/**
 * featureFlags.ts
 * Central place to read feature-flag secrets.
 * All values default to TRUE (enabled) when the secret is absent or unrecognised.
 */
import { getSecret } from '#airo/secrets';

function parseBool(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw === null || raw.trim() === '') return defaultValue;
  return raw.trim().toLowerCase() !== 'false';
}

export function isWoTemplateEnabled(): boolean {
  return parseBool(getSecret('WO_TEMPLATE_ENABLED'), true);
}

/**
 * GCP-compatible secrets adapter.
 * Reads secrets from environment variables instead of the Airo platform.
 * Drop-in replacement for #airo/secrets when running on Cloud Run.
 */

export function getSecret(name: string): string | undefined {
  // eslint-disable-next-line security/detect-object-injection
  return process.env[name];
}

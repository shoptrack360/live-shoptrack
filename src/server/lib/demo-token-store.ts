/**
 * demo-token-store.ts
 *
 * In-memory store for single-use demo visitor tokens.
 * Shared across all demo API handlers via module singleton.
 *
 * Each entry: { expiresAt: number (ms epoch), used: boolean }
 */

export interface DemoTokenEntry {
  expiresAt: number;
  used: boolean;
}

export const demoTokenStore = new Map<string, DemoTokenEntry>();

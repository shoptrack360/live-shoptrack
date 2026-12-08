/* global MessageEvent */
import { generateUniqueId } from "./crypto-utils";

interface CorrelatedEditListenerOptions {
  successType: string;
  failureType: string;
  timeoutWarning: string;
  timeoutMs: number;
  handler: (event: MessageEvent) => void;
  onTimeout?: (event: { commitId: string }) => void;
  /** Reuse an id minted before the outgoing message is known to need a
   *  listener (e.g. a save that may fall through to an untracked path).
   *  Omit to mint a new one, as every existing caller does. */
  commitId?: string;
  /** When a message of this type arrives with matching commitId, the listener
   *  switches to uncorrelated mode (matches success/failure without commitId)
   *  and extends the timeout to `delegatedTimeoutMs`. */
  delegatedType?: string;
  delegatedTimeoutMs?: number;
}

export function addCorrelatedEditListener({
  successType,
  failureType,
  timeoutWarning,
  timeoutMs,
  handler,
  onTimeout,
  commitId: providedCommitId,
  delegatedType,
  delegatedTimeoutMs,
}: CorrelatedEditListenerOptions): string {
  const commitId: string = providedCommitId ?? generateUniqueId();
  let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
  let delegated: boolean = false;

  const resetTimeout = (ms: number): void => {
    if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
    timeoutId = globalThis.setTimeout(() => {
      window.removeEventListener("message", handleResult);
      console.warn(timeoutWarning, { commitId, delegated });
      onTimeout?.({ commitId });
    }, ms);
  };

  const handleResult = (event: MessageEvent): void => {
    if (event.source !== window.parent) return;
    const eventType: unknown = event.data?.type;
    const eventCommit: unknown = event.data?.commitId;

    if (
      !delegated &&
      delegatedType &&
      eventType === delegatedType &&
      eventCommit === commitId
    ) {
      delegated = true;
      resetTimeout(delegatedTimeoutMs ?? timeoutMs);
      return;
    }

    if (!delegated && eventCommit !== commitId) return;
    // After delegation, match only messages without commitId —
    // messages with a commitId belong to another correlated listener
    if (delegated && eventCommit != null) return;
    if (eventType !== successType && eventType !== failureType) return;

    if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
    window.removeEventListener("message", handleResult);
    handler(event);
  };

  window.addEventListener("message", handleResult);
  resetTimeout(timeoutMs);

  return commitId;
}

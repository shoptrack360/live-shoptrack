import { t } from "./translations";

/**
 * Why the Builder refused media editing, mirroring `MediaEditLockReason` in
 * `app/src/app/[market]/develop/components/types.ts`. Carried by `MEDIA_EDIT_LOCKED`.
 */
export enum MediaEditLockReason {
  PROCESSING = "processing",
  AWAITING_ANSWER = "awaiting-answer",
  INITIAL_BUILD = "initial-build",
}

export type MediaEditLock =
  | { readonly locked: false }
  | { readonly locked: true; readonly reason?: MediaEditLockReason };

export const MEDIA_EDIT_UNLOCKED: MediaEditLock = Object.freeze({ locked: false });

const RECOGNIZED_REASONS: readonly MediaEditLockReason[] = Object.values(MediaEditLockReason);

/**
 * Tooltip for disabled Replace/Modify. PROCESSING means a change is in flight.
 * AWAITING_ANSWER means Airo waits for an answer in chat. INITIAL_BUILD means the
 * first build is not recorded complete. An absent reason gets the generic text.
 */
export function mediaEditLockedTitle(reason: MediaEditLockReason | undefined): string {
  switch (reason) {
    case MediaEditLockReason.AWAITING_ANSWER:
      return t("devtools_media_edit_locked_awaiting_answer_title", "Answer Airo's question in the chat to continue");
    case MediaEditLockReason.INITIAL_BUILD:
      return t("devtools_media_edit_locked_initial_build_title", "Available when Airo finishes building your project");
    case MediaEditLockReason.PROCESSING:
    case undefined:
      return t("devtools_media_edit_locked_title", "Available when Airo finishes the current change");
    default:
      reason satisfies never;
      return t("devtools_media_edit_locked_title", "Available when Airo finishes the current change");
  }
}

/** Returns unlocked unless `locked` is exactly true. Drops a reason this image does not recognize. */
export function parseMediaEditLock(data: unknown): MediaEditLock {
  if (typeof data !== "object" || data === null) return MEDIA_EDIT_UNLOCKED;

  const payload: Record<string, unknown> = data as Record<string, unknown>;
  if (payload.locked !== true) return MEDIA_EDIT_UNLOCKED;

  const reason: MediaEditLockReason | undefined = RECOGNIZED_REASONS.find(
    (candidate: MediaEditLockReason): boolean => candidate === payload.reason,
  );
  return { locked: true, reason };
}

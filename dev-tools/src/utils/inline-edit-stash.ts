// Stub retained for rsync-managed template safety (AIROBUILD-7781).
//
// Stash/restore across reloads was removed: it resurrected discarded edits after
// Escape/Cmd+R. Reloads are deferred instead (hmr-gate-relay, hmr-catchup-reload,
// PreviewPane deferredPreviewRefresh). This file stays so customer apps that
// still import it during a template skew do not fail with "Could not resolve".
//
// TODO(AIROBUILD-7781): delete this stub once no synced customer app still
// imports inline-edit-stash — i.e. after the dev-tools template that dropped the
// import has rolled out to every project. Grep the shipped templates for the
// import before removing; dropping it while an older app still imports it would
// reintroduce the "Could not resolve" build break this stub exists to prevent.

export interface InlineEditSnapshot {
  selector: string;
  pathname: string;
  originalText: string;
  typedText: string;
  savedAt: number;
}

export type SnapshotRead =
  | { status: "ok"; snapshot: InlineEditSnapshot }
  | { status: "empty" }
  | { status: "stale" }
  | { status: "malformed" }
  | { status: "unavailable"; error: unknown };

export function buildInlineEditSnapshot(_params: {
  selector: string;
  pathname: string;
  originalText: string | null;
  typedText: string;
  now?: number;
}): InlineEditSnapshot | null {
  return null;
}

export function saveInlineEditSnapshot(
  _snapshot: InlineEditSnapshot,
  _storage?: Storage,
): boolean {
  return false;
}

export function readInlineEditSnapshot(
  _now?: number,
  _storage?: Storage,
): SnapshotRead {
  return { status: "empty" };
}

export function clearInlineEditSnapshot(_storage?: Storage): boolean {
  return true;
}

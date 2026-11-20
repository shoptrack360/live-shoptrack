// Shared in-iframe signal: is an inline text-edit session currently open?
//
// The editing layer (useTextEditing) owns the session; error-client (gate
// deferral / safety-timer catchup) and the parent builder (preview refresh)
// need to know about it so a reload never silently discards an in-progress
// edit (AIROBUILD-7781). These modules do not share a React tree, so this tiny
// observable bridges them inside the preview iframe.
//
// "Active" means a contentEditable/Lexical session is open on an element, or a
// save is still in flight. We treat any open/saving session as protect-worthy
// — a reload would drop it whether or not the text has diverged yet — rather
// than tracking live dirtiness, which is both racy and unnecessary for the
// deferral decision.
//
// Policy: Edit mode is ALLOWED during agent runs. Reloads that would discard an
// open edit are deferred until the session settles (commit/cancel/save ack).

type Listener = (active: boolean) => void;

let active = false;
let viewportLocked = false;
const listeners = new Set<Listener>();

/** Report whether an inline-edit session is open. No-ops when unchanged. */
export function setInlineEditActive(next: boolean): void {
  if (next === active) return;
  active = next;
  for (const listener of listeners) listener(active);
}

/** Current session state. */
export function isInlineEditActive(): boolean {
  return active;
}

/** A viewport write and the opening of an inline editor must not overlap. */
export function tryLockInlineEditForViewport(): (() => void) | undefined {
  if (active || viewportLocked) return;
  viewportLocked = true;
  return () => {
    viewportLocked = false;
  };
}

export function isInlineEditLockedForViewport(): boolean {
  return viewportLocked;
}

/** Subscribe to session-state changes. Returns an unsubscribe function. */
export function onInlineEditActiveChange(listener: Listener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

/** Reset module state. Test-only. */
export function resetInlineEditActivityForTest(): void {
  active = false;
  viewportLocked = false;
  listeners.clear();
}

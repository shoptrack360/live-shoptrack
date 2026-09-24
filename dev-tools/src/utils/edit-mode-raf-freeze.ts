import { getRafGate, type RafGate } from "./raf-gate";

export function freezeRafAnimations(): void {
  const gate: RafGate | undefined = getRafGate();
  if (gate === undefined) return;
  gate.frozen = true;
}

export function unfreezeRafAnimations(): void {
  const gate: RafGate | undefined = getRafGate();
  if (gate === undefined) return;
  gate.unfreeze();
}

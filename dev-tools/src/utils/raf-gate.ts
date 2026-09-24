export type RafGate = {
  frozen: boolean;
  unfreeze: () => void;
  nativeRequestAnimationFrame: typeof window.requestAnimationFrame;
  nativeCancelAnimationFrame: typeof window.cancelAnimationFrame;
};

declare global {
  interface Window {
    __airoRafGate?: RafGate;
  }
}

export function getRafGate(): RafGate | undefined {
  return window.__airoRafGate;
}

export function nativeRequestAnimationFrame(callback: FrameRequestCallback): number {
  const gate: RafGate | undefined = getRafGate();
  if (gate) return gate.nativeRequestAnimationFrame(callback);
  return window.requestAnimationFrame(callback);
}

export function nativeCancelAnimationFrame(handle: number): void {
  const gate: RafGate | undefined = getRafGate();
  if (gate) {
    gate.nativeCancelAnimationFrame(handle);
    return;
  }
  window.cancelAnimationFrame(handle);
}

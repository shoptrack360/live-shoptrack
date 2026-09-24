// Known gap: setInterval/setTimeout style mutation isn't covered here or by the rAF gate; edit-mode-timer-pause.ts separately pauses only timers whose delay looks like carousel autoplay (a guess based on timing, not real detection).

const STYLE_ID = "airo-edit-mode-frozen-styles";
const FROZEN_ATTR = "data-airo-edit-mode-frozen";

function injectFreezeStyles(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;

  // :has() also freezes ancestors — needed since a ticker's animation is on its track, an ancestor of the hovered item span.
  // animation-play-state: paused freezes exactly where the animation is; collapsing duration/iteration-count instead would end it early and, with no fill-mode set, snap it back to its un-animated base position.
  const style: HTMLStyleElement = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    [${FROZEN_ATTR}],
    [${FROZEN_ATTR}] *,
    [${FROZEN_ATTR}]::before,
    [${FROZEN_ATTR}] *::before,
    [${FROZEN_ATTR}]::after,
    [${FROZEN_ATTR}] *::after,
    :has([${FROZEN_ATTR}]) {
      animation-play-state: paused !important;
      transition-duration: 1ms !important;
      transition-delay: 0ms !important;
    }
    [${FROZEN_ATTR}] {
      scroll-behavior: auto !important;
    }
  `;
  document.head.appendChild(style);
}

type EffectWithTarget = AnimationEffect & { target: Element | null };

function hasTarget(effect: AnimationEffect | null): effect is EffectWithTarget {
  return effect !== null && "target" in effect;
}

// CSSTransition isn't excluded here: a transition-duration change never retimes one already in flight, so it needs the real pause() below, not the stylesheet rule.
function isNativeCssAnimation(animation: Animation): boolean {
  return "animationName" in animation;
}

function isInScopeRunningScriptAnimation(animation: Animation, scope: Element): boolean {
  if (isNativeCssAnimation(animation)) return false;
  if (!hasTarget(animation.effect)) return false;
  const target: Element | null = animation.effect.target;
  if (target === null || animation.playState !== "running") return false;
  // Either direction: target may be a descendant of scope, or an ancestor (e.g. ticker-track).
  return scope.contains(target) || target.contains(scope);
}

const pausedAnimations: Set<Animation> = new Set();
let active: boolean = false;
let frozenScopeEl: Element | null = null;

// Always pause, never finish(): finish() jumps a finite animation to its end and fires its completion handlers early; pause() does neither.
function sweepScriptAnimations(scope: Element): void {
  try {
    for (const animation of document.getAnimations()) {
      if (pausedAnimations.has(animation)) continue;
      if (!isInScopeRunningScriptAnimation(animation, scope)) continue;
      try {
        animation.pause();
        pausedAnimations.add(animation);
      } catch (err) {
        console.warn("[dev-tools] edit-mode-motion-freeze: failed to pause animation", err);
      }
    }
  } catch (err) {
    console.warn("[dev-tools] edit-mode-motion-freeze: failed to enumerate animations", err);
  }
}

function resumePausedAnimations(): void {
  for (const animation of pausedAnimations) {
    pausedAnimations.delete(animation);
    if (animation.playState !== "paused") continue;
    try {
      animation.play();
    } catch (err) {
      console.warn("[dev-tools] edit-mode-motion-freeze: failed to resume animation", err);
    }
  }
}

// Freezes only within `scope` + descendants; calling again with a different scope re-targets (hand-off), first resuming animations paused under the old scope.
export function freezeEditModeAnimations(scope: Element): void {
  if (active && frozenScopeEl === scope) return;
  if (active && frozenScopeEl !== null) {
    frozenScopeEl.removeAttribute(FROZEN_ATTR);
    resumePausedAnimations();
  }
  active = true;
  frozenScopeEl = scope;
  injectFreezeStyles();
  scope.setAttribute(FROZEN_ATTR, "");
  sweepScriptAnimations(scope);
}

export function unfreezeEditModeAnimations(): void {
  if (!active) return;
  active = false;
  frozenScopeEl?.removeAttribute(FROZEN_ATTR);
  frozenScopeEl = null;
  resumePausedAnimations();
}

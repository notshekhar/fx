/**
 * Plays a spec's `animate` block into its state store, one frame per
 * animation frame at most the spec's fps.
 *
 * Every value is a function of the time since the UI was first drawn
 * (packages/genui/src/animate.ts), and that start time is kept with the UI
 * (keptUi.ts): a UI scrolled out of view unmounts and stops costing anything,
 * and when it scrolls back it picks up where the clock is rather than
 * starting over. requestAnimationFrame already stops in a hidden window.
 */
import {
  animationSettled,
  animationValues,
  frameIntervalMs,
  type UiAnimation,
} from "@oren/genui/animate";
import type { StateStore } from "@json-render/core";
import { useEffect } from "react";

import type { KeptUi } from "./keptUi";

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function applyFrame(store: StateStore, animation: UiAnimation, elapsedMs: number): void {
  store.update(Object.fromEntries(animationValues(animation, elapsedMs)));
}

export function useUiMotion(ui: KeptUi, animation: UiAnimation | null): void {
  useEffect(() => {
    if (!animation) return;
    ui.startedAt ??= performance.now();
    const start = ui.startedAt;
    // Reduced motion: no movement, just where the motion ends up.
    if (prefersReducedMotion()) {
      applyFrame(ui.store, animation, Number.MAX_SAFE_INTEGER / 2);
      return;
    }
    const interval = frameIntervalMs(animation);
    let last = -Infinity;
    let raf = 0;
    const step = (now: number) => {
      const elapsed = now - start;
      if (now - last >= interval) {
        last = now;
        applyFrame(ui.store, animation, elapsed);
        if (animationSettled(animation, elapsed)) return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ui, animation]);
}

/**
 * The "still working" row at the end of a live turn.
 *
 * Delta's look: a breathing block in the agent colour, a light band sweeping
 * the label, and a rotating verb so a long turn still reads as alive.
 *
 * Everything moves in CSS (`oren-breath`, `loop-gen-*` in index.css); React
 * only swaps the verb every few seconds. Reduced motion stills all of it.
 */
import { useEffect, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";

/** Shown in turn when the row has no label of its own (a specific one, such as "Compacting", wins). */
const VERBS = [
  "Working",
  "Thinking",
  "Cooking",
  "Untangling",
  "Wiring",
  "Noodling",
  "Brewing",
  "Tinkering",
  "Spelunking",
] as const;
const VERB_INTERVAL_MS = 3200;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Delta's working mark: a small block in the agent colour that breathes on a
 * three-second cycle. Pure CSS (`oren-breath` in index.css), so a long turn
 * costs no renders; reduced motion leaves it still.
 */
export function BreathingBlock({ className }: { className?: string }) {
  return <span aria-hidden className={cn("oren-breath", className)} />;
}

function RotatingVerb() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % VERBS.length),
      VERB_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, []);
  // Keyed so each verb mounts fresh and plays the slide-in once.
  return (
    <span key={index} className="loop-gen-verb loop-gen-shimmer inline-block">
      {VERBS[index]}
    </span>
  );
}

export function GeneratingIndicator({
  label,
  elapsed,
}: {
  /** A specific activity ("Compacting"); without one the verb rotates. */
  label?: string | null | undefined;
  /** The live timer, rendered after the verb ("for 12s"). */
  elapsed?: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-live="off"
      className="flex items-center gap-2.5 pt-1.5 pb-0.5 pl-1 text-xs tabular-nums"
    >
      <BreathingBlock />
      {/* Each text run owns its shimmer: a light band clipped to glyphs only
          paints on the element that declares it, and the verb's slide-in
          transform would otherwise drop it out of a parent's. */}
      <span className="font-medium">
        {label ? <span className="loop-gen-shimmer">{label}</span> : <RotatingVerb />}
        <span className="loop-gen-shimmer">{elapsed ? <> for {elapsed}</> : "…"}</span>
      </span>
    </div>
  );
}

import { useCallback } from "react";
import { formatWorkingDurationLabel } from "../Sidebar.logic";
import { SelfTickingLabel } from "../SelfTickingLabel";

// Floats at the row's right edge, vertically centered, while the jump
// modifier is held. An overlay pill instead of an inline slot: the hint
// must neither displace the status/time label (holding ⌘ used to blank
// out "Working") nor shift any layout when it appears. pointer-events-none
// so it never swallows clicks meant for the settle/un-settle buttons it
// can overlap.
export function JumpHintBadge(props: { label: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-1.5 top-1/2 z-10 inline-flex h-5 -translate-y-1/2 items-center rounded-full border border-border/80 bg-background/95 px-1.5 font-mono text-[10px] font-medium tracking-tight text-foreground shadow-sm"
    >
      {props.label}
    </span>
  );
}

// Self-ticking: the label updates its own text node, so a running thread costs
// no React commit per second. See SelfTickingLabel.
export function WorkingDuration(props: { startedAt: string | null }) {
  const startedMs = props.startedAt !== null ? Date.parse(props.startedAt) : Number.NaN;
  const render = useCallback(
    (nowMs: number) => formatWorkingDurationLabel(nowMs - startedMs),
    [startedMs],
  );
  if (Number.isNaN(startedMs)) return null;
  return <SelfTickingLabel className="font-mono tabular-nums" render={render} />;
}

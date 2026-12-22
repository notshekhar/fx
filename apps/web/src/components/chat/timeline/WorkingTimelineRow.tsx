import { useCallback } from "react";
import { SelfTickingLabel } from "../../SelfTickingLabel";
import { GeneratingIndicator } from "../GeneratingIndicator";
import type { TimelineRowOf } from "./rowTypes";

export function WorkingTimelineRow({ row }: { row: TimelineRowOf<"working"> }) {
  return (
    <GeneratingIndicator
      // "Running <tool>" says what is happening and stays; the generic
      // "Generating" says nothing the indicator doesn't, so the verbs rotate.
      label={row.label === "Generating" ? null : row.label}
      elapsed={row.createdAt ? <WorkingTimer createdAt={row.createdAt} /> : null}
    />
  );
}

// ---------------------------------------------------------------------------
// Self-ticking labels — update their own text nodes so elapsed-time display
// does not create a React commit every second while a response is streaming.
// ---------------------------------------------------------------------------

/** Live "Working for Xs" label. */
function WorkingTimer({ createdAt }: { createdAt: string }) {
  const render = useCallback(() => formatWorkingTimerNow(createdAt), [createdAt]);
  return <SelfTickingLabel className="tabular-nums" render={render} />;
}

function formatWorkingTimer(startIso: string, endIso: string): string | null {
  const startedAtMs = Date.parse(startIso);
  const endedAtMs = Date.parse(endIso);
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs)) {
    return null;
  }

  const elapsedSeconds = Math.max(0, Math.floor((endedAtMs - startedAtMs) / 1000));
  if (elapsedSeconds < 60) {
    return `${elapsedSeconds}s`;
  }

  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

function formatWorkingTimerNow(startIso: string): string {
  return formatWorkingTimer(startIso, new Date().toISOString()) ?? "0s";
}

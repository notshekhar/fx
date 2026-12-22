import type { OrchestrationThreadActivity } from "@loop/contracts";

import { compareActivitiesByOrder } from "./activityOrder";
import { toDerivedWorkLogEntry } from "./derivedWorkLogEntry";
import { collapseDerivedWorkLogEntries } from "./workLogCollapse";
import type { DerivedWorkLogEntry, WorkLogEntry } from "./workLogEntry";

export function deriveWorkLogEntries(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
): WorkLogEntry[] {
  const ordered = [...activities].toSorted(compareActivitiesByOrder);
  const entries: DerivedWorkLogEntry[] = [];
  for (const activity of ordered) {
    if (activity.kind === "tool.started") continue;
    if (activity.kind === "task.started") continue;
    if (activity.kind === "context-window.updated") continue;
    // The checklist is CURRENT STATE, drawn by the plan sidebar — not an event
    // in the conversation. As a work-log entry it would add a row per todo
    // write, each showing a list already superseded by the next. The terminal
    // makes the same call: `todo-update` feeds the pinned panel and never
    // history (packages/cli/src/interactive/turn-emitter.ts).
    if (activity.kind === "turn.plan.updated") continue;
    if (activity.summary === "Checkpoint captured") continue;
    if (isPlanBoundaryToolActivity(activity)) continue;
    entries.push(derivedWorkLogEntryOf(activity));
  }
  return collapseDerivedWorkLogEntries(entries).map(workLogEntryOf);
}

/**
 * Entries cached on the activity they came from.
 *
 * A streaming reply re-derives the work log every rebuild, and the thread
 * hands back the same activity objects for everything it did not change — so
 * the same objects come back out, the timeline sees unchanged rows by
 * reference, and the per-call text work (detail extraction, preview
 * normalisation) runs once per activity instead of once per rebuild. MEASURED
 * on a 6,841-entry session: 1.9s of a 9s streamed reply before this.
 * Activities and entries are never mutated after they are made, which is what
 * makes caching on identity sound.
 */
const derivedWorkLogEntryByActivity = new WeakMap<OrchestrationThreadActivity, DerivedWorkLogEntry>();
const workLogEntryByDerived = new WeakMap<DerivedWorkLogEntry, WorkLogEntry>();

function derivedWorkLogEntryOf(activity: OrchestrationThreadActivity): DerivedWorkLogEntry {
  let entry = derivedWorkLogEntryByActivity.get(activity);
  if (entry === undefined) {
    entry = toDerivedWorkLogEntry(activity);
    derivedWorkLogEntryByActivity.set(activity, entry);
  }
  return entry;
}

function workLogEntryOf(derived: DerivedWorkLogEntry): WorkLogEntry {
  let entry = workLogEntryByDerived.get(derived);
  if (entry === undefined) {
    const { activityKind, collapseKey: _collapseKey, ...rest } = derived;
    entry = Object.assign(rest, { sourceActivityKind: activityKind });
    workLogEntryByDerived.set(derived, entry);
  }
  return entry;
}

function isPlanBoundaryToolActivity(activity: OrchestrationThreadActivity): boolean {
  if (activity.kind !== "tool.updated" && activity.kind !== "tool.completed") {
    return false;
  }

  const payload =
    activity.payload && typeof activity.payload === "object"
      ? (activity.payload as Record<string, unknown>)
      : null;
  return typeof payload?.detail === "string" && payload.detail.startsWith("ExitPlanMode:");
}

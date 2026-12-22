import {
  workEntryIndicatesToolNeutralStatus,
  workLogEntryIsToolLike,
  type TimelineEntry,
  type WorkLogEntry,
} from "../../../session-logic";
import { joinsWorkRun } from "../../loop/loopVerbGroup";
import type { MessagesTimelineRow } from "./rowTypes";

export const MAX_VISIBLE_WORK_LOG_ENTRIES = 1;

/** The work entries at one place in the timeline: what they draw, and where the next entry is. */
interface WorkRows {
  readonly rows: MessagesTimelineRow[];
  readonly nextIndex: number;
}

type WorkTimelineEntry = Extract<TimelineEntry, { kind: "work" }>;

export interface WorkRowsInput {
  readonly timelineEntries: ReadonlyArray<TimelineEntry>;
  /** Whether a run may not reach past this entry: it is folded away, or a fold opens there. */
  readonly endsRun: (entryId: string) => boolean;
  readonly isWorking: boolean;
  readonly expandedWorkGroupIds: ReadonlySet<string> | undefined;
}

/**
 * Whether nothing but neutral entries follows `from` — a run there is the
 * newest thing in the thread, so while the turn works, the run is working too.
 */
function endsTimeline(entries: ReadonlyArray<TimelineEntry>, from: number): boolean {
  for (let i = from; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry) continue;
    if (entry.kind !== "work" || !workEntryIndicatesToolNeutralStatus(entry.entry)) return false;
  }
  return true;
}

/**
 * One row per entry, in order, nothing hidden — with one exception:
 * a RUN of thoughts and calls between two answers is gathered into a
 * single row, which draws as one foldable "Worked for 18s · 2 thoughts,
 * 3 files" line the reader opens when they want the detail. See
 * loopVerbGroup.ts; the terminal folds the same runs with the same
 * vocabulary.
 */
function workRunRows(
  input: WorkRowsInput,
  timelineEntry: WorkTimelineEntry,
  index: number,
): WorkRows {
  if (workEntryIndicatesToolNeutralStatus(timelineEntry.entry)) {
    return { rows: [], nextIndex: index + 1 };
  }
  const runEntries = [timelineEntry.entry];
  let runCursor = index + 1;
  if (joinsWorkRun(timelineEntry.entry)) {
    while (runCursor < input.timelineEntries.length) {
      const nextEntry = input.timelineEntries[runCursor];
      if (!nextEntry || nextEntry.kind !== "work" || input.endsRun(nextEntry.id)) {
        break;
      }
      // A neutral entry draws nothing either way, so it neither joins
      // the run nor breaks it.
      if (!workEntryIndicatesToolNeutralStatus(nextEntry.entry)) {
        if (!joinsWorkRun(nextEntry.entry)) break;
        runEntries.push(nextEntry.entry);
      }
      runCursor += 1;
    }
  }
  const row: MessagesTimelineRow = {
    kind: "work",
    id: timelineEntry.id,
    createdAt: timelineEntry.createdAt,
    groupedEntries: runEntries,
    ...(input.isWorking && endsTimeline(input.timelineEntries, runCursor) ? { live: true } : {}),
  };
  return { rows: [row], nextIndex: runCursor };
}

/** A group's rows: its last entries, the earlier ones when it is open, and its toggle. */
function overflowingGroupRows(
  timelineEntry: WorkTimelineEntry,
  visibleGroupedEntries: ReadonlyArray<WorkLogEntry>,
  expandedWorkGroupIds: ReadonlySet<string> | undefined,
): MessagesTimelineRow[] {
  const groupId = `work-group:${timelineEntry.id}`;
  const expanded = expandedWorkGroupIds?.has(groupId) ?? false;
  const hiddenEntries = visibleGroupedEntries.slice(0, -MAX_VISIBLE_WORK_LOG_ENTRIES);
  const visibleEntries = visibleGroupedEntries.slice(-MAX_VISIBLE_WORK_LOG_ENTRIES);
  const renderedEntries = expanded ? [...hiddenEntries, ...visibleEntries] : visibleEntries;
  return [
    ...renderedEntries.map(
      (workEntry): MessagesTimelineRow => ({
        kind: "work",
        id: workEntry.id,
        createdAt: workEntry.createdAt,
        groupedEntries: [workEntry],
      }),
    ),
    {
      kind: "work-toggle",
      id: `work-toggle:${timelineEntry.id}`,
      createdAt: timelineEntry.createdAt,
      groupId,
      hiddenCount: hiddenEntries.length,
      expanded,
      onlyToolEntries: visibleGroupedEntries.every((entry) => workLogEntryIsToolLike(entry)),
    },
  ];
}

/** Consecutive work entries as one group that hides its overflow behind a toggle. */
function workGroupRows(
  input: WorkRowsInput,
  timelineEntry: WorkTimelineEntry,
  index: number,
): WorkRows {
  const groupedEntries = [timelineEntry.entry];
  let cursor = index + 1;
  while (cursor < input.timelineEntries.length) {
    const nextEntry = input.timelineEntries[cursor];
    if (!nextEntry || nextEntry.kind !== "work" || input.endsRun(nextEntry.id)) {
      break;
    }
    groupedEntries.push(nextEntry.entry);
    cursor += 1;
  }
  const visibleGroupedEntries = groupedEntries.filter(
    (entry) => !workEntryIndicatesToolNeutralStatus(entry),
  );
  if (visibleGroupedEntries.length === 0) return { rows: [], nextIndex: cursor };
  if (visibleGroupedEntries.length > MAX_VISIBLE_WORK_LOG_ENTRIES) {
    const rows = overflowingGroupRows(
      timelineEntry,
      visibleGroupedEntries,
      input.expandedWorkGroupIds,
    );
    return { rows, nextIndex: cursor };
  }
  const row: MessagesTimelineRow = {
    kind: "work",
    id: timelineEntry.id,
    createdAt: timelineEntry.createdAt,
    groupedEntries: visibleGroupedEntries,
  };
  return { rows: [row], nextIndex: cursor };
}

export function deriveWorkRows(
  input: WorkRowsInput,
  timelineEntry: WorkTimelineEntry,
  index: number,
  groupWorkEntries: boolean,
): WorkRows {
  return groupWorkEntries
    ? workGroupRows(input, timelineEntry, index)
    : workRunRows(input, timelineEntry, index);
}

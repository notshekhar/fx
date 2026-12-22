import type { WorkLogEntry } from "../../../session-logic";
import type { MessagesTimelineRow } from "./rowTypes";

export interface StableMessagesTimelineRowsState {
  byId: Map<string, MessagesTimelineRow>;
  result: MessagesTimelineRow[];
}

export function computeStableMessagesTimelineRows(
  rows: MessagesTimelineRow[],
  previous: StableMessagesTimelineRowsState,
): StableMessagesTimelineRowsState {
  const next = new Map<string, MessagesTimelineRow>();
  let anyChanged = rows.length !== previous.byId.size;

  const result = rows.map((row, index) => {
    const prevRow = previous.byId.get(row.id);
    const nextRow = prevRow && isRowUnchanged(prevRow, row) ? prevRow : row;
    next.set(row.id, nextRow);
    if (!anyChanged && previous.result[index] !== nextRow) {
      anyChanged = true;
    }
    return nextRow;
  });

  return anyChanged ? { byId: next, result } : previous;
}

function sameEntries(a: ReadonlyArray<WorkLogEntry>, b: ReadonlyArray<WorkLogEntry>): boolean {
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

/** Shallow field comparison per row variant — avoids deep equality cost. */
function isRowUnchanged(a: MessagesTimelineRow, b: MessagesTimelineRow): boolean {
  if (a.kind !== b.kind || a.id !== b.id || a.mark !== b.mark || a.markAgent !== b.markAgent) return false;

  switch (a.kind) {
    case "working":
      // `label` too, or the row keeps whichever activity it first named: the
      // memo hands back the previous object and "Running write" never becomes
      // "Generating".
      return a.createdAt === (b as typeof a).createdAt && a.label === (b as typeof a).label;

    case "turn-fold": {
      const bf = b as typeof a;
      return a.createdAt === bf.createdAt && a.label === bf.label && a.expanded === bf.expanded;
    }

    case "proposed-plan":
      return a.proposedPlan === (b as typeof a).proposedPlan;

    case "work": {
      const bw = b as typeof a;
      // `live` too, or a finished run goes on saying "Working for".
      // Entries by reference: the work log hands back the same objects for
      // calls that did not change (see deriveWorkLogEntries). A structural
      // compare here hashed every tool's output on every streamed rebuild —
      // MEASURED 3s of a 9s reply on a 6,841-entry session.
      return a.live === bw.live && sameEntries(a.groupedEntries, bw.groupedEntries);
    }

    case "work-toggle": {
      const bw = b as typeof a;
      return (
        a.createdAt === bw.createdAt &&
        a.groupId === bw.groupId &&
        a.hiddenCount === bw.hiddenCount &&
        a.expanded === bw.expanded &&
        a.onlyToolEntries === bw.onlyToolEntries
      );
    }

    case "message": {
      const bm = b as typeof a;
      return (
        a.message === bm.message &&
        a.durationStart === bm.durationStart &&
        a.showAssistantMeta === bm.showAssistantMeta &&
        a.showAssistantCopyButton === bm.showAssistantCopyButton &&
        a.assistantCopyStreaming === bm.assistantCopyStreaming &&
        a.assistantTurnDiffSummary === bm.assistantTurnDiffSummary &&
        a.revertTurnCount === bm.revertTurnCount
      );
    }
  }
}

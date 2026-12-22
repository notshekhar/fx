import { useMemo, useRef } from "react";
import { deriveMessagesTimelineRows } from "./deriveRows";
import type { MessagesTimelineRow } from "./rowTypes";
import {
  type StableMessagesTimelineRowsState,
  computeStableMessagesTimelineRows,
} from "./stableRows";
import type { MessagesTimelineProps } from "./timelineProps";
import type { TimelineExpansion } from "./useTimelineExpansion";

type TimelineRowsInput = Pick<
  MessagesTimelineProps,
  | "timelineEntries"
  | "latestTurn"
  | "runningTurnId"
  | "isWorking"
  | "activeTurnStartedAt"
  | "turnDiffSummaryByAssistantMessageId"
  | "revertTurnCountByUserMessageId"
>;

/** The rows the list draws, sharing every row object that did not change. */
export function useTimelineRows(
  {
    timelineEntries,
    latestTurn,
    runningTurnId,
    isWorking,
    activeTurnStartedAt,
    turnDiffSummaryByAssistantMessageId,
    revertTurnCountByUserMessageId,
  }: TimelineRowsInput,
  { expandedTurnIds, expandedWorkGroupIds }: TimelineExpansion,
): MessagesTimelineRow[] {
  const rawRows = useMemo(
    () =>
      deriveMessagesTimelineRows({
        timelineEntries,
        latestTurn,
        runningTurnId,
        expandedTurnIds,
        // loop's transcript is the terminal's: every row in the order it
        // happened, no "Worked for 12s" door in front of it and no group
        // hiding the earlier calls.
        foldSettledTurns: false,
        groupWorkEntries: false,
        // MEASURED, and the reason this was wrong to leave off: xAI does not
        // stream a tool call's input. It sends `tool-input-start`, ONE delta
        // and `tool-call` within 68-352ms, at the END of composing the call —
        // so while the model spends twelve seconds writing a file's contents,
        // loop receives NOTHING. (OpenAI streams the same write as 565 deltas
        // over 11.8s, which is why the app looks alive there and dead here.)
        //
        // With no row for a turn that is demonstrably working, the transcript
        // sat still and the only sign of life was the composer's Stop button,
        // which is nowhere near where you are reading. The terminal never had
        // this problem — it keeps a status line saying "Running write…" the
        // whole time. This is that status line.
        showWorkingRow: true,
        expandedWorkGroupIds,
        isWorking,
        activeTurnStartedAt,
        turnDiffSummaryByAssistantMessageId,
        revertTurnCountByUserMessageId,
      }),
    [
      timelineEntries,
      latestTurn,
      runningTurnId,
      expandedTurnIds,
      expandedWorkGroupIds,
      isWorking,
      activeTurnStartedAt,
      turnDiffSummaryByAssistantMessageId,
      revertTurnCountByUserMessageId,
    ],
  );
  return useStableRows(rawRows);
}

// ---------------------------------------------------------------------------
// Structural sharing — reuse old row references when data hasn't changed
// so LegendList (and React) can skip re-rendering unchanged items.
// ---------------------------------------------------------------------------

/** Returns a structurally-shared copy of `rows`: for each row whose content
 *  hasn't changed since last call, the previous object reference is reused. */
function useStableRows(rows: MessagesTimelineRow[]): MessagesTimelineRow[] {
  const prevState = useRef<StableMessagesTimelineRowsState>({
    byId: new Map<string, MessagesTimelineRow>(),
    result: [],
  });

  return useMemo(() => {
    const nextState = computeStableMessagesTimelineRows(rows, prevState.current);
    prevState.current = nextState;
    return nextState.result;
  }, [rows]);
}

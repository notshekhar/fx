import type { TimelineEntry } from "../../../session-logic";
import type { TurnDiffSummary } from "../../../types";
import type { MessageId, TurnId } from "@loop/contracts";
import { markGutters } from "./gutterMarks";
import { computeMessageDurationStart } from "./messageMeta";
import type { MessagesTimelineRow, TimelineLatestTurn } from "./rowTypes";
import {
  type TurnFold,
  deriveTerminalAssistantMessageIds,
  deriveTurnFolds,
  deriveUnsettledTurnId,
} from "./turnFolds";
import { type WorkRowsInput, deriveWorkRows } from "./workRows";
import { deriveWorkingLabel } from "./workingLabel";

interface DeriveMessagesTimelineRowsInput {
  timelineEntries: ReadonlyArray<TimelineEntry>;
  latestTurn?: TimelineLatestTurn | null;
  runningTurnId?: TurnId | null;
  expandedTurnIds?: ReadonlySet<TurnId>;
  /**
   * Whether a settled turn folds behind a "Worked for 12s" row.
   *
   * Upstream does. loop does not: its terminal keeps every `◆` row in the
   * transcript and has no such summary, and that visible history is the thing
   * people read a session back from. With this off no fold row is emitted at
   * all and nothing is hidden.
   */
  foldSettledTurns?: boolean;
  /**
   * Whether consecutive work entries are gathered into one group that hides
   * its overflow behind "+N previous log entries".
   *
   * Upstream does. loop does not: the terminal prints one `◆` row per call in
   * the order they happened, and nothing about a run is hidden from the
   * transcript. With this off every entry is its own row and no toggle is
   * emitted.
   */
  groupWorkEntries?: boolean;
  /** Whether an in-flight turn appends a "Working for 12s" row. */
  showWorkingRow?: boolean;
  expandedWorkGroupIds?: ReadonlySet<string>;
  isWorking: boolean;
  activeTurnStartedAt: string | null;
  turnDiffSummaryByAssistantMessageId: ReadonlyMap<MessageId, TurnDiffSummary>;
  revertTurnCountByUserMessageId: ReadonlyMap<MessageId, number>;
}

type MessageTimelineEntry = Extract<TimelineEntry, { kind: "message" }>;

/** What a message row needs to know about the whole thread. */
interface MessageRowContext {
  readonly input: DeriveMessagesTimelineRowsInput;
  readonly durationStartByMessageId: ReadonlyMap<string, string>;
  readonly terminalAssistantMessageIds: ReadonlySet<string>;
  readonly unsettledTurnId: TurnId | null;
}

function messageRow(
  timelineEntry: MessageTimelineEntry,
  context: MessageRowContext,
): MessagesTimelineRow {
  const { input, durationStartByMessageId, terminalAssistantMessageIds, unsettledTurnId } = context;
  const assistantTurnStillInProgress =
    timelineEntry.message.role === "assistant" &&
    unsettledTurnId !== null &&
    timelineEntry.message.turnId === unsettledTurnId;

  const durationStart =
    durationStartByMessageId.get(timelineEntry.message.id) ?? timelineEntry.message.createdAt;

  // While the turn is still running, the latest assistant message is only
  // provisionally terminal — withhold the metadata row until the turn
  // settles so commentary doesn't flash timestamps mid-work.
  const showAssistantMeta =
    timelineEntry.message.role === "assistant" &&
    terminalAssistantMessageIds.has(timelineEntry.message.id) &&
    !assistantTurnStillInProgress;

  return {
    kind: "message",
    id: timelineEntry.id,
    createdAt: timelineEntry.createdAt,
    message: timelineEntry.message,
    durationStart,
    showAssistantMeta,
    showAssistantCopyButton: showAssistantMeta,
    assistantCopyStreaming: timelineEntry.message.streaming || assistantTurnStillInProgress,
    assistantTurnDiffSummary:
      timelineEntry.message.role === "assistant"
        ? input.turnDiffSummaryByAssistantMessageId.get(timelineEntry.message.id)
        : undefined,
    revertTurnCount:
      timelineEntry.message.role === "user"
        ? input.revertTurnCountByUserMessageId.get(timelineEntry.message.id)
        : undefined,
  };
}

/** The entries hidden behind the folds nobody opened. */
function collapsedEntryIdsOf(
  folds: Iterable<TurnFold>,
  isTurnExpanded: (turnId: TurnId) => boolean,
): ReadonlySet<string> {
  const collapsedEntryIds = new Set<string>();
  for (const fold of folds) {
    if (!isTurnExpanded(fold.turnId)) {
      for (const entryId of fold.hiddenEntryIds) {
        collapsedEntryIds.add(entryId);
      }
    }
  }
  return collapsedEntryIds;
}

function turnFoldRow(turnFold: TurnFold, expanded: boolean): MessagesTimelineRow {
  return {
    kind: "turn-fold",
    id: `turn-fold:${turnFold.turnId}`,
    createdAt: turnFold.createdAt,
    turnId: turnFold.turnId,
    label: turnFold.label,
    expanded,
  };
}

function workingRow(input: DeriveMessagesTimelineRowsInput): MessagesTimelineRow {
  const label = deriveWorkingLabel(input.timelineEntries);
  return {
    kind: "working",
    id: "working-indicator-row",
    createdAt: input.activeTurnStartedAt,
    ...(label === undefined ? {} : { label }),
  };
}

/** Every entry's rows, in the order they happened. */
function entryRows(
  context: MessageRowContext,
  foldsByAnchorEntryId: ReadonlyMap<string, TurnFold>,
): MessagesTimelineRow[] {
  const { input } = context;
  const nextRows: MessagesTimelineRow[] = [];
  const isTurnExpanded = (turnId: TurnId) => input.expandedTurnIds?.has(turnId) ?? false;
  const collapsedEntryIds = collapsedEntryIdsOf(foldsByAnchorEntryId.values(), isTurnExpanded);
  const workRowsInput: WorkRowsInput = {
    timelineEntries: input.timelineEntries,
    endsRun: (entryId) => collapsedEntryIds.has(entryId) || foldsByAnchorEntryId.has(entryId),
    isWorking: input.isWorking,
    expandedWorkGroupIds: input.expandedWorkGroupIds,
  };
  const groupWorkEntries = input.groupWorkEntries !== false;

  for (let index = 0; index < input.timelineEntries.length; index += 1) {
    const timelineEntry = input.timelineEntries[index];
    if (!timelineEntry) {
      continue;
    }

    const turnFold = foldsByAnchorEntryId.get(timelineEntry.id);
    if (turnFold) {
      nextRows.push(turnFoldRow(turnFold, isTurnExpanded(turnFold.turnId)));
    }

    if (collapsedEntryIds.has(timelineEntry.id)) {
      continue;
    }

    if (timelineEntry.kind === "work") {
      const work = deriveWorkRows(workRowsInput, timelineEntry, index, groupWorkEntries);
      nextRows.push(...work.rows);
      index = work.nextIndex - 1;
      continue;
    }

    if (timelineEntry.kind === "proposed-plan") {
      nextRows.push({
        kind: "proposed-plan",
        id: timelineEntry.id,
        createdAt: timelineEntry.createdAt,
        proposedPlan: timelineEntry.proposedPlan,
      });
      continue;
    }

    nextRows.push(messageRow(timelineEntry, context));
  }
  return nextRows;
}

export function deriveMessagesTimelineRows(
  input: DeriveMessagesTimelineRowsInput,
): MessagesTimelineRow[] {
  const durationStartByMessageId = computeMessageDurationStart(
    input.timelineEntries.flatMap((entry) => (entry.kind === "message" ? [entry.message] : [])),
  );
  const terminalAssistantMessageIds = deriveTerminalAssistantMessageIds(input.timelineEntries);
  const unsettledTurnId = deriveUnsettledTurnId(
    input.latestTurn ?? null,
    input.runningTurnId ?? null,
  );
  const foldsByAnchorEntryId =
    input.foldSettledTurns === false
      ? new Map<string, TurnFold>()
      : deriveTurnFolds({
          timelineEntries: input.timelineEntries,
          terminalAssistantMessageIds,
          latestTurn: input.latestTurn ?? null,
          unsettledTurnId,
        });

  const nextRows = entryRows(
    { input, durationStartByMessageId, terminalAssistantMessageIds, unsettledTurnId },
    foldsByAnchorEntryId,
  );
  if (input.isWorking && input.showWorkingRow !== false) {
    nextRows.push(workingRow(input));
  }

  markGutters(nextRows);
  return nextRows;
}

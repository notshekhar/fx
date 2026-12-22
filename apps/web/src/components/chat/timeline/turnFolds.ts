import { formatDuration, type TimelineEntry } from "../../../session-logic";
import { staysVisibleInFold } from "../../loop/loopVerbGroup";
import type { TurnId } from "@loop/contracts";
import type { TimelineLatestTurn } from "./rowTypes";

function computeElapsedMs(startIso: string, endIso: string): number | null {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, end - start);
}

function maxIsoTimestamp(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (!Number.isFinite(aMs)) return b;
  if (!Number.isFinite(bMs)) return a;
  return bMs > aMs ? b : a;
}

export function deriveTerminalAssistantMessageIds(timelineEntries: ReadonlyArray<TimelineEntry>) {
  const lastAssistantMessageIdByResponseKey = new Map<string, string>();
  let nullTurnResponseIndex = 0;

  for (const timelineEntry of timelineEntries) {
    if (timelineEntry.kind !== "message") {
      continue;
    }
    const { message } = timelineEntry;
    if (message.role === "user") {
      nullTurnResponseIndex += 1;
      continue;
    }
    if (message.role !== "assistant") {
      continue;
    }

    const responseKey = message.turnId
      ? `turn:${message.turnId}`
      : `unkeyed:${nullTurnResponseIndex}`;
    lastAssistantMessageIdByResponseKey.set(responseKey, message.id);
  }

  return new Set(lastAssistantMessageIdByResponseKey.values());
}

export interface TurnFold {
  turnId: TurnId;
  anchorEntryId: string;
  createdAt: string;
  hiddenEntryIds: ReadonlySet<string>;
  label: string;
}

/** One turn's entries, gathered in order. */
interface TurnGroup {
  entries: Array<TimelineEntry>;
  terminalEntry: Extract<TimelineEntry, { kind: "message" }> | null;
  hasStreamingMessage: boolean;
  /**
   * The user message that kicked the turn off. Entry timestamps alone
   * undercount the duration (the first entry appears only once the
   * provider starts producing output), and a turn cut short by a steer may
   * hold a single instantaneous commentary message.
   */
  startBoundary: string | null;
}

/**
 * The session's running turn is authoritative when latestTurn briefly lags or
 * regresses behind it. Otherwise, the latest turn counts as unsettled while it
 * is still running (or has not recorded a completion). This is deliberately
 * keyed on turn lifecycle rather than transient working state: right after the
 * user sends a message, the previous turn is still the "active" one until the
 * server creates the new turn, and folding must not flicker through that window.
 */
export function deriveUnsettledTurnId(
  latestTurn: TimelineLatestTurn | null,
  runningTurnId: TurnId | null,
): TurnId | null {
  if (runningTurnId !== null) {
    return runningTurnId;
  }
  if (!latestTurn) {
    return null;
  }
  const isSettled = latestTurn.completedAt !== null && latestTurn.state !== "running";
  return isSettled ? null : latestTurn.turnId;
}

function turnIdOfEntry(entry: TimelineEntry): TurnId | null {
  if (entry.kind === "message") {
    return entry.message.role === "assistant" ? (entry.message.turnId ?? null) : null;
  }
  return entry.kind === "work" ? (entry.entry.turnId ?? null) : null;
}

function groupEntriesByTurn(
  timelineEntries: ReadonlyArray<TimelineEntry>,
  terminalAssistantMessageIds: ReadonlySet<string>,
): Map<TurnId, TurnGroup> {
  const groupsByTurnId = new Map<TurnId, TurnGroup>();

  let pendingUserBoundary: string | null = null;
  for (const entry of timelineEntries) {
    if (entry.kind === "message" && entry.message.role === "user") {
      pendingUserBoundary = entry.message.createdAt;
      continue;
    }
    const turnId = turnIdOfEntry(entry);
    if (!turnId) {
      continue;
    }
    let group = groupsByTurnId.get(turnId);
    if (!group) {
      group = {
        entries: [],
        terminalEntry: null,
        hasStreamingMessage: false,
        // Each user boundary starts at most one turn; a second turn after the
        // same user message (e.g. a steer-superseded continuation) falls back
        // to its own first entry.
        startBoundary: pendingUserBoundary,
      };
      pendingUserBoundary = null;
      groupsByTurnId.set(turnId, group);
    }
    group.entries.push(entry);
    if (entry.kind === "message") {
      if (terminalAssistantMessageIds.has(entry.message.id)) {
        group.terminalEntry = entry;
      }
      if (entry.message.streaming) {
        group.hasStreamingMessage = true;
      }
    }
  }
  return groupsByTurnId;
}

function hiddenEntryIdsOf(group: TurnGroup): Set<string> {
  const hiddenEntryIds = new Set<string>();
  for (const entry of group.entries) {
    if (entry.id === group.terminalEntry?.id) continue;
    if (entry.kind === "work" && staysVisibleInFold(entry.entry)) continue;
    hiddenEntryIds.add(entry.id);
  }
  return hiddenEntryIds;
}

/** "Worked for 12s", or that you stopped it. */
function turnFoldLabel(
  turnId: TurnId,
  group: TurnGroup,
  firstEntry: TimelineEntry,
  lastEntry: TimelineEntry,
  latestTurn: TimelineLatestTurn | null,
): string {
  const isLatestInterruptedTurn =
    latestTurn?.turnId === turnId && latestTurn.state === "interrupted";
  // A turn cut short by a steer leaves trailing work entries behind its
  // terminal message — take whichever ended last.
  const lastEntryEnd =
    lastEntry.kind === "message" ? lastEntry.message.updatedAt : lastEntry.createdAt;
  const elapsedMs =
    latestTurn?.turnId === turnId && latestTurn.startedAt && latestTurn.completedAt
      ? computeElapsedMs(latestTurn.startedAt, latestTurn.completedAt)
      : computeElapsedMs(
          group.startBoundary ?? firstEntry.createdAt,
          maxIsoTimestamp(group.terminalEntry?.message.updatedAt ?? null, lastEntryEnd) ??
            lastEntryEnd,
        );
  const duration = elapsedMs !== null ? formatDuration(elapsedMs) : null;
  if (isLatestInterruptedTurn) {
    return duration ? `You stopped after ${duration}` : "You stopped this response";
  }
  return duration ? `Worked for ${duration}` : "Worked";
}

/**
 * Settled turns fold their commentary and tool activity behind a
 * "Worked for ..." row anchored at the turn's first foldable entry; the
 * terminal assistant message stays visible below the fold.
 */
export function deriveTurnFolds(input: {
  timelineEntries: ReadonlyArray<TimelineEntry>;
  terminalAssistantMessageIds: ReadonlySet<string>;
  latestTurn: TimelineLatestTurn | null;
  unsettledTurnId: TurnId | null;
}): ReadonlyMap<string, TurnFold> {
  const groupsByTurnId = groupEntriesByTurn(
    input.timelineEntries,
    input.terminalAssistantMessageIds,
  );
  const foldsByAnchorEntryId = new Map<string, TurnFold>();
  for (const [turnId, group] of groupsByTurnId) {
    if (turnId === input.unsettledTurnId) {
      continue;
    }
    if (group.hasStreamingMessage) {
      continue;
    }
    const hiddenEntryIds = hiddenEntryIdsOf(group);
    if (hiddenEntryIds.size === 0) {
      continue;
    }

    const firstEntry = group.entries[0];
    const lastEntry = group.entries.at(-1);
    if (!firstEntry || !lastEntry) {
      continue;
    }

    foldsByAnchorEntryId.set(firstEntry.id, {
      turnId,
      anchorEntryId: firstEntry.id,
      createdAt: firstEntry.createdAt,
      hiddenEntryIds,
      label: turnFoldLabel(turnId, group, firstEntry, lastEntry, input.latestTurn),
    });
  }
  return foldsByAnchorEntryId;
}

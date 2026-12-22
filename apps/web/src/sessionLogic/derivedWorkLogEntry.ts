import type { OrchestrationThreadActivity } from "@loop/contracts";

import { extractChangedFiles } from "./changedFiles";
import { asRecord, asTrimmedString } from "./payloadValues";
import { requestKindFromRequestType } from "./pendingRequests";
import { extractToolCommand, stripTrailingExitCode } from "./toolCommand";
import { extractToolDetail, extractWorkLogItemType } from "./toolDetail";
import { deriveToolLifecycleCollapseKey } from "./workLogCollapse";
import type {
  DerivedWorkLogEntry,
  LoopEntryPayload,
  WorkLogEntry,
  WorkLogToolLifecycleStatus,
} from "./workLogEntry";

function extractWorkLogToolLifecycleStatus(
  payload: Record<string, unknown> | null,
): WorkLogToolLifecycleStatus | undefined {
  if (!payload) {
    return undefined;
  }
  const s = payload.status;
  if (
    s === "inProgress" ||
    s === "completed" ||
    s === "failed" ||
    s === "declined" ||
    s === "stopped"
  ) {
    return s;
  }
  return undefined;
}

/** A task row's own words. Its detail stands in as the label when it has no
    summary, and is then not repeated underneath. */
function taskTextOf(payload: Record<string, unknown> | null): {
  label: string | null;
  detail: string | null;
} {
  const summary =
    typeof payload?.summary === "string" && payload.summary.length > 0 ? payload.summary : null;
  const detail =
    typeof payload?.detail === "string" && payload.detail.length > 0 ? payload.detail : null;
  if (summary === null) return { label: detail, detail: null };
  return { label: summary, detail: detail ? stripTrailingExitCode(detail).output : null };
}

export function toDerivedWorkLogEntry(activity: OrchestrationThreadActivity): DerivedWorkLogEntry {
  const payload =
    activity.payload && typeof activity.payload === "object"
      ? (activity.payload as Record<string, unknown>)
      : null;
  const commandPreview = extractToolCommand(payload);
  const changedFiles = extractChangedFiles(payload);
  const title = extractToolTitle(payload);
  const isTaskActivity = activity.kind === "task.progress" || activity.kind === "task.completed";
  const task = isTaskActivity ? taskTextOf(payload) : null;
  const detail = task ? task.detail : extractToolDetail(payload, title ?? activity.summary);
  const toolCallId = isTaskActivity ? null : extractToolCallId(payload);
  const entry: DerivedWorkLogEntry = {
    id: activity.id,
    createdAt: activity.createdAt,
    turnId: activity.turnId,
    label: task?.label || activity.summary,
    tone:
      activity.kind === "task.progress"
        ? "thinking"
        : activity.tone === "approval"
          ? "info"
          : activity.tone,
    activityKind: activity.kind,
  };
  const itemType = extractWorkLogItemType(payload);
  const requestKind = extractWorkLogRequestKind(payload);
  if (detail) {
    entry.detail = detail;
  }
  if (commandPreview.command) {
    entry.command = commandPreview.command;
  }
  if (commandPreview.rawCommand) {
    entry.rawCommand = commandPreview.rawCommand;
  }
  if (changedFiles.length > 0) {
    entry.changedFiles = changedFiles;
  }
  if (title) {
    entry.toolTitle = title;
  }
  if (itemType === "mcp_tool_call") {
    const data = asRecord(payload?.data);
    if (data?.item !== undefined) {
      entry.toolData = data.item;
    }
  }
  if (itemType) {
    entry.itemType = itemType;
  }
  if (requestKind) {
    entry.requestKind = requestKind;
  }
  if (toolCallId) {
    entry.toolCallId = toolCallId;
  }
  const toolLifecycleStatus =
    extractWorkLogToolLifecycleStatus(payload) ??
    (activity.kind === "tool.completed" ? "completed" : undefined);
  if (toolLifecycleStatus) {
    entry.toolLifecycleStatus = toolLifecycleStatus;
  }
  const loop = extractLoopPayload(payload);
  if (loop) {
    entry.loop = loop;
  }
  const collapseKey = deriveToolLifecycleCollapseKey(entry);
  if (collapseKey) {
    entry.collapseKey = collapseKey;
  }
  return entry;
}

/** The loop-shaped part of an activity payload, or null when there is none
    (every activity that did not come from loop's own handler). */
function extractLoopPayload(payload: Record<string, unknown> | null): LoopEntryPayload | null {
  if (!payload) return null;
  const tool = payload.loopTool;
  const thinking = payload.loopThinking;
  const recap = payload.loopRecap;
  const compact = payload.loopCompact;
  const hook = payload.loopHook;
  const handoff = payload.loopHandoff;
  const team = payload.loopTeam;
  const terminal = payload.loopTerminal;
  if (
    tool === undefined &&
    thinking === undefined &&
    recap === undefined &&
    compact === undefined &&
    hook === undefined &&
    handoff === undefined &&
    team === undefined &&
    terminal === undefined
  ) {
    return null;
  }
  return {
    ...(tool === undefined ? {} : { tool }),
    ...(thinking === undefined ? {} : { thinking }),
    ...(recap === undefined ? {} : { recap }),
    ...(compact === undefined ? {} : { compact }),
    ...(hook === undefined ? {} : { hook }),
    ...(handoff === undefined ? {} : { handoff }),
    ...(team === undefined ? {} : { team }),
    ...(terminal === undefined ? {} : { terminal }),
  };
}

function extractToolTitle(payload: Record<string, unknown> | null): string | null {
  return asTrimmedString(payload?.title);
}

function extractToolCallId(payload: Record<string, unknown> | null): string | null {
  const data = asRecord(payload?.data);
  return asTrimmedString(data?.toolCallId);
}

function extractWorkLogRequestKind(
  payload: Record<string, unknown> | null,
): WorkLogEntry["requestKind"] | undefined {
  if (
    payload?.requestKind === "command" ||
    payload?.requestKind === "file-read" ||
    payload?.requestKind === "file-change"
  ) {
    return payload.requestKind;
  }
  return requestKindFromRequestType(payload?.requestType) ?? undefined;
}

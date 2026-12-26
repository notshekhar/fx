import type { Transcript } from "@loop/transcript";

import { type LiveApproval, type LiveAsk, readLiveTurn } from "../liveTurn.ts";
import { emptyRows, type FoldPosition, type Rows } from "../threadRows.ts";
import { EmitOrder } from "./emitOrder.ts";
import { imageAttachments } from "./userContent.ts";

/** One checklist item as loop persists and broadcasts it (tools/todo.ts). */
export interface LoopTodo {
  readonly content: string;
  readonly status: "pending" | "in_progress" | "completed" | "cancelled";
  readonly activeForm?: string;
}

/**
 * loop's checklist as the plan sidebar's own shape.
 *
 * The app already renders exactly this — `deriveActivePlanState` reads
 * `turn.plan.updated` activities and `PlanSidebar` draws the steps with
 * per-status icons — so the checklist needs no new component, only this
 * mapping. Note `in_progress` → `inProgress`: loop uses the tool's snake_case
 * and the sidebar its own camelCase, and a mismatch renders silently as
 * "pending" for the one step actually being worked on.
 */
function pushTodosActivity(
  out: Rows,
  turnId: string | null,
  createdAt: string,
  items: readonly LoopTodo[],
): void {
  out.activities.push({
    id: "loop-todos",
    tone: "info",
    kind: "turn.plan.updated",
    summary: "Checklist",
    payload: {
      plan: items.map((item) => ({
        step:
          item.status === "in_progress" && item.activeForm?.trim()
            ? item.activeForm
            : item.content,
        status:
          item.status === "in_progress"
            ? "inProgress"
            : item.status === "completed" || item.status === "cancelled"
              ? item.status
              : "pending",
      })),
    },
    turnId,
    createdAt,
  });
}

/**
 * What the transcript adds after its last message: the question the agent is
 * waiting on and the checklist. Neither is part of any message, so they are
 * rebuilt every time — two rows at most.
 */
export function foldTrailer(
  transcript: Transcript,
  sessionId: string,
  position: FoldPosition,
  machineId: string | null,
): Rows {
  const out = emptyRows();
  const order = new EmitOrder();
  order.micros = position.orderMicros;
  // A question the agent is waiting on: not part of any turn's events, so it
  // still comes from the live-turn tracker.
  const live = transcript.running ? readLiveTurn(sessionId) : undefined;
  const rowPrefix = position.turnId ?? sessionId;
  if (live?.ask !== undefined) {
    out.activities.push(askActivity(live.ask, rowPrefix, position.turnId, order));
  }
  for (const approval of live?.approvals ?? []) {
    out.activities.push(approvalActivity(approval, rowPrefix, position.turnId, order));
  }
  if (transcript.context) {
    out.activities.push(contextActivity(transcript.context, position.turnId, order.current()));
  }
  // The checklist, emitted once and last, so the sidebar never reads a stale copy.
  if (transcript.todos.length > 0) {
    pushTodosActivity(out, position.turnId, order.current(), transcript.todos as readonly LoopTodo[]);
  }
  // Messages sent mid-turn that the agent has not read yet: below everything,
  // drawn as waiting, until each turns into a user message where it was read.
  for (const item of transcript.queued ?? []) {
    const at = order.next(item.createdAt);
    const attachments = imageAttachments(item.images ?? [], 0, machineId);
    out.messages.push({
      id: item.id,
      role: "user",
      text: item.text,
      ...(attachments.length > 0 ? { attachments } : {}),
      turnId: null,
      streaming: false,
      queued: true,
      createdAt: at,
      updatedAt: at,
    });
  }
  return out;
}

/** The question panel's row (derivePendingUserInputs). */
function askActivity(
  ask: LiveAsk,
  rowPrefix: string,
  turnId: FoldPosition["turnId"],
  order: EmitOrder,
): Rows["activities"][number] {
  return {
    id: `${rowPrefix}-ask-${ask.askId}`,
    tone: "info",
    kind: "user-input.requested",
    summary: ask.questions[0]?.question ?? "The agent has a question",
    payload: {
      requestId: ask.askId,
      questions: ask.questions.map((question, index) => ({
        id: String(index),
        header: question.header,
        question: question.question,
        multiSelect: question.multiSelect === true,
        options: question.options.map((option) => ({ label: option.label, description: option.description })),
      })),
    },
    turnId,
    createdAt: order.next(Date.now()),
  };
}

/**
 * The context ring's reading (deriveLatestContextWindowSnapshot): the agent's
 * last `usage_update`, kept on the transcript.
 */
function contextActivity(
  context: NonNullable<Transcript["context"]>,
  turnId: FoldPosition["turnId"],
  createdAt: string,
): Rows["activities"][number] {
  return {
    id: "loop-context-window",
    tone: "info",
    kind: "context-window.updated",
    summary: "Context window",
    payload: {
      usedTokens: context.used,
      ...(context.size === undefined ? {} : { maxTokens: context.size }),
      ...(context.model ? { model: context.model } : {}),
      ...(context.agent ? { agentId: context.agent } : {}),
      ...(context.lastTurn
        ? {
            lastInputTokens: context.lastTurn.input,
            lastCachedInputTokens: context.lastTurn.cacheRead,
            lastCacheWriteTokens: context.lastTurn.cacheWrite,
            lastOutputTokens: context.lastTurn.output,
            lastReasoningOutputTokens: context.lastTurn.reasoning,
          }
        : {}),
    },
    turnId,
    createdAt,
  };
}

/**
 * A prompt waiting on a decision, as the composer's approval panel reads it
 * (derivePendingApprovals). Undecoded, like every trailer row: decodeRows
 * brands the ids.
 */
function approvalActivity(
  approval: LiveApproval,
  rowPrefix: string,
  turnId: FoldPosition["turnId"],
  order: EmitOrder,
): Rows["activities"][number] {
  return {
    id: `${rowPrefix}-${approval.approvalId}`,
    tone: "approval",
    kind: "approval.requested",
    summary: approval.title ?? approval.command,
    payload: {
      requestId: approval.approvalId,
      requestKind: approval.kind,
      detail: approval.command,
      ...(approval.title ? { title: approval.title } : {}),
      choices: approval.choices,
    },
    turnId,
    createdAt: order.next(Date.now()),
  };
}

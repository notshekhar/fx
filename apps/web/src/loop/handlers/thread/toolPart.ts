import { isToolPart, type SubagentRun, type ToolPart, type TranscriptPart } from "@loop/transcript";

import type { LiveSubagentStep } from "../liveTurn.ts";
import { parsePartialInput } from "../streamingInput.ts";
import type { Rows } from "../threadRows.ts";
import type { RowSlot } from "./rowSlot.ts";
import { pushToolActivity, type ToolRow } from "./toolActivity.ts";

/** loop's tool for proposing a plan; its input carries the whole document. */
const PLAN_TOOL = "plan";

/**
 * Lines of a streaming input kept for the live preview.
 *
 * The row renders the last three (`LIVE_TAIL_LINES`); this is generous enough
 * that expanding one never shows an empty box, and bounded, which is the
 * point.
 */
const LIVE_PREVIEW_LINES = 24;

/**
 * The tail of a streaming tool input — never the whole thing.
 *
 * MEASURED, and this was the freeze: kimi streams a `write` as ~6700
 * `tool-input-delta` events over 55 seconds (~120/sec), and every one of them
 * re-ran the whole pipeline — fold the transcript, decode the thread through
 * its schema, push it across the atom graph, re-render the timeline — carrying
 * a copy of the ENTIRE file content that had arrived so far. Work proportional
 * to the file, twelve times a second, to draw three lines. The renderer's main
 * thread was blocked 78% of the wall clock with single freezes of 3.7s, so the
 * transcript did not paint until the storm stopped: exactly the "only renders
 * when it's done" report, and why the terminal (which appends to a buffer and
 * repaints a tail) never had it.
 *
 * Capping here rather than in the row keeps every stage downstream cheap.
 */
function livePreviewTail(content: string | undefined): string | undefined {
  if (content === undefined) return undefined;
  const lines = content.split("\n");
  return lines.length <= LIVE_PREVIEW_LINES
    ? content
    : lines.slice(lines.length - LIVE_PREVIEW_LINES).join("\n");
}

/** The input a call shows before it lands: the path it names, once streamed. */
function streamingInput(fields: Record<string, string> | null): unknown {
  return fields?.path === undefined ? undefined : { path: fields.path };
}

/** A tool call still waiting on its result: the only row `running` changes. */
export const isOpenToolCall = (part: TranscriptPart) =>
  isToolPart(part) && (part.state === "input-streaming" || part.state === "input-available");

export function pushToolPart(out: Rows, part: ToolPart, slot: RowSlot, running: boolean): void {
  const fields = part.inputText === undefined ? null : parsePartialInput(part.toolName, part.inputText);
  if (part.toolName === PLAN_TOOL) {
    const markdown = (part.input as { plan?: unknown } | undefined)?.plan ?? fields?.plan;
    if (typeof markdown === "string" && markdown.trim() !== "") {
      out.plans.push({ id: part.toolCallId, turnId: slot.turnId, planMarkdown: markdown, createdAt: slot.stamp, updatedAt: slot.stamp });
      return;
    }
  }
  const streamingContent = livePreviewTail(fields?.content ?? fields?.plan);
  pushToolActivity(out, {
    id: slot.id,
    turnId: slot.turnId,
    createdAt: slot.stamp,
    name: part.toolName,
    // Before the call lands there are no parsed args; the partial ones
    // stand in, which is how a streaming `write` shows its path and a
    // streaming `ui` draws the part of itself that has arrived.
    input: part.input ?? streamingInput(fields),
    ...(part.state === "output-available" ? { output: part.output } : {}),
    ...(part.state === "output-error" && part.errorText !== "Interrupted" ? { error: part.errorText } : {}),
    toolCallId: part.toolCallId,
    isPartial: isOpenToolCall(part) && running,
    ...(part.errorText === "Interrupted" ? { interrupted: true } : {}),
    ...(streamingContent ? { streamingContent } : {}),
    ...(part.clock === undefined ? {} : { clock: part.clock }),
    ...(part.subagent ? subagentFieldsOf(part.subagent) : {}),
  });
}

/** What a `task` row shows of the subagent it runs. */
function subagentFieldsOf(run: SubagentRun): Partial<ToolRow> {
  const hasStats = run.stepCount !== undefined || run.usd !== undefined || run.durationMs !== undefined;
  return {
    agent: run.agent,
    ...(run.current === undefined || run.finished ? {} : { statusText: run.current }),
    ...(run.dropped ? { droppedActivity: run.dropped } : {}),
    ...(run.steps.length > 0 ? { activity: run.steps.map(liveStepOf) } : {}),
    ...(hasStats
      ? {
          stats: {
            ...(run.stepCount === undefined ? {} : { steps: run.stepCount }),
            ...(run.usd === undefined ? {} : { usd: run.usd }),
            ...(run.durationMs === undefined ? {} : { durationMs: run.durationMs }),
          },
        }
      : {}),
  };
}

function liveStepOf(step: SubagentRun["steps"][number]): LiveSubagentStep {
  if (step.type === "reasoning") return { kind: "thinking", text: step.text };
  if (step.type !== "tool") return { kind: "text", text: step.text };
  return typeof step.input === "string"
    ? { kind: "tool", name: step.name, summary: step.input }
    : { kind: "tool", name: step.name, input: step.input };
}

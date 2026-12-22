import type { EventHandlers } from "./eventHandlers.ts";
import { pushSubagentStep, toolFor } from "./turnBlocks.ts";
import { touch } from "./turnStore.ts";

/** What a `task` call's subagent is doing, kept on that call. */
export const subagentEvents: EventHandlers = {
  "subagent-tool": (sessionId, data) => {
    // The task row's live status is the subagent's current tool, the same
    // thing the terminal shows after the agent name — and the call also
    // joins the nested log, which is what makes the row readable rather
    // than just alive.
    touch(sessionId, (turn) => {
      const record = data as {
        toolCallId?: string;
        agent?: string;
        toolName?: string;
        input?: unknown;
      };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.agent) tool.agent = record.agent;
      if (record.toolName) tool.statusText = record.toolName;
      pushSubagentStep(tool, {
        kind: "tool",
        name: record.toolName ?? "tool",
        input: record.input,
      });
    });
  },
  "subagent-delta": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; agent?: string; text?: string };
      if (!record?.toolCallId || typeof record.text !== "string" || record.text === "") return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.agent) tool.agent = record.agent;
      // Deltas arrive per token, so they merge into the trailing text step
      // rather than each becoming a line of their own. A tool call in
      // between closes the run, exactly as it does for the main turn.
      const activity = (tool.activity ??= []);
      const last = activity[activity.length - 1];
      if (last?.kind === "text") last.text += record.text;
      else pushSubagentStep(tool, { kind: "text", text: record.text });
    });
  },
  "subagent-finish": (sessionId, data) => {
    // The subagent is done, but the task tool has NOT returned yet — its
    // result still has to travel back to the parent. Recording the agent
    // keeps the row named after the finish rather than falling back to
    // "default" if no earlier event carried it.
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; agent?: string };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.agent) tool.agent = record.agent;
      tool.statusText = "finishing";
    });
  },
  "subagent-step-usage": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as {
        toolCallId?: string;
        agent?: string;
        steps?: number;
        usd?: number;
      };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.agent) tool.agent = record.agent;
      if (typeof record.steps === "number") tool.steps = record.steps;
      if (typeof record.usd === "number") tool.usd = record.usd;
    });
  },
};

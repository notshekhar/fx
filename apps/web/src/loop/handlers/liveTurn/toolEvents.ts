import { toolStreamsItsInput } from "../streamingInput.ts";
import type { EventHandlers } from "./eventHandlers.ts";
import { endText, endThinking, toolFor } from "./turnBlocks.ts";
import { touch } from "./turnStore.ts";

/** A tool call's life, from its first input byte to its result. */
export const toolEvents: EventHandlers = {
  "tool-input-start": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; toolName?: string };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      tool.name = record.toolName ?? "";
      // A tool starting its input ends any open thinking: the terminal shows
      // "Thought for 1.2s" at that moment, not when the whole turn finishes.
      endThinking(turn);
      // It also ends the current run of text, so anything the model writes
      // after this tool renders below it rather than merging with what came
      // before.
      endText(turn);
      if (toolStreamsItsInput(tool.name)) tool.inputBuffer = "";
    });
  },
  "tool-input-delta": (sessionId, data) => {
    touch(
      sessionId,
      (turn) => {
        const record = data as { toolCallId?: string; delta?: string };
        if (!record?.toolCallId || typeof record.delta !== "string") return;
        const tool = toolFor(turn, record.toolCallId);
        if (tool.inputBuffer === undefined) return;
        tool.inputBuffer += record.delta;
      },
      false,
    );
  },
  "tool-call": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; toolName?: string; input?: unknown };
      if (!record?.toolCallId) return;
      // A call can arrive without its `tool-input-start` (a provider that
      // reports finished calls only). Opening its row must still end the
      // text and thinking before it, exactly as the start event would —
      // otherwise the next sentence streams into the paragraph above it.
      if (!turn.tools.some((existing) => existing.id === record.toolCallId)) {
        endThinking(turn);
        endText(turn);
      }
      const tool = toolFor(turn, record.toolCallId);
      if (record.toolName) tool.name = record.toolName;
      // A hook has already rewritten this call's arguments, and the rewrite
      // is what loop will execute. This part carries the model's original
      // ones — the two events race, and letting the raw one land last showed
      // a command that never ran.
      if (!tool.inputFromHook) tool.input = record.input;
    });
  },
  "tool-input-updated": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; toolName?: string; input?: unknown };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.toolName) tool.name = record.toolName;
      tool.input = record.input;
      tool.inputFromHook = true;
    });
  },
  "tool-result": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; output?: unknown };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      tool.endedAt = Date.now();
      tool.output = record.output;
      tool.done = true;
    });
  },
  "tool-error": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { toolCallId?: string; toolName?: string; error?: unknown };
      if (!record?.toolCallId) return;
      const tool = toolFor(turn, record.toolCallId);
      if (record.toolName) tool.name = record.toolName;
      tool.endedAt = Date.now();
      tool.error = record.error;
      tool.done = true;
    });
  },
};

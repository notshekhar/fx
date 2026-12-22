import type { EventHandlers } from "./eventHandlers.ts";
import { endThinking, openText, openThinking } from "./turnBlocks.ts";
import { touch } from "./turnStore.ts";

/** The turn writing: its text, its thinking and what a hook says alongside. */
export const contentEvents: EventHandlers = {
  "text-delta": (sessionId, data) => {
    touch(
      sessionId,
      (turn) => {
        openText(turn).text += typeof data === "string" ? data : "";
      },
      false,
    );
  },
  "reasoning-start": (sessionId) => {
    touch(sessionId, (turn) => {
      openThinking(turn);
    });
  },
  "reasoning-delta": (sessionId, data) => {
    touch(
      sessionId,
      (turn) => {
        openThinking(turn).text += typeof data === "string" ? data : "";
      },
      false,
    );
  },
  "reasoning-end": (sessionId) => {
    touch(sessionId, (turn) => {
      endThinking(turn);
    });
  },
  "hook-message": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const text = typeof data === "string" ? data : "";
      if (text.trim() === "") return;
      turn.hooks.push({ text, seq: turn.seq++, startedAt: Date.now() });
    });
  },
};
